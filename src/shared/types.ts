export type WowFlavor =
  | 'forever'
  | 'retail'
  | 'classic'
  | 'classic_era'
  | 'ptr'
  | 'beta'
  | 'classic_ptr'
  | 'xptr'

export type AddonSource = 'curseforge' | 'unknown'

export type SortKey =
  | 'downloads'
  | 'name'
  | 'updated'
  | 'popularity'
  | 'author'
  | 'released'
  | 'rating'

export type SortOrder = 'asc' | 'desc'

export const SORT_FIELD: Record<SortKey, number> = {
  popularity: 2,
  updated: 3,
  name: 4,
  author: 5,
  downloads: 6,
  released: 11,
  rating: 12,
}

export const SORT_LABELS: { key: SortKey; label: string }[] = [
  { key: 'downloads', label: 'Downloads' },
  { key: 'name', label: 'Name' },
  { key: 'updated', label: 'Last updated' },
  { key: 'popularity', label: 'Popularity' },
  { key: 'author', label: 'Author' },
  { key: 'released', label: 'Release date' },
  { key: 'rating', label: 'Rating' },
]

export type GameInstallRecord = {
  id: number
  label: string
  flavor: WowFlavor
  rootPath: string
  addonsPath: string
  gameVersion: string | null
  interfaceVersion: number | null
  gameVersionTypeId: number
  product: string | null
  detectedAt: string
}

export type InstalledAddonRecord = {
  id: number
  gameInstallId: number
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
  installedAt: string
  updatedAt: string
  folders: string[]
  updateAvailable: boolean
  latestFileId: number | null
}

export type CategoryRecord = {
  id: number
  name: string
  slug: string
  parentCategoryId: number | null
  classId: number | null
  isClass: boolean
}

export type AddonInstallState = {
  addonId: number
  installedFileId: number | null
  latestFileId: number | null
  updateAvailable: boolean
}

export type CatalogAddon = {
  id: number
  name: string
  slug: string
  summary: string
  downloadCount: number
  dateModified: string
  dateReleased: string
  logoUrl: string | null
  authors: string[]
  categories: { id: number; name: string }[]
  websiteUrl: string | null
  latestFileId: number | null
  installed: AddonInstallState | null
}

export type SearchPage = {
  addons: CatalogAddon[]
  index: number
  pageSize: number
  totalCount: number
}

export type CatalogFile = {
  id: number
  displayName: string
  fileName: string
  fileDate: string
  releaseType: number
  fileFingerprint: number
  gameVersions: string[]
  downloadCount: number
  downloadUrl: string | null
}

export type AddonDetail = {
  id: number
  name: string
  slug: string
  summary: string
  description: string
  downloadCount: number
  dateModified: string
  logoUrl: string | null
  authors: string[]
  categories: { id: number; name: string }[]
  websiteUrl: string | null
  latestFileId: number | null
  installed: AddonInstallState | null
  screenshots: { title: string; thumbnailUrl: string; url: string }[]
  files: CatalogFile[]
}

export type GameVersionOption = {
  id: number
  name: string
  slug: string
}

export type DiscoveredInstall = {
  label: string
  flavor: WowFlavor
  rootPath: string
  flavorPath: string
  addonsPath: string
  gameVersion: string | null
  interfaceVersion: number | null
  gameVersionTypeId: number
  product: string | null
}

export type Bootstrap = {
  hasApiKey: boolean
  installs: GameInstallRecord[]
}

export type BackupInspection = {
  kind: 'sqlite' | 'full'
  installs: { flavor: string; label: string; addonsPath: string }[]
}

export type ImportResult = {
  installs: number
  addonsRestored: number
}

export type UpdateAllResult = {
  updated: string[]
  failed: { title: string; error: string }[]
  skipped: number
}

export type SearchRequest = {
  installId: number
  searchFilter?: string
  categoryIds?: number[]
  gameVersion?: string
  sort?: SortKey
  sortOrder?: SortOrder
  index?: number
  pageSize?: number
}
