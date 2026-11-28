import fs from 'node:fs/promises'
import path from 'node:path'
import { fingerprintBuffer, fingerprintConcat } from '../curseforge/fingerprint'
import { parseToc, pickTocFile, type ParsedToc } from './toc'
import type { WowFlavor } from '../../shared/types'

const TOC_NAME =
  /^([^/\\]+)[/\\]\1([_-](mainline|bcc|tbc|classic|vanilla|wrath|wotlkc|cata|mists|forever|camelot))?\.toc$/i

export type ScannedFolder = {
  folderName: string
  toc: ParsedToc | null
  fingerprint: number | null
}

export async function scanAddonsDirectory(
  addonsPath: string,
  flavor: WowFlavor,
): Promise<ScannedFolder[]> {
  let entries: string[]
  try {
    entries = await fs.readdir(addonsPath)
  } catch {
    return []
  }
  const scanned: ScannedFolder[] = []
  for (const name of entries) {
    if (name.startsWith('.')) continue
    const folder = path.join(addonsPath, name)
    let stat
    try {
      stat = await fs.stat(folder)
    } catch {
      continue
    }
    if (!stat.isDirectory()) continue
    const result = await scanAddonFolder(folder, flavor)
    if (result) scanned.push(result)
  }
  scanned.sort((a, b) => a.folderName.localeCompare(b.folderName))
  return scanned
}

export async function scanAddonFolder(
  folderPath: string,
  flavor: WowFlavor,
): Promise<ScannedFolder | null> {
  const files = await listFiles(folderPath)
  if (files.length === 0) return null
  const fileMap = new Map<string, string>()
  for (const file of files) fileMap.set(file.toLowerCase(), file)

  const rootTocs = files.filter(
    file =>
      path.dirname(file) === folderPath && file.toLowerCase().endsWith('.toc'),
  )
  if (rootTocs.length === 0) return null
  const picked = pickTocFile(
    rootTocs.map(file => path.basename(file)),
    flavor,
  )
  let toc: ParsedToc | null = null
  if (picked) {
    const tocPath =
      rootTocs.find(file => path.basename(file) === picked) ?? rootTocs[0]
    const text = await fs.readFile(tocPath, 'utf8')
    toc = parseToc(path.basename(tocPath), text)
  }

  const matched = await collectFingerprintFiles(folderPath, files, fileMap)
  let fingerprint: number | null = null
  if (matched.length > 0) {
    const hashes: number[] = []
    for (const file of matched) {
      const data = await fs.readFile(file)
      hashes.push(fingerprintBuffer(data))
    }
    fingerprint = fingerprintConcat(hashes)
  }

  return {
    folderName: path.basename(folderPath),
    toc,
    fingerprint,
  }
}

async function listFiles(folder: string): Promise<string[]> {
  const out: string[] = []
  const walk = async (dir: string) => {
    let entries
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile()) out.push(full)
    }
  }
  await walk(folder)
  return out
}

async function collectFingerprintFiles(
  folderPath: string,
  files: string[],
  fileMap: Map<string, string>,
): Promise<string[]> {
  const parent = path.dirname(folderPath) + path.sep
  const seeds: string[] = []
  for (const file of files) {
    const relative = file.toLowerCase().startsWith(parent.toLowerCase())
      ? file.slice(parent.length)
      : file
    const normalized = relative.replace(/\\/g, '/')
    if (TOC_NAME.test(normalized) || /[/\\]bindings\.xml$/i.test(relative)) {
      seeds.push(file)
    }
  }
  const matched: string[] = []
  const seen = new Set<string>()
  for (const seed of seeds) {
    await followIncludes(seed, matched, seen, fileMap)
  }
  matched.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
  return matched
}

async function followIncludes(
  filePath: string,
  matched: string[],
  seen: Set<string>,
  fileMap: Map<string, string>,
): Promise<void> {
  const real = fileMap.get(filePath.toLowerCase())
  if (!real || seen.has(real)) return
  seen.add(real)
  matched.push(real)
  const ext = path.extname(real).toLowerCase()
  if (ext !== '.toc' && ext !== '.xml') return
  let text: string
  try {
    text = await fs.readFile(real, 'utf8')
  } catch {
    return
  }
  const includes = ext === '.toc' ? tocIncludes(text) : xmlIncludes(text)
  const dir = path.dirname(real)
  for (const include of includes) {
    if (include.includes('..')) continue
    const next = path.join(dir, include.replace(/\\/g, path.sep))
    await followIncludes(next, matched, seen, fileMap)
  }
}

function tocIncludes(text: string): string[] {
  const includes: string[] = []
  for (const line of text.split(/\r?\n/)) {
    const stripped = line.replace(/\s*#.*$/, '').trim()
    const match = stripped.match(/^(.+\.(?:xml|lua))$/i)
    if (match) includes.push(match[1].trim())
  }
  return includes
}

function xmlIncludes(text: string): string[] {
  const withoutComments = text.replace(/<!--[\s\S]*?-->/g, '')
  const includes: string[] = []
  const regex = /<(?:Include|Script)\s+file=["']([^"']+)["']/gi
  let match: RegExpExecArray | null
  while ((match = regex.exec(withoutComments)) !== null) {
    includes.push(match[1].trim())
  }
  return includes
}
