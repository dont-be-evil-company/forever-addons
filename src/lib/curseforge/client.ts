import type {
  AddonDetail,
  AddonInstallState,
  CatalogAddon,
  CatalogFile,
  CategoryRecord,
  GameVersionOption,
} from '../../shared/types'
import {
  buildCategorySearches,
  buildSearchParams,
  compareCatalogAddons,
  type SearchQueryInput,
} from './query'

const API = 'https://api.curseforge.com'

export class CurseForgeError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'CurseForgeError'
  }
}

type RawMod = {
  id: number
  gameId?: number
  name: string
  slug: string
  summary?: string
  downloadCount?: number
  dateModified?: string
  dateReleased?: string
  logo?: { thumbnailUrl?: string; url?: string }
  authors?: { name: string }[]
  categories?: { id: number; name: string }[]
  links?: { websiteUrl?: string }
  allowModDistribution?: boolean | null
  screenshots?: { title?: string; thumbnailUrl?: string; url?: string }[]
  latestFilesIndexes?: RawFileIndex[]
  classId?: number
}

export type RawFileIndex = {
  gameVersion?: string
  fileId: number
  filename?: string
  releaseType?: number
  gameVersionTypeId?: number
}

type RawFile = {
  id: number
  displayName?: string
  fileName?: string
  fileDate?: string
  releaseType?: number
  fileFingerprint?: number
  gameVersions?: string[]
  downloadCount?: number
  downloadUrl?: string | null
}

type RawCategory = {
  id: number
  name: string
  slug: string
  parentCategoryId?: number
  classId?: number
  isClass?: boolean
}

export type LatestFileChoice = {
  fileId: number
  releaseType: number
  gameVersion: string | null
}

export class CurseForgeClient {
  constructor(private readonly apiKey: string) {}

  async search(input: SearchQueryInput & { categoryIds?: number[] }): Promise<{
    addons: CatalogAddon[]
    index: number
    pageSize: number
    totalCount: number
  }> {
    const queries = buildCategorySearches(input)
    const pages = await Promise.all(
      queries.map(async params => {
        const body = await this.get<{
          data: RawMod[]
          pagination?: {
            index?: number
            pageSize?: number
            totalCount?: number
          }
        }>(`/v1/mods/search?${params.toString()}`)
        return body
      }),
    )
    const byId = new Map<number, CatalogAddon>()
    for (const page of pages) {
      for (const mod of page.data ?? []) {
        byId.set(
          mod.id,
          mapMod(mod, input.gameVersionTypeId, input.gameVersion),
        )
      }
    }
    const addons = [...byId.values()]
    const sort = input.sort ?? 'downloads'
    const sortOrder =
      input.sortOrder ?? (sort === 'name' || sort === 'author' ? 'asc' : 'desc')
    if (queries.length > 1) {
      addons.sort((a, b) => compareCatalogAddons(a, b, sort, sortOrder))
    }
    const totalCount =
      queries.length > 1
        ? addons.length
        : (pages[0]?.pagination?.totalCount ?? addons.length)
    const params = buildSearchParams(input)
    return {
      addons,
      index: Number(params.get('index') ?? 0),
      pageSize: Number(params.get('pageSize') ?? addons.length),
      totalCount,
    }
  }

  async getMod(modId: number): Promise<RawMod> {
    const body = await this.get<{ data: RawMod }>(`/v1/mods/${modId}`)
    return body.data
  }

  async findWowAddon(slug: string): Promise<RawMod | null> {
    const params = new URLSearchParams()
    params.set('gameId', '1')
    params.set('slug', slug)
    params.set('pageSize', '5')
    const body = await this.get<{ data: RawMod[] }>(`/v1/mods/search?${params}`)
    const wanted = slug.toLowerCase()
    return (
      (body.data ?? []).find(mod => mod.slug.toLowerCase() === wanted) ?? null
    )
  }

  async getFile(modId: number, fileId: number): Promise<CatalogFile | null> {
    try {
      const body = await this.get<{ data: RawFile }>(
        `/v1/mods/${modId}/files/${fileId}`,
      )
      return body.data ? mapFile(body.data) : null
    } catch {
      return null
    }
  }

  async getMods(modIds: number[]): Promise<RawMod[]> {
    if (modIds.length === 0) return []
    const mods: RawMod[] = []
    for (let i = 0; i < modIds.length; i += 50) {
      const chunk = modIds.slice(i, i + 50)
      const body = await this.post<{ data: RawMod[] }>('/v1/mods', {
        modIds: chunk,
      })
      mods.push(...(body.data ?? []))
    }
    return mods
  }

  async getDescription(modId: number): Promise<string> {
    try {
      const body = await this.get<{ data: string }>(
        `/v1/mods/${modId}/description`,
      )
      return htmlToText(body.data ?? '')
    } catch {
      return ''
    }
  }

  async getFiles(
    modId: number,
    gameVersionTypeId: number,
    gameVersion?: string,
  ): Promise<CatalogFile[]> {
    const params = new URLSearchParams()
    params.set('gameVersionTypeId', String(gameVersionTypeId))
    params.set('pageSize', '50')
    if (gameVersion) params.set('gameVersion', gameVersion)
    const body = await this.get<{ data: RawFile[] }>(
      `/v1/mods/${modId}/files?${params.toString()}`,
    )
    return (body.data ?? []).map(mapFile)
  }

  async getDownloadUrl(modId: number, fileId: number): Promise<string> {
    const body = await this.get<{ data: string }>(
      `/v1/mods/${modId}/files/${fileId}/download-url`,
    )
    if (!body.data)
      throw new CurseForgeError('CurseForge did not return a download URL', 404)
    return body.data
  }

  async downloadFile(
    modId: number,
    fileId: number,
    downloadUrl?: string | null,
  ): Promise<Uint8Array> {
    const direct = usableDownloadUrl(downloadUrl)
    const url = direct ?? (await this.getDownloadUrl(modId, fileId))
    const response = await fetch(url)
    if (!response.ok) {
      throw new CurseForgeError(
        `Download failed (${response.status})`,
        response.status,
      )
    }
    return new Uint8Array(await response.arrayBuffer())
  }

  async getCategories(): Promise<CategoryRecord[]> {
    const body = await this.get<{ data: RawCategory[] }>(
      '/v1/categories?gameId=1',
    )
    return (body.data ?? []).map(category => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      parentCategoryId: category.parentCategoryId ?? null,
      classId: category.classId ?? null,
      isClass: category.isClass === true,
    }))
  }

  async getVersionTypes(): Promise<
    { id: number; slug: string; name: string }[]
  > {
    const body = await this.get<{
      data: { id: number; slug: string; name: string }[]
    }>('/v1/games/1/version-types')
    return body.data ?? []
  }

  async getGameVersions(
    gameVersionTypeId: number,
  ): Promise<GameVersionOption[]> {
    const body = await this.get<{
      data: {
        type?: number
        versions?: { id: number; slug: string; name: string }[]
      }[]
    }>('/v2/games/1/versions')
    const group = (body.data ?? []).find(
      item => item.type === gameVersionTypeId,
    )
    return (group?.versions ?? []).map(version => ({
      id: version.id,
      name: version.name,
      slug: version.slug,
    }))
  }

  async matchFingerprints(
    fingerprints: number[],
  ): Promise<Map<number, { modId: number; fileId: number }>> {
    const matches = new Map<number, { modId: number; fileId: number }>()
    const unique = [...new Set(fingerprints.filter(value => value > 0))]
    for (let i = 0; i < unique.length; i += 100) {
      const chunk = unique.slice(i, i + 100)
      const body = await this.post<{
        data?: {
          exactMatches?: {
            id: number
            file?: { id: number; fileFingerprint?: number }
          }[]
        }
      }>('/v1/fingerprints', { fingerprints: chunk })
      for (const match of body.data?.exactMatches ?? []) {
        const fingerprint = match.file?.fileFingerprint
        if (fingerprint == null || match.file?.id == null) continue
        matches.set(fingerprint, { modId: match.id, fileId: match.file.id })
      }
    }
    return matches
  }

  async verifyKey(): Promise<void> {
    await this.get('/v1/games/1')
  }

  private async get<T>(pathname: string): Promise<T> {
    return this.request<T>(pathname)
  }

  private async post<T>(pathname: string, body: unknown): Promise<T> {
    return this.request<T>(pathname, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
    })
  }

  private async request<T>(pathname: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${API}${pathname}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        'x-api-key': this.apiKey,
        ...(init?.headers ?? {}),
      },
    })
    if (!response.ok) {
      const text = await response.text()
      throw new CurseForgeError(
        `CurseForge ${response.status}: ${text.slice(0, 280) || response.statusText}`,
        response.status,
      )
    }
    return (await response.json()) as T
  }
}

export function pickLatestFile(
  files: CatalogFile[],
  gameVersion?: string | null,
): CatalogFile | null {
  if (files.length === 0) return null
  const ranked = [...files].sort((a, b) => compareFiles(a, b, gameVersion))
  return ranked[0] ?? null
}

function compareFiles(
  a: CatalogFile,
  b: CatalogFile,
  gameVersion?: string | null,
): number {
  const release = releaseRank(a.releaseType) - releaseRank(b.releaseType)
  if (release !== 0) return release
  const version =
    (gameVersion && a.gameVersions.includes(gameVersion) ? 0 : 1) -
    (gameVersion && b.gameVersions.includes(gameVersion) ? 0 : 1)
  if (version !== 0) return version
  return Date.parse(b.fileDate || '0') - Date.parse(a.fileDate || '0')
}

export function pickLatestIndex(
  indexes: RawFileIndex[] | undefined,
  gameVersionTypeId: number,
  gameVersion?: string | null,
): LatestFileChoice | null {
  const relevant = (indexes ?? []).filter(
    index =>
      index.gameVersionTypeId == null ||
      index.gameVersionTypeId === gameVersionTypeId,
  )
  if (relevant.length === 0) return null
  const ranked = [...relevant].sort((a, b) => {
    const release = releaseRank(a.releaseType) - releaseRank(b.releaseType)
    if (release !== 0) return release
    const version =
      versionRank(a.gameVersion, gameVersion) -
      versionRank(b.gameVersion, gameVersion)
    if (version !== 0) return version
    return b.fileId - a.fileId
  })
  const best = ranked[0]
  return {
    fileId: best.fileId,
    releaseType: best.releaseType ?? 1,
    gameVersion: best.gameVersion ?? null,
  }
}

export function describeInstall(
  latestFileId: number | null,
  installed: { id: number; curseFileId: number | null } | undefined,
): AddonInstallState | null {
  if (!installed) return null
  return {
    addonId: installed.id,
    installedFileId: installed.curseFileId,
    latestFileId,
    updateAvailable:
      latestFileId != null && latestFileId !== installed.curseFileId,
  }
}

export function addonClassId(categories: CategoryRecord[]): number | null {
  const addonClass = categories.find(
    category =>
      category.isClass &&
      (category.slug.toLowerCase() === 'addons' ||
        category.name.toLowerCase() === 'addons'),
  )
  return addonClass?.id ?? null
}

export function browseCategories(
  categories: CategoryRecord[],
): CategoryRecord[] {
  const classId = addonClassId(categories)
  return categories
    .filter(category => !category.isClass)
    .filter(category =>
      classId == null
        ? true
        : category.classId === classId || category.parentCategoryId === classId,
    )
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function loadAddonDetail(
  client: CurseForgeClient,
  modId: number,
  gameVersionTypeId: number,
  gameVersion?: string,
): Promise<AddonDetail> {
  const [mod, description, files] = await Promise.all([
    client.getMod(modId),
    client.getDescription(modId),
    client.getFiles(modId, gameVersionTypeId, gameVersion),
  ])
  const catalog = mapMod(mod, gameVersionTypeId, gameVersion)
  return {
    ...catalog,
    description: description || catalog.summary,
    screenshots: (mod.screenshots ?? [])
      .filter(shot => shot.thumbnailUrl || shot.url)
      .map(shot => ({
        title: shot.title ?? '',
        thumbnailUrl: shot.thumbnailUrl || shot.url || '',
        url: shot.url || shot.thumbnailUrl || '',
      })),
    files,
  }
}

function mapMod(
  mod: RawMod,
  gameVersionTypeId?: number,
  gameVersion?: string | null,
): CatalogAddon {
  const latest =
    gameVersionTypeId == null
      ? null
      : pickLatestIndex(mod.latestFilesIndexes, gameVersionTypeId, gameVersion)
  return {
    id: mod.id,
    name: mod.name,
    slug: mod.slug,
    summary: mod.summary ?? '',
    downloadCount: mod.downloadCount ?? 0,
    dateModified: mod.dateModified ?? '',
    dateReleased: mod.dateReleased ?? '',
    logoUrl: mod.logo?.thumbnailUrl || mod.logo?.url || null,
    authors: (mod.authors ?? []).map(author => author.name),
    categories: (mod.categories ?? []).map(category => ({
      id: category.id,
      name: category.name,
    })),
    websiteUrl: mod.links?.websiteUrl ?? null,
    latestFileId: latest?.fileId ?? null,
    installed: null,
  }
}

function mapFile(file: RawFile): CatalogFile {
  return {
    id: file.id,
    displayName: file.displayName || file.fileName || `File ${file.id}`,
    fileName: file.fileName || '',
    fileDate: file.fileDate || '',
    releaseType: file.releaseType ?? 1,
    fileFingerprint: file.fileFingerprint ?? 0,
    gameVersions: file.gameVersions ?? [],
    downloadCount: file.downloadCount ?? 0,
    downloadUrl: usableDownloadUrl(file.downloadUrl),
  }
}

function usableDownloadUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.href
  } catch {
    return null
  }
}

function releaseRank(releaseType: number | undefined): number {
  if (releaseType === 1) return 0
  if (releaseType === 2) return 1
  return 2
}

function versionRank(
  fileVersion: string | null | undefined,
  wanted?: string | null,
): number {
  if (!wanted) return 0
  return fileVersion === wanted ? 0 : 1
}

function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<li>/gi, '- ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
