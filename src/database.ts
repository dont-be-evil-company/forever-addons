import { app } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createClient, type Client } from '@libsql/client'
import { eq, inArray } from 'drizzle-orm'
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import logger from 'node-color-log'
import { getDBFilePath } from './lib/ConfigFile'
import { findInstallLink } from './lib/wow/link'
import {
  categoryCache,
  gameInstall,
  installedAddon,
  installedAddonFolder,
} from './db/schema'
import type {
  AddonSource,
  CategoryRecord,
  GameInstallRecord,
  InstalledAddonRecord,
  WowFlavor,
} from './shared/types'

export type NewAddon = {
  folderName: string
  title: string
  version: string | null
  authors: string | null
  interfaceVersion: number | null
  curseProjectId: number | null
  curseFileId: number | null
  fingerprint: number | null
  source: AddonSource
  summary: string | null
  folders: string[]
}

type Database = LibSQLDatabase

let db: Database | null = null
let client: Client | null = null
let databaseFilePath: string | null = null

export const getDatabase = async (): Promise<Database> => {
  if (!db) await initDB()
  return db!
}

export const getDatabaseFilePathSync = (): string => {
  if (!databaseFilePath) throw new Error('Database is not initialized')
  return databaseFilePath
}

export const initDB = async () => {
  if (db && client) return db
  const sqlFilePath = await getDBFilePath()
  databaseFilePath = sqlFilePath
  logger.info('Initializing database', sqlFilePath)
  await fs.mkdir(path.dirname(sqlFilePath), { recursive: true })
  client = createClient({ url: `file:${sqlFilePath}` })
  db = drizzle(client)

  const migrationsPath = !app.isPackaged
    ? path.join(__dirname, '..', '..', 'drizzle')
    : path.join(process.resourcesPath, 'app.asar.unpacked', 'drizzle')

  if (!(await exists(migrationsPath))) {
    throw new Error(`Migrations folder not found: ${migrationsPath}`)
  }
  await client.execute('PRAGMA foreign_keys = OFF;')
  await migrate(db, { migrationsFolder: migrationsPath })
  await client.execute('PRAGMA foreign_keys = ON;')
  logger.info('Database ready')
  return db
}

export const closeDB = async () => {
  client?.close()
  client = null
  db = null
}

export async function backupDatabaseTo(dest: string): Promise<void> {
  const database = await getDatabase()
  void database
  if (!client) throw new Error('Database is not initialized')
  await fs.rm(dest, { force: true })
  await client.execute('PRAGMA wal_checkpoint(TRUNCATE)')
  const escaped = dest.replace(/'/g, "''")
  await client.execute(`VACUUM INTO '${escaped}'`)
}

export async function replaceDatabaseFile(source: string): Promise<void> {
  const dest = databaseFilePath ?? (await getDBFilePath())
  await closeDB()
  await fs.copyFile(source, dest)
  await fs.rm(`${dest}-wal`, { force: true })
  await fs.rm(`${dest}-shm`, { force: true })
  await initDB()
}

export async function listInstalls(): Promise<GameInstallRecord[]> {
  const database = await getDatabase()
  const rows = await database
    .select()
    .from(gameInstall)
    .orderBy(gameInstall.label)
  return rows.map(mapInstall)
}

export async function getInstall(
  id: number,
): Promise<GameInstallRecord | null> {
  const database = await getDatabase()
  const rows = await database
    .select()
    .from(gameInstall)
    .where(eq(gameInstall.id, id))
    .limit(1)
  return rows[0] ? mapInstall(rows[0]) : null
}

export async function upsertInstall(input: {
  label: string
  flavor: WowFlavor
  rootPath: string
  addonsPath: string
  gameVersion: string | null
  interfaceVersion: number | null
  gameVersionTypeId: number
  product: string | null
}): Promise<GameInstallRecord> {
  const database = await getDatabase()
  const detectedAt = new Date().toISOString()
  const existing = await database
    .select()
    .from(gameInstall)
    .where(eq(gameInstall.addonsPath, input.addonsPath))
    .limit(1)
  if (existing[0]) {
    await database
      .update(gameInstall)
      .set({
        label: input.label,
        flavor: input.flavor,
        rootPath: input.rootPath,
        gameVersion: input.gameVersion,
        interfaceVersion: input.interfaceVersion,
        gameVersionTypeId: input.gameVersionTypeId,
        product: input.product,
        detectedAt,
      })
      .where(eq(gameInstall.id, existing[0].id))
    return (await getInstall(existing[0].id))!
  }
  const inserted = await database
    .insert(gameInstall)
    .values({ ...input, detectedAt })
    .returning({ id: gameInstall.id })
  return (await getInstall(inserted[0].id))!
}

export async function updateInstallPaths(
  flavor: string,
  addonsPath: string,
  rootPath: string,
): Promise<void> {
  const database = await getDatabase()
  await database
    .update(gameInstall)
    .set({ addonsPath, rootPath })
    .where(eq(gameInstall.flavor, flavor))
}

export async function removeInstall(id: number): Promise<void> {
  const database = await getDatabase()
  await database.delete(gameInstall).where(eq(gameInstall.id, id))
}

export async function listAddons(
  installId: number,
): Promise<InstalledAddonRecord[]> {
  const database = await getDatabase()
  const rows = await database
    .select()
    .from(installedAddon)
    .where(eq(installedAddon.gameInstallId, installId))
    .orderBy(installedAddon.title)
  return attachFolders(rows.map(mapAddon))
}

export async function getAddon(
  id: number,
): Promise<InstalledAddonRecord | null> {
  const database = await getDatabase()
  const rows = await database
    .select()
    .from(installedAddon)
    .where(eq(installedAddon.id, id))
    .limit(1)
  if (!rows[0]) return null
  const [addon] = await attachFolders([mapAddon(rows[0])])
  return addon
}

export async function setAddonIgnored(
  id: number,
  ignored: boolean,
): Promise<void> {
  const database = await getDatabase()
  await database
    .update(installedAddon)
    .set({ ignored })
    .where(eq(installedAddon.id, id))
}

export async function deleteAddon(id: number): Promise<void> {
  const database = await getDatabase()
  await database.delete(installedAddon).where(eq(installedAddon.id, id))
}

export async function syncScannedAddons(
  installId: number,
  scanned: NewAddon[],
): Promise<void> {
  const database = await getDatabase()
  const existing = await listAddons(installId)
  const seen = new Set<number>()
  const now = new Date().toISOString()

  for (const addon of scanned) {
    const link = findInstallLink(addon, existing)
    if (link.dropIds.length > 0) {
      await database
        .delete(installedAddon)
        .where(inArray(installedAddon.id, link.dropIds))
      for (const id of link.dropIds) seen.add(id)
    }
    const curseProjectId = link.curseProjectId
    const curseFileId = link.curseFileId
    const kept = link.kept
      ? existing.find(row => row.id === link.kept?.id)
      : undefined
    if (kept) {
      seen.add(kept.id)
      await database
        .update(installedAddon)
        .set({
          folderName: addon.folderName,
          title: addon.title,
          version: addon.version,
          authors: addon.authors,
          interfaceVersion: addon.interfaceVersion,
          curseProjectId,
          curseFileId,
          fingerprint: addon.fingerprint ?? kept.fingerprint,
          source: curseProjectId ? 'curseforge' : addon.source,
          summary: addon.summary ?? kept.summary,
          updatedAt: now,
        })
        .where(eq(installedAddon.id, kept.id))
      await replaceExtraFolders(kept.id, addon.folders, addon.folderName)
    } else {
      const inserted = await database
        .insert(installedAddon)
        .values({
          gameInstallId: installId,
          folderName: addon.folderName,
          title: addon.title,
          version: addon.version,
          authors: addon.authors,
          interfaceVersion: addon.interfaceVersion,
          curseProjectId,
          curseFileId,
          fingerprint: addon.fingerprint,
          source: curseProjectId ? 'curseforge' : addon.source,
          ignored: false,
          summary: addon.summary,
          installedAt: now,
          updatedAt: now,
        })
        .returning({ id: installedAddon.id })
      await replaceExtraFolders(inserted[0].id, addon.folders, addon.folderName)
    }
  }

  const stale = existing
    .filter(addon => !seen.has(addon.id))
    .map(addon => addon.id)
  if (stale.length > 0) {
    await database
      .delete(installedAddon)
      .where(inArray(installedAddon.id, stale))
  }
}

export async function saveManagedAddon(
  installId: number,
  addon: NewAddon,
): Promise<InstalledAddonRecord> {
  const database = await getDatabase()
  const existing = await listAddons(installId)
  const folderNames = new Set(addon.folders.map(name => name.toLowerCase()))
  const now = new Date().toISOString()
  let ignored = false
  let installedAt = now
  const removed: number[] = []
  for (const row of existing) {
    const names = [row.folderName, ...row.folders].map(name =>
      name.toLowerCase(),
    )
    if (names.some(name => folderNames.has(name))) {
      if (row.folderName.toLowerCase() === addon.folderName.toLowerCase()) {
        ignored = row.ignored
        installedAt = row.installedAt
      }
      removed.push(row.id)
    }
  }
  if (removed.length > 0) {
    await database
      .delete(installedAddon)
      .where(inArray(installedAddon.id, removed))
  }
  const inserted = await database
    .insert(installedAddon)
    .values({
      gameInstallId: installId,
      folderName: addon.folderName,
      title: addon.title,
      version: addon.version,
      authors: addon.authors,
      interfaceVersion: addon.interfaceVersion,
      curseProjectId: addon.curseProjectId,
      curseFileId: addon.curseFileId,
      fingerprint: addon.fingerprint,
      source: addon.source,
      ignored,
      summary: addon.summary,
      installedAt,
      updatedAt: now,
    })
    .returning({ id: installedAddon.id })
  await replaceExtraFolders(inserted[0].id, addon.folders, addon.folderName)
  return (await getAddon(inserted[0].id))!
}

export async function listCategories(): Promise<CategoryRecord[]> {
  const database = await getDatabase()
  const rows = await database
    .select()
    .from(categoryCache)
    .orderBy(categoryCache.name)
  return rows.map(row => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    parentCategoryId: row.parentCategoryId,
    classId: row.classId,
    isClass: row.isClass,
  }))
}

export async function replaceCategories(
  categories: CategoryRecord[],
): Promise<void> {
  const database = await getDatabase()
  await database.delete(categoryCache)
  if (categories.length === 0) return
  await database.insert(categoryCache).values(
    categories.map(category => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      parentCategoryId: category.parentCategoryId,
      classId: category.classId,
      isClass: category.isClass,
    })),
  )
}

async function replaceExtraFolders(
  addonId: number,
  folders: string[],
  primary: string,
): Promise<void> {
  const database = await getDatabase()
  await database
    .delete(installedAddonFolder)
    .where(eq(installedAddonFolder.addonId, addonId))
  const extras = [...new Set(folders.filter(name => name !== primary))]
  if (extras.length === 0) return
  await database.insert(installedAddonFolder).values(
    extras.map(folderName => ({
      addonId,
      folderName,
    })),
  )
}

async function attachFolders(
  addons: InstalledAddonRecord[],
): Promise<InstalledAddonRecord[]> {
  if (addons.length === 0) return []
  const database = await getDatabase()
  const ids = addons.map(addon => addon.id)
  const rows = await database
    .select()
    .from(installedAddonFolder)
    .where(inArray(installedAddonFolder.addonId, ids))
  const extras = new Map<number, string[]>()
  for (const row of rows) {
    const list = extras.get(row.addonId) ?? []
    list.push(row.folderName)
    extras.set(row.addonId, list)
  }
  return addons.map(addon => ({
    ...addon,
    folders: [addon.folderName, ...(extras.get(addon.id) ?? [])],
  }))
}

function mapInstall(row: typeof gameInstall.$inferSelect): GameInstallRecord {
  return {
    id: row.id,
    label: row.label,
    flavor: row.flavor as WowFlavor,
    rootPath: row.rootPath,
    addonsPath: row.addonsPath,
    gameVersion: row.gameVersion,
    interfaceVersion: row.interfaceVersion,
    gameVersionTypeId: row.gameVersionTypeId,
    product: row.product,
    detectedAt: row.detectedAt,
  }
}

function mapAddon(
  row: typeof installedAddon.$inferSelect,
): InstalledAddonRecord {
  return {
    id: row.id,
    gameInstallId: row.gameInstallId,
    folderName: row.folderName,
    title: row.title,
    version: row.version,
    authors: row.authors,
    interfaceVersion: row.interfaceVersion,
    curseProjectId: row.curseProjectId,
    curseFileId: row.curseFileId,
    fingerprint: row.fingerprint,
    source: row.source === 'curseforge' ? 'curseforge' : 'unknown',
    ignored: row.ignored,
    summary: row.summary,
    installedAt: row.installedAt,
    updatedAt: row.updatedAt,
    folders: [row.folderName],
    updateAvailable: false,
    latestFileId: null,
  }
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}
