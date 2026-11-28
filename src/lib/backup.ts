import fs from 'node:fs/promises'
import path from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { WowFlavor } from '../shared/types'

export type BackupInstall = {
  flavor: WowFlavor | string
  label: string
  addonsPath: string
  folders: string[]
}

export type BackupManifest = {
  version: 1
  kind: 'full'
  createdAt: string
  installs: { flavor: string; label: string; addonsPath: string }[]
}

export async function createFullBackup(input: {
  databaseBytes: ArrayLike<number>
  installs: BackupInstall[]
}): Promise<Uint8Array> {
  const createdAt = new Date().toISOString()
  const manifest: BackupManifest = {
    version: 1,
    kind: 'full',
    createdAt,
    installs: input.installs.map(install => ({
      flavor: install.flavor,
      label: install.label,
      addonsPath: install.addonsPath,
    })),
  }
  const files: Record<string, Uint8Array> = {
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
    'database.sqlite': Uint8Array.from(input.databaseBytes),
  }
  for (const install of input.installs) {
    for (const folder of install.folders) {
      if (!isSafeName(folder)) continue
      const source = path.join(install.addonsPath, folder)
      await addDirectory(files, source, `addons/${install.flavor}/${folder}`)
    }
  }
  return zipSync(files, { level: 6 })
}

export function readBackupZip(bytes: ArrayLike<number>): {
  manifest: BackupManifest
  database: Uint8Array
  files: Record<string, Uint8Array>
} {
  const files = unzipSync(Uint8Array.from(bytes))
  const manifestBytes = files['manifest.json']
  const database = files['database.sqlite']
  if (!manifestBytes || !database) {
    throw new Error('Backup zip is missing manifest.json or database.sqlite')
  }
  const manifest = JSON.parse(strFromU8(manifestBytes)) as BackupManifest
  if (manifest.version !== 1 || manifest.kind !== 'full') {
    throw new Error('Unrecognized backup manifest')
  }
  return { manifest, database, files }
}

export async function extractAddonFiles(
  files: Record<string, Uint8Array>,
  destinations: Record<string, string>,
): Promise<number> {
  let written = 0
  for (const [name, data] of Object.entries(files)) {
    if (!name.startsWith('addons/') || name.endsWith('/')) continue
    const parts = name.split('/')
    if (parts.length < 4) continue
    const flavor = parts[1]
    const folder = parts[2]
    const relative = parts.slice(3)
    if (!destinations[flavor] || !isSafeName(folder)) continue
    if (relative.some(part => !isSafeName(part))) continue
    const destRoot = path.join(destinations[flavor], folder)
    const target = path.join(destRoot, ...relative)
    const resolvedRoot = path.resolve(destRoot)
    const resolvedTarget = path.resolve(target)
    if (
      !resolvedTarget.startsWith(resolvedRoot + path.sep) &&
      resolvedTarget !== resolvedRoot
    ) {
      continue
    }
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, data)
    written++
  }
  return written
}

export function isSqliteFile(bytes: ArrayLike<number>): boolean {
  const count = Math.min(15, bytes.length)
  const chars: number[] = []
  for (let i = 0; i < count; i++) chars.push(bytes[i])
  return String.fromCharCode(...chars) === 'SQLite format 3'
}

export function isZipFile(bytes: ArrayLike<number>): boolean {
  return bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b
}

async function addDirectory(
  files: Record<string, Uint8Array>,
  source: string,
  prefix: string,
): Promise<void> {
  let stat
  try {
    stat = await fs.stat(source)
  } catch {
    return
  }
  if (!stat.isDirectory()) return
  const walk = async (dir: string, rel: string) => {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) await walk(full, nextRel)
      else if (entry.isFile()) {
        files[`${prefix}/${nextRel}`] = Uint8Array.from(await fs.readFile(full))
      }
    }
  }
  await walk(source, '')
}

function isSafeName(name: string): boolean {
  return (
    !!name &&
    name !== '.' &&
    name !== '..' &&
    !name.includes('/') &&
    !name.includes('\\')
  )
}
