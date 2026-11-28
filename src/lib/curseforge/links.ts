export type CurseForgeInstallLink = {
  modId?: number
  fileId?: number
  slug?: string
}

const WOW_ADDON_PATH =
  /^\/wow\/addons\/([a-z0-9-]+)(?:\/(?:files|download)\/(\d+))?\/?$/i

/** CurseForge "Install" buttons use curseforge://install?addonId=&fileId=. */
export function parseCurseForgeInstallLink(
  raw: string,
): CurseForgeInstallLink | null {
  const text = raw.trim().replace(/^['"]|['"]$/g, '')
  if (!text) return null
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }

  if (url.protocol === 'curseforge:') return parseCurseForgeProtocol(url)
  if (url.protocol === 'https:' || url.protocol === 'http:')
    return parseCurseForgeWeb(url)
  return null
}

function parseCurseForgeProtocol(url: URL): CurseForgeInstallLink | null {
  const remote = url.searchParams.get('remoteUrl')
  if (remote) {
    const nested = parseCurseForgeInstallLink(remote)
    if (nested) return mergeIds(nested, idsFromQuery(url.searchParams))
  }
  const fromQuery = idsFromQuery(url.searchParams)
  if (fromQuery.modId != null || fromQuery.slug) return fromQuery
  return null
}

function parseCurseForgeWeb(url: URL): CurseForgeInstallLink | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  if (host !== 'curseforge.com') return null
  const match = url.pathname.match(WOW_ADDON_PATH)
  if (!match) return null
  const slug = match[1]?.toLowerCase()
  const fileId = positiveId(match[2])
  if (!slug) return null
  return fileId == null ? { slug } : { slug, fileId }
}

function idsFromQuery(params: URLSearchParams): CurseForgeInstallLink {
  const modId = firstId(params, ['addonId', 'modId', 'projectId'])
  const fileId = firstId(params, ['fileId', 'file'])
  const link: CurseForgeInstallLink = {}
  if (modId != null) link.modId = modId
  if (fileId != null) link.fileId = fileId
  return link
}

function mergeIds(
  primary: CurseForgeInstallLink,
  extra: CurseForgeInstallLink,
): CurseForgeInstallLink {
  return {
    modId: primary.modId ?? extra.modId,
    fileId: primary.fileId ?? extra.fileId,
    slug: primary.slug,
  }
}

function firstId(params: URLSearchParams, names: string[]): number | undefined {
  for (const name of names) {
    const id = positiveId(params.get(name) ?? undefined)
    if (id != null) return id
  }
  return undefined
}

export function curseForgeDownloadPage(slug: string, fileId: number): string {
  return `https://www.curseforge.com/wow/addons/${encodeURIComponent(slug)}/files/${fileId}`
}

function positiveId(value: string | undefined): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : undefined
}
