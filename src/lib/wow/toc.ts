import type { WowFlavor } from '../../shared/types'

export type ParsedToc = {
  fileName: string
  title: string
  version: string | null
  authors: string | null
  interfaceVersion: number | null
  curseProjectId: number | null
  partOf: string | null
  category: string | null
  dependencies: string[]
  optionalDependencies: string[]
}

const FLAVOR_SUFFIXES: Record<WowFlavor, string[]> = {
  forever: ['forever'],
  retail: ['mainline', 'retail'],
  classic: ['mists', 'cata', 'wrath', 'wotlkc', 'tbc', 'bcc', 'classic'],
  classic_era: ['vanilla', 'classic'],
  classic_ptr: ['mists', 'cata', 'wrath', 'classic'],
  ptr: ['mainline', 'retail'],
  beta: ['mainline', 'retail'],
  xptr: ['mainline'],
}

export function stripTocFormatting(value: string): string {
  return value
    .replace(/\|c[0-9a-fA-F]{8}/gi, '')
    .replace(/\|r/gi, '')
    .replace(/\|n/gi, ' ')
    .replace(/\|T[^|]*\|t/gi, '')
    .trim()
}

export function parseToc(fileName: string, text: string): ParsedToc {
  const fields = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*##\s*([^:]+)\s*:\s*(.*)$/)
    if (!match) continue
    const key = match[1].trim().toLowerCase()
    if (!fields.has(key)) fields.set(key, match[2].trim())
  }

  const title = stripTocFormatting(
    fields.get('title') || fileName.replace(/\.toc$/i, ''),
  )
  const version =
    fields.get('version') || fields.get('x-curse-packaged-version') || null
  const authors = fields.get('author') || fields.get('authors') || null
  const interfaceRaw = fields.get('interface')
  const interfaceVersion = interfaceRaw
    ? Number.parseInt(interfaceRaw.split(/[,\s]/)[0], 10)
    : null
  const projectRaw = fields.get('x-curse-project-id')
  const curseProjectId = projectRaw ? Number.parseInt(projectRaw, 10) : null
  const dependencies = splitAddonList(
    [
      fields.get('dependencies'),
      fields.get('requireddeps'),
      fields.get('dependson'),
    ]
      .filter((value): value is string => !!value)
      .join(','),
  )
  const optionalDependencies = splitAddonList(fields.get('optionaldeps'))

  return {
    fileName,
    title: title || fileName,
    version: version || null,
    authors: authors ? stripTocFormatting(authors) : null,
    interfaceVersion:
      interfaceVersion != null && !Number.isNaN(interfaceVersion)
        ? interfaceVersion
        : null,
    curseProjectId:
      curseProjectId != null && !Number.isNaN(curseProjectId)
        ? curseProjectId
        : null,
    partOf: fields.get('x-part-of')?.trim() || null,
    category: fields.get('x-category')?.trim() || null,
    dependencies,
    optionalDependencies,
  }
}

function splitAddonList(value: string | undefined): string[] {
  if (!value) return []
  return value
    .split(/[,;\s]+/)
    .map(item => item.trim())
    .filter(Boolean)
}

export function scoreTocFile(fileName: string, flavor: WowFlavor): number {
  const base = fileName.replace(/\.toc$/i, '')
  const suffix = base.match(/[_-]([A-Za-z0-9]+)$/)?.[1]?.toLowerCase() ?? ''
  const preferred = FLAVOR_SUFFIXES[flavor]
  if (suffix && preferred.includes(suffix)) return 10
  if (!suffix) return 5
  return 1
}

export function pickTocFile(
  fileNames: string[],
  flavor: WowFlavor,
): string | null {
  const tocs = fileNames.filter(name => name.toLowerCase().endsWith('.toc'))
  if (tocs.length === 0) return null
  return [...tocs].sort((a, b) => {
    const score = scoreTocFile(b, flavor) - scoreTocFile(a, flavor)
    if (score !== 0) return score
    return a.localeCompare(b)
  })[0]
}
