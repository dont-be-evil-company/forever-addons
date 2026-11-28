import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { BrowserWindow, shell } from 'electron'
import {
  addonClassId,
  browseCategories,
  CurseForgeClient,
  CurseForgeError,
  describeInstall,
  loadAddonDetail,
  pickLatestFile,
  pickLatestIndex,
} from '../lib/curseforge/client'
import { curseForgeDownloadPage } from '../lib/curseforge/links'
import { WOW_GAME_ID } from '../lib/curseforge/query'
import {
  createFullBackup,
  extractAddonFiles,
  isSqliteFile,
  isZipFile,
  readBackupZip,
} from '../lib/backup'
import { clearApiKey, readApiKey, writeApiKey } from '../lib/secrets'
import {
  autoDetectInstalls,
  discoverInstallsAt,
  readInstallBuild,
} from '../lib/wow/detect'
import { groupParentAddons } from '../lib/wow/parents'
import { scanAddonsDirectory, type ScannedFolder } from '../lib/wow/scan'
import {
  extractAddonFolders,
  removeAddonFolders,
  writeAddonFolders,
} from '../lib/wow/zip'
import { gameVersionTypeIdFor, matchVersionType } from '../lib/wow/flavors'
import {
  gameVersionFromBuild,
  interfaceFromGameVersion,
} from '../lib/wow/buildinfo'
import {
  backupDatabaseTo,
  deleteAddon,
  getAddon,
  getInstall,
  listAddons,
  listCategories,
  listInstalls,
  removeInstall,
  replaceCategories,
  replaceDatabaseFile,
  saveManagedAddon,
  syncScannedAddons,
  updateInstallPaths,
  upsertInstall,
  type NewAddon,
} from '../database'
import type {
  AddonDetail,
  BackupInspection,
  DiscoveredInstall,
  GameInstallRecord,
  GameVersionOption,
  ImportResult,
  InstalledAddonRecord,
  SearchPage,
  SearchRequest,
  UpdateAllResult,
} from '../shared/types'

let windowRef: BrowserWindow | null = null
let chain: Promise<unknown> = Promise.resolve()

export function setAddonWindow(win: BrowserWindow) {
  windowRef = win
}

async function openCurseForgeDownload(
  name: string,
  slug: string,
  fileId: number,
): Promise<never> {
  await shell.openExternal(curseForgeDownloadPage(slug, fileId))
  throw new Error(
    `${name} does not allow API downloads. Its CurseForge download page is open in your browser.`,
  )
}

function progress(message: string) {
  windowRef?.webContents.send('task-progress', message)
}

function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

async function clientOrThrow(): Promise<CurseForgeClient> {
  const key = await readApiKey()
  if (!key) throw new Error('Add a CurseForge API key in Settings first.')
  return new CurseForgeClient(key)
}

export async function bootstrapState() {
  await refreshInstallVersions()
  return {
    hasApiKey: !!(await readApiKey()),
    installs: await listInstalls(),
  }
}

async function refreshInstallVersions(): Promise<void> {
  const installs = await listInstalls()
  for (const install of installs) {
    const build = readInstallBuild(install.rootPath, install.addonsPath)
    const gameVersion = gameVersionFromBuild(build.version)
    if (!gameVersion && !build.product) continue
    const interfaceVersion =
      interfaceFromGameVersion(gameVersion) ?? install.interfaceVersion
    await upsertInstall({
      label: install.label,
      flavor: install.flavor,
      rootPath: install.rootPath,
      addonsPath: install.addonsPath,
      gameVersion: gameVersion ?? install.gameVersion,
      interfaceVersion,
      gameVersionTypeId: gameVersionTypeIdFor({
        flavor: install.flavor,
        product: build.product ?? install.product,
        interfaceVersion,
      }),
      product: build.product ?? install.product,
    })
  }
}

export async function saveApiKey(apiKey: string): Promise<void> {
  const trimmed = apiKey.trim()
  if (!trimmed) throw new Error('API key cannot be empty')
  const client = new CurseForgeClient(trimmed)
  await client.verifyKey()
  await writeApiKey(trimmed)
}

export async function removeApiKey(): Promise<void> {
  await clearApiKey()
}

export async function detectAndStoreInstalls(): Promise<GameInstallRecord[]> {
  return exclusive(async () => {
    progress('Looking for World of Warcraft...')
    const found = await autoDetectInstalls()
    const stored: GameInstallRecord[] = []
    for (const install of found) stored.push(await storeDiscovered(install))
    for (const install of stored) await scanInstall(install.id)
    return listInstalls()
  })
}

export async function addInstallFromPath(
  targetPath: string,
): Promise<GameInstallRecord[]> {
  return exclusive(async () => {
    const found = discoverInstallsAt(targetPath)
    if (found.length === 0) {
      throw new Error(
        'That folder is not a World of Warcraft install. Pick the game folder or a flavor folder such as _forever_.',
      )
    }
    const stored: GameInstallRecord[] = []
    for (const install of found) stored.push(await storeDiscovered(install))
    for (const install of stored) await scanInstall(install.id)
    return listInstalls()
  })
}

export async function forgetInstall(id: number): Promise<GameInstallRecord[]> {
  await removeInstall(id)
  return listInstalls()
}

export async function rescanInstall(
  id: number,
): Promise<InstalledAddonRecord[]> {
  return exclusive(async () => {
    await scanInstall(id)
    return listAddonsWithUpdates(id)
  })
}

export async function listAddonsWithUpdates(
  installId: number,
): Promise<InstalledAddonRecord[]> {
  const install = await requireInstall(installId)
  const addons = await listAddons(installId)
  const key = await readApiKey()
  if (!key) return addons
  const ids = [
    ...new Set(
      addons
        .map(addon => addon.curseProjectId)
        .filter((id): id is number => id != null),
    ),
  ]
  if (ids.length === 0) return addons
  try {
    const client = new CurseForgeClient(key)
    const mods = await client.getMods(ids)
    const byId = new Map(mods.map(mod => [mod.id, mod]))
    return addons.map(addon => {
      if (addon.curseProjectId == null) return addon
      const mod = byId.get(addon.curseProjectId)
      const latest = pickLatestIndex(
        mod?.latestFilesIndexes,
        install.gameVersionTypeId,
        install.gameVersion,
      )
      if (!latest) return addon
      return {
        ...addon,
        latestFileId: latest.fileId,
        updateAvailable: latest.fileId !== addon.curseFileId,
      }
    })
  } catch (error) {
    progress(
      error instanceof Error ? error.message : 'Could not check for updates',
    )
    return addons
  }
}

export async function uninstallAddon(id: number): Promise<void> {
  return exclusive(async () => {
    const addon = await getAddon(id)
    if (!addon) return
    const install = await requireInstall(addon.gameInstallId)
    await removeAddonFolders(install.addonsPath, addon.folders)
    await deleteAddon(id)
  })
}

export async function lookupWowAddon(
  slug: string,
): Promise<{ id: number; name: string } | null> {
  const client = await clientOrThrow()
  const mod = await client.findWowAddon(slug)
  if (!mod || (mod.gameId != null && mod.gameId !== WOW_GAME_ID)) return null
  return { id: mod.id, name: mod.name }
}

export async function installCurseMod(input: {
  installId: number
  modId: number
  fileId?: number
}): Promise<InstalledAddonRecord> {
  return exclusive(async () => {
    try {
      const install = await requireInstall(input.installId)
      const client = await clientOrThrow()
      const mod = await client.getMod(input.modId)
      if (mod.gameId != null && mod.gameId !== WOW_GAME_ID) {
        throw new Error(
          'That CurseForge link is not a World of Warcraft addon.',
        )
      }
      progress('Choosing a file...')
      const files = await client.getFiles(
        input.modId,
        install.gameVersionTypeId,
        install.gameVersion ?? undefined,
      )
      const listed = input.fileId
        ? (files.find(item => item.id === input.fileId) ??
          (await client.getFiles(input.modId, install.gameVersionTypeId)).find(
            item => item.id === input.fileId,
          ))
        : pickLatestFile(files, install.gameVersion)
      const file =
        listed ??
        (input.fileId ? await client.getFile(input.modId, input.fileId) : null)
      if (!file) throw new Error('No CurseForge file matches this game client.')
      if (mod.allowModDistribution === false) {
        await openCurseForgeDownload(mod.name, mod.slug, file.id)
      }
      progress(`Downloading ${file.displayName}...`)
      let zip: Uint8Array
      try {
        zip = await client.downloadFile(input.modId, file.id, file.downloadUrl)
      } catch (error) {
        if (error instanceof CurseForgeError && error.status === 403) {
          await openCurseForgeDownload(mod.name, mod.slug, file.id)
        }
        throw error
      }
      const folders = extractAddonFolders(zip)
      if (folders.length === 0)
        throw new Error('The download did not contain an addon.')
      progress('Installing...')
      await writeAddonFolders(install.addonsPath, folders)
      const primary = choosePrimaryFolder(
        folders.map(folder => folder.name),
        mod.slug,
      )
      const scanned = await scanAddonsDirectory(
        install.addonsPath,
        install.flavor,
      )
      const primaryScan = scanned.find(item => item.folderName === primary)
      const saved = await saveManagedAddon(install.id, {
        folderName: primary,
        title: primaryScan?.toc?.title || mod.name,
        version: primaryScan?.toc?.version || null,
        authors:
          primaryScan?.toc?.authors ||
          mod.authors?.map(author => author.name).join(', ') ||
          null,
        interfaceVersion: primaryScan?.toc?.interfaceVersion ?? null,
        curseProjectId: input.modId,
        curseFileId: file.id,
        fingerprint: file.fileFingerprint || primaryScan?.fingerprint || null,
        source: 'curseforge',
        summary: mod.summary ?? null,
        folders: folders.map(folder => folder.name),
      })
      progress(`Installed ${saved.title}`)
      return saved
    } catch (error) {
      progress(error instanceof Error ? error.message : 'Install failed')
      throw error
    }
  })
}

export async function updateAddon(id: number): Promise<InstalledAddonRecord> {
  const addon = await getAddon(id)
  if (!addon) throw new Error('Addon not found')
  if (addon.curseProjectId == null) {
    throw new Error('This addon is not linked to CurseForge')
  }
  const install = await requireInstall(addon.gameInstallId)
  const updated = await listAddonsWithUpdates(install.id)
  const current = updated.find(item => item.id === id) ?? addon
  return installCurseMod({
    installId: install.id,
    modId: addon.curseProjectId,
    fileId: current.latestFileId ?? undefined,
  })
}

export async function updateAll(installId: number): Promise<UpdateAllResult> {
  const addons = await listAddonsWithUpdates(installId)
  const result: UpdateAllResult = { updated: [], failed: [], skipped: 0 }
  for (const addon of addons) {
    if (addon.curseProjectId == null || !addon.updateAvailable) {
      result.skipped++
      continue
    }
    try {
      await installCurseMod({
        installId,
        modId: addon.curseProjectId,
        fileId: addon.latestFileId ?? undefined,
      })
      result.updated.push(addon.title)
    } catch (error) {
      result.failed.push({
        title: addon.title,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return result
}

export async function searchCatalog(
  request: SearchRequest,
): Promise<SearchPage> {
  const install = await requireInstall(request.installId)
  const client = await clientOrThrow()
  const categories = await ensureCategories(client)
  const page = await client.search({
    gameVersionTypeId: install.gameVersionTypeId,
    gameVersion:
      request.gameVersion === 'any'
        ? undefined
        : request.gameVersion || install.gameVersion || undefined,
    categoryIds: request.categoryIds,
    classId: addonClassId(categories) ?? undefined,
    searchFilter: request.searchFilter,
    sort: request.sort,
    sortOrder: request.sortOrder,
    index: request.index,
    pageSize: request.pageSize,
  })
  const byProject = await installedByProject(request.installId)
  return {
    ...page,
    addons: page.addons.map(addon => ({
      ...addon,
      installed: describeInstall(addon.latestFileId, byProject.get(addon.id)),
    })),
  }
}

export async function listBrowseCategories() {
  const client = await clientOrThrow()
  return browseCategories(await ensureCategories(client))
}

export async function listGameVersions(
  installId: number,
): Promise<GameVersionOption[]> {
  const install = await requireInstall(installId)
  const client = await clientOrThrow()
  return client.getGameVersions(install.gameVersionTypeId)
}

export async function getAddonDetail(
  installId: number,
  modId: number,
): Promise<AddonDetail> {
  const install = await requireInstall(installId)
  const client = await clientOrThrow()
  const detail = await loadAddonDetail(
    client,
    modId,
    install.gameVersionTypeId,
    install.gameVersion ?? undefined,
  )
  const byProject = await installedByProject(installId)
  return {
    ...detail,
    installed: describeInstall(detail.latestFileId, byProject.get(detail.id)),
  }
}

async function installedByProject(installId: number) {
  const addons = await listAddons(installId)
  const byProject = new Map<number, InstalledAddonRecord>()
  for (const addon of addons) {
    if (addon.curseProjectId != null && !byProject.has(addon.curseProjectId)) {
      byProject.set(addon.curseProjectId, addon)
    }
  }
  return byProject
}

export async function exportDataBackup(dest: string): Promise<void> {
  await backupDatabaseTo(dest)
}

export async function exportFullBackup(dest: string): Promise<void> {
  return exclusive(async () => {
    progress('Packing addons...')
    const installs = await listInstalls()
    const tempDb = path.join(os.tmpdir(), `forever-addons-${Date.now()}.sqlite`)
    await backupDatabaseTo(tempDb)
    const databaseBytes = await fs.readFile(tempDb)
    await fs.rm(tempDb, { force: true })
    const payload = []
    for (const install of installs) {
      const addons = await listAddons(install.id)
      payload.push({
        flavor: install.flavor,
        label: install.label,
        addonsPath: install.addonsPath,
        folders: [...new Set(addons.flatMap(addon => addon.folders))],
      })
    }
    const zip = await createFullBackup({ databaseBytes, installs: payload })
    await fs.writeFile(dest, Uint8Array.from(zip))
    progress('Backup saved')
  })
}

export async function inspectBackup(
  filePath: string,
): Promise<BackupInspection> {
  const bytes = await fs.readFile(filePath)
  if (isZipFile(bytes)) {
    const { manifest } = readBackupZip(bytes)
    return { kind: 'full', installs: manifest.installs }
  }
  if (isSqliteFile(bytes)) return { kind: 'sqlite', installs: [] }
  throw new Error('Pick a Forever Addons .sqlite file or a full backup .zip')
}

export async function importBackup(input: {
  filePath: string
  destinations?: Record<string, string>
}): Promise<ImportResult> {
  return exclusive(async () => {
    const bytes = await fs.readFile(input.filePath)
    if (isSqliteFile(bytes)) {
      const temp = path.join(
        os.tmpdir(),
        `forever-addons-import-${Date.now()}.sqlite`,
      )
      await fs.writeFile(temp, Uint8Array.from(bytes))
      await replaceDatabaseFile(temp)
      await fs.rm(temp, { force: true })
      const installs = await listInstalls()
      for (const install of installs) await scanInstall(install.id)
      let addonsRestored = 0
      for (const install of installs)
        addonsRestored += (await listAddons(install.id)).length
      return { installs: installs.length, addonsRestored }
    }
    if (!isZipFile(bytes)) throw new Error('Unrecognized backup file')
    const { manifest, database, files } = readBackupZip(bytes)
    const destinations = { ...(input.destinations ?? {}) }
    const current = await listInstalls()
    for (const entry of manifest.installs) {
      if (destinations[entry.flavor]) continue
      const match = current.find(install => install.flavor === entry.flavor)
      if (match) destinations[entry.flavor] = match.addonsPath
    }
    const missing = manifest.installs.filter(
      entry => !destinations[entry.flavor],
    )
    if (missing.length > 0) {
      throw new Error(
        `Choose an AddOns folder for: ${missing.map(entry => entry.label).join(', ')}`,
      )
    }
    progress('Restoring addon files...')
    const written = await extractAddonFiles(files, destinations)
    const temp = path.join(
      os.tmpdir(),
      `forever-addons-import-${Date.now()}.sqlite`,
    )
    await fs.writeFile(temp, Uint8Array.from(database))
    await replaceDatabaseFile(temp)
    await fs.rm(temp, { force: true })
    for (const entry of manifest.installs) {
      const dest = destinations[entry.flavor]
      await updateInstallPaths(
        entry.flavor,
        dest,
        path.resolve(dest, '..', '..', '..'),
      )
    }
    const restored = await listInstalls()
    for (const install of restored) await scanInstall(install.id)
    return { installs: restored.length, addonsRestored: written }
  })
}

export async function refreshCategories(): Promise<void> {
  const client = await clientOrThrow()
  await replaceCategories(await client.getCategories())
}

async function storeDiscovered(
  install: DiscoveredInstall,
): Promise<GameInstallRecord> {
  let gameVersionTypeId = install.gameVersionTypeId
  const key = await readApiKey()
  if (
    key &&
    (install.flavor === 'classic' || install.flavor === 'classic_ptr')
  ) {
    try {
      const types = await new CurseForgeClient(key).getVersionTypes()
      const matched = matchVersionType(types, {
        flavor: install.flavor,
        product: install.product,
        gameVersion: install.gameVersion,
      })
      if (matched) gameVersionTypeId = matched
    } catch {
      // Keep the interface-version fallback.
    }
  }
  return upsertInstall({
    label: install.label,
    flavor: install.flavor,
    rootPath: install.rootPath,
    addonsPath: install.addonsPath,
    gameVersion: install.gameVersion,
    interfaceVersion: install.interfaceVersion,
    gameVersionTypeId,
    product: install.product,
  })
}

async function scanInstall(installId: number): Promise<void> {
  const install = await requireInstall(installId)
  progress(`Scanning ${install.label}...`)
  const scanned = await scanAddonsDirectory(install.addonsPath, install.flavor)
  await syncScannedAddons(install.id, await matchScanned(install, scanned))
}

async function matchScanned(
  install: GameInstallRecord,
  scanned: ScannedFolder[],
): Promise<NewAddon[]> {
  const key = await readApiKey()
  const fingerprintMatches = new Map<
    number,
    { modId: number; fileId: number }
  >()
  if (key) {
    const fingerprints = scanned
      .map(folder => folder.fingerprint)
      .filter((value): value is number => value != null)
    if (fingerprints.length > 0) {
      try {
        const matches = await new CurseForgeClient(key).matchFingerprints(
          fingerprints,
        )
        for (const [fingerprint, match] of matches)
          fingerprintMatches.set(fingerprint, match)
      } catch (error) {
        progress(
          error instanceof Error ? error.message : 'Fingerprint match failed',
        )
      }
    }
  }

  const existing = await listAddons(install.id)
  const remembered = new Map<string, { modId: number; fileId: number | null }>()
  for (const addon of existing) {
    if (addon.curseProjectId == null) continue
    for (const name of addon.folders) {
      const key = name.toLowerCase()
      if (!remembered.has(key)) {
        remembered.set(key, {
          modId: addon.curseProjectId,
          fileId: addon.curseFileId,
        })
      }
    }
  }

  const records = scanned.map(folder => {
    const matched =
      folder.fingerprint != null
        ? fingerprintMatches.get(folder.fingerprint)
        : undefined
    const saved = remembered.get(folder.folderName.toLowerCase())
    const projectId =
      folder.toc?.curseProjectId ?? matched?.modId ?? saved?.modId ?? null
    return {
      folderName: folder.folderName,
      title: folder.toc?.title || folder.folderName,
      version: folder.toc?.version ?? null,
      authors: folder.toc?.authors ?? null,
      interfaceVersion: folder.toc?.interfaceVersion ?? null,
      curseProjectId: projectId,
      curseFileId: matched?.fileId ?? saved?.fileId ?? null,
      fingerprint: folder.fingerprint,
      source: projectId ? ('curseforge' as const) : ('unknown' as const),
      summary: null,
      partOf: folder.toc?.partOf ?? null,
      category: folder.toc?.category ?? null,
      dependencies: folder.toc?.dependencies ?? [],
      optionalDependencies: folder.toc?.optionalDependencies ?? [],
      folders: [folder.folderName],
    }
  })
  return groupParentAddons(records).map(group => {
    const projectId =
      group.members.find(member => member.curseProjectId != null)
        ?.curseProjectId ?? null
    const fileId =
      group.members.find(member => member.curseFileId != null)?.curseFileId ??
      null
    return {
      folderName: group.primary.folderName,
      title: group.title,
      version: group.primary.version,
      authors: group.primary.authors,
      interfaceVersion: group.primary.interfaceVersion,
      curseProjectId: projectId,
      curseFileId: fileId,
      fingerprint: group.primary.fingerprint,
      source: projectId ? 'curseforge' : group.primary.source,
      summary: group.primary.summary,
      folders: group.folders,
    }
  })
}

function choosePrimaryFolder(folders: string[], slug: string): string {
  const wanted = slug.replace(/[^a-z0-9]/gi, '').toLowerCase()
  return (
    folders.find(
      name => name.replace(/[^a-z0-9]/gi, '').toLowerCase() === wanted,
    ) ?? [...folders].sort((a, b) => a.length - b.length)[0]
  )
}

async function ensureCategories(client: CurseForgeClient) {
  const cached = await listCategories()
  if (cached.length > 0) return cached
  const categories = await client.getCategories()
  await replaceCategories(categories)
  return categories
}

async function requireInstall(id: number): Promise<GameInstallRecord> {
  const install = await getInstall(id)
  if (!install) throw new Error('Game install not found')
  return install
}
