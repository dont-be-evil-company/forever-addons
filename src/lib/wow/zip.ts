import fs from 'node:fs/promises'
import path from 'node:path'
import { unzipSync } from 'fflate'

export type ExtractedFolder = {
  name: string
  files: { relativePath: string; data: Uint8Array }[]
}

const SAFE_SEGMENT = /^[^/\\:*?"<>|]+$/

export function extractAddonFolders(zipBytes: Uint8Array): ExtractedFolder[] {
  const entries = unzipSync(zipBytes)
  const tocPrefixes: { name: string; prefix: string }[] = []
  for (const rawPath of Object.keys(entries)) {
    const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '')
    if (
      !normalized ||
      normalized.includes('__MACOSX') ||
      normalized.endsWith('/')
    )
      continue
    if (!normalized.toLowerCase().endsWith('.toc')) continue
    const parts = normalized.split('/').filter(Boolean)
    if (parts.length < 2) {
      const name = parts[0].replace(/\.toc$/i, '')
      if (isSafeFolderName(name)) tocPrefixes.push({ name, prefix: '' })
      continue
    }
    const name = parts[parts.length - 2]
    const prefix = parts.slice(0, -1).join('/') + '/'
    if (isSafeFolderName(name)) tocPrefixes.push({ name, prefix })
  }

  const unique = new Map<string, string>()
  for (const item of tocPrefixes) {
    const current = unique.get(item.name)
    if (!current || item.prefix.length < current.length)
      unique.set(item.name, item.prefix)
  }

  const folders: ExtractedFolder[] = []
  for (const [name, prefix] of unique) {
    const files: ExtractedFolder['files'] = []
    for (const [rawPath, data] of Object.entries(entries)) {
      const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '')
      if (
        !normalized ||
        normalized.endsWith('/') ||
        normalized.includes('__MACOSX')
      )
        continue
      if (prefix && !normalized.startsWith(prefix)) continue
      if (!prefix && normalized.includes('/')) continue
      const relative = prefix ? normalized.slice(prefix.length) : normalized
      if (
        !relative ||
        relative.split('/').some(part => part === '..' || part === '.')
      )
        continue
      const ownedByLonger = [...unique.entries()].some(
        ([otherName, otherPrefix]) =>
          otherName !== name &&
          otherPrefix.startsWith(prefix) &&
          otherPrefix.length > prefix.length &&
          normalized.startsWith(otherPrefix),
      )
      if (ownedByLonger) continue
      files.push({ relativePath: relative, data })
    }
    if (files.length > 0) folders.push({ name, files })
  }
  folders.sort((a, b) => a.name.localeCompare(b.name))
  return folders
}

export function isSafeFolderName(name: string): boolean {
  return (
    !!name &&
    name !== '.' &&
    name !== '..' &&
    !name.includes('/') &&
    !name.includes('\\') &&
    SAFE_SEGMENT.test(name)
  )
}

export async function writeAddonFolders(
  addonsPath: string,
  folders: ExtractedFolder[],
): Promise<void> {
  await fs.mkdir(addonsPath, { recursive: true })
  for (const folder of folders) {
    if (!isSafeFolderName(folder.name)) {
      throw new Error(`Refusing to write addon folder "${folder.name}"`)
    }
    const dest = path.join(addonsPath, folder.name)
    await fs.rm(dest, { recursive: true, force: true })
    for (const file of folder.files) {
      const target = path.join(dest, ...file.relativePath.split('/'))
      if (!target.startsWith(dest + path.sep) && target !== dest) {
        throw new Error(
          `Refusing to write outside the addon folder: ${file.relativePath}`,
        )
      }
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, file.data)
    }
  }
}

export async function removeAddonFolders(
  addonsPath: string,
  folderNames: string[],
): Promise<void> {
  for (const name of folderNames) {
    if (!isSafeFolderName(name)) continue
    await fs.rm(path.join(addonsPath, name), { recursive: true, force: true })
  }
}
