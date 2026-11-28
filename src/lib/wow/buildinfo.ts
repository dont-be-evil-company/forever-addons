export type BuildInfo = {
  version: string | null
  product: string | null
  branch: string | null
  active: boolean
}

const EMPTY_BUILD: BuildInfo = {
  version: null,
  product: null,
  branch: null,
  active: false,
}

export function parseBuildInfo(text: string): BuildInfo {
  return selectBuild(text, null)
}

/** Pick the row for this flavor when `.build.info` lists more than one product. */
export function selectBuild(text: string, product: string | null): BuildInfo {
  const rows = parseBuildRows(text)
  if (product) {
    const match = rows.find(row => sameName(row.product, product))
    if (match) return match
  }
  return rows.find(row => row.active) ?? rows[0] ?? EMPTY_BUILD
}

export function parseFlavorInfo(text: string): string | null {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
  const value = [...lines].reverse().find(line => !line.includes('!'))
  return value || null
}

function parseBuildRows(text: string): BuildInfo[] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return []
  if ((lines[0].match(/!/g) ?? []).length > 1) return parseBuildTable(lines)
  return [parseLegacyBuild(lines)]
}

function parseLegacyBuild(lines: string[]): BuildInfo {
  const info: BuildInfo = { ...EMPTY_BUILD, active: true }
  for (const line of lines) {
    const match = line.match(/^(\w+)!STRING:\d+\|(.*)$/)
    if (!match) continue
    const value = match[2].trim() || null
    if (match[1] === 'Version') info.version = value
    if (match[1] === 'Product') info.product = value
    if (match[1] === 'Branch') info.branch = value
  }
  return info
}

function parseBuildTable(lines: string[]): BuildInfo[] {
  const columns = lines[0]
    .split('|')
    .map(cell => cell.split('!')[0]?.trim().toLowerCase() ?? '')
  const versionIdx = columns.indexOf('version')
  const productIdx = columns.indexOf('product')
  const branchIdx = columns.indexOf('branch')
  const activeIdx = columns.indexOf('active')
  return lines.slice(1).map(line => {
    const cells = line.split('|')
    return {
      version: cell(cells, versionIdx),
      product: cell(cells, productIdx),
      branch: cell(cells, branchIdx),
      active: cell(cells, activeIdx) === '1',
    }
  })
}

function cell(cells: string[], index: number): string | null {
  if (index < 0) return null
  const value = cells[index]?.trim()
  return value || null
}

function sameName(left: string | null, right: string | null): boolean {
  return !!left && !!right && left.toLowerCase() === right.toLowerCase()
}

/** `1.60.1.12345` becomes `1.60.1`. */
export function gameVersionFromBuild(version: string | null): string | null {
  if (!version) return null
  const parts = version.split('.').filter(Boolean)
  if (parts.length >= 3) return parts.slice(0, 3).join('.')
  return version
}

/** `1.60.1` becomes interface `16001`. */
export function interfaceFromGameVersion(
  gameVersion: string | null,
): number | null {
  if (!gameVersion) return null
  const parts = gameVersion.split('.').map(part => Number.parseInt(part, 10))
  if (parts.length < 3 || parts.slice(0, 3).some(part => Number.isNaN(part))) {
    return null
  }
  const [major, minor, patch] = parts
  return major * 10000 + minor * 100 + patch
}
