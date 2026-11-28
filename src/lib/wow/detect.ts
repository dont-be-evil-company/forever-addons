import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  gameVersionFromBuild,
  interfaceFromGameVersion,
  parseFlavorInfo,
  selectBuild,
} from './buildinfo'
import {
  flavorFromFolderName,
  gameVersionTypeIdFor,
  isFlavorFolder,
} from './flavors'
import type { DiscoveredInstall, WowFlavor } from '../../shared/types'

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  '.cache',
  '.npm',
  '.cargo',
  '.rustup',
  '.nvm',
  '.mozilla',
  '.thunderbird',
  '.config',
  'Library',
  'AppData',
  'node_modules',
  '__pycache__',
  '.venv',
  'venv',
  'site-packages',
  'Cache',
  'Code Cache',
  'GPUCache',
  'shadercache',
  '.steam',
  'Steam',
  'compatdata',
])

export function discoverInstallsAt(targetPath: string): DiscoveredInstall[] {
  if (!fs.existsSync(targetPath)) return []
  const stat = fs.statSync(targetPath)
  if (!stat.isDirectory()) return []
  const base = path.basename(targetPath)
  if (isFlavorFolder(base)) {
    const install = readFlavorDir(path.dirname(targetPath), targetPath)
    return install ? [install] : []
  }
  return readWowRoot(targetPath)
}

export function findInstallsUnder(
  root: string,
  maxDepth: number,
): DiscoveredInstall[] {
  const found: DiscoveredInstall[] = []
  if (!fs.existsSync(root)) return found
  let visited = 0
  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth || visited > 8000) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (SKIP_DIRS.has(entry.name)) continue
      visited++
      const full = path.join(dir, entry.name)
      if (isFlavorFolder(entry.name)) {
        const install = readFlavorDir(dir, full)
        if (install) found.push(install)
        continue
      }
      if (/world of warcraft/i.test(entry.name)) {
        found.push(...readWowRoot(full))
      }
      walk(full, depth + 1)
    }
  }
  walk(root, 0)
  return dedupeInstalls(found)
}

export function defaultSearchRoots(
  home: string,
  platform: NodeJS.Platform,
): string[] {
  const roots = [
    path.join(home, 'Games'),
    path.join(home, 'Games', 'world-of-warcraft'),
    path.join(home, 'Games', 'World of Warcraft'),
    path.join(home, '.steam', 'steam', 'steamapps', 'common'),
    path.join(home, '.local', 'share', 'Steam', 'steamapps', 'common'),
    path.join(
      home,
      '.var',
      'app',
      'com.valvesoftware.Steam',
      '.local',
      'share',
      'Steam',
      'steamapps',
      'common',
    ),
    path.join(home, '.wine', 'drive_c', 'Program Files (x86)'),
    path.join(home, '.wine', 'drive_c', 'Program Files'),
    path.join(home, '.local', 'share', 'lutris', 'runners'),
  ]
  if (platform === 'darwin') {
    roots.unshift(
      '/Applications/World of Warcraft',
      path.join(home, 'Applications'),
    )
  }
  if (platform === 'win32') {
    const programFiles = process.env.ProgramFiles
    const programFilesX86 = process.env['ProgramFiles(x86)']
    if (programFiles)
      roots.unshift(path.join(programFiles, 'World of Warcraft'))
    if (programFilesX86)
      roots.unshift(path.join(programFilesX86, 'World of Warcraft'))
    roots.unshift('C:\\Program Files\\World of Warcraft')
    roots.unshift('C:\\Program Files (x86)\\World of Warcraft')
  }
  return roots
}

export async function autoDetectInstalls(): Promise<DiscoveredInstall[]> {
  const home = os.homedir()
  const roots = defaultSearchRoots(home, process.platform)
  if (process.platform === 'win32') {
    const fromRegistry = await readWindowsInstallPath()
    if (fromRegistry) roots.unshift(fromRegistry)
  }
  const found: DiscoveredInstall[] = []
  const seenRoots = new Set<string>()
  for (const root of roots) {
    const key = path.resolve(root)
    if (seenRoots.has(key) || !fs.existsSync(root)) continue
    seenRoots.add(key)
    found.push(...discoverInstallsAt(root))
    found.push(...findInstallsUnder(root, 3))
  }
  found.push(...findInstallsUnder(home, 5))
  return dedupeInstalls(found)
}

async function readWindowsInstallPath(): Promise<string | null> {
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const exec = promisify(execFile)
  const keys = [
    'HKLM\\SOFTWARE\\WOW6432Node\\Blizzard Entertainment\\World of Warcraft',
    'HKLM\\SOFTWARE\\Blizzard Entertainment\\World of Warcraft',
    'HKCU\\SOFTWARE\\Blizzard Entertainment\\World of Warcraft',
  ]
  for (const key of keys) {
    try {
      const { stdout } = await exec('reg', ['query', key, '/v', 'InstallPath'])
      const match = stdout.match(/InstallPath\s+REG_SZ\s+(.+)/i)
      if (match?.[1]) return match[1].trim()
    } catch {
      // Key missing on this machine.
    }
  }
  return null
}

function readWowRoot(rootPath: string): DiscoveredInstall[] {
  if (!fs.existsSync(rootPath)) return []
  let entries: string[]
  try {
    entries = fs.readdirSync(rootPath)
  } catch {
    return []
  }
  const installs: DiscoveredInstall[] = []
  for (const name of entries) {
    if (!isFlavorFolder(name)) continue
    const flavorPath = path.join(rootPath, name)
    try {
      if (!fs.statSync(flavorPath).isDirectory()) continue
    } catch {
      continue
    }
    const install = readFlavorDir(rootPath, flavorPath)
    if (install) installs.push(install)
  }
  return installs
}

function readFlavorDir(
  rootPath: string,
  flavorPath: string,
): DiscoveredInstall | null {
  const info = flavorFromFolderName(path.basename(flavorPath))
  if (!info) return null
  const build = readBuild(rootPath, flavorPath)
  const gameVersion = gameVersionFromBuild(build.version)
  const interfaceVersion = interfaceFromGameVersion(gameVersion)
  return {
    label: info.label,
    flavor: info.flavor,
    rootPath,
    flavorPath,
    addonsPath: path.join(flavorPath, 'Interface', 'AddOns'),
    gameVersion,
    interfaceVersion,
    gameVersionTypeId: gameVersionTypeIdFor({
      flavor: info.flavor,
      product: build.product,
      interfaceVersion,
    }),
    product: build.product,
  }
}

export function readInstallBuild(
  rootPath: string,
  addonsPath: string,
): { version: string | null; product: string | null } {
  return readBuild(rootPath, path.resolve(addonsPath, '..', '..'))
}

function readBuild(
  rootPath: string,
  flavorPath: string,
): { version: string | null; product: string | null } {
  const flavorProduct = readFlavorProduct(flavorPath)
  const files = [
    path.join(flavorPath, '.build.info'),
    path.join(path.dirname(flavorPath), '.build.info'),
    path.join(rootPath, '.build.info'),
  ]
  const seen = new Set<string>()
  for (const file of files) {
    const key = path.resolve(file)
    if (seen.has(key)) continue
    seen.add(key)
    const text = readText(file)
    if (!text) continue
    const parsed = selectBuild(text, flavorProduct)
    if (parsed.version || parsed.product) {
      return {
        version: parsed.version,
        product: parsed.product ?? flavorProduct,
      }
    }
  }
  return { version: null, product: flavorProduct }
}

function readFlavorProduct(flavorPath: string): string | null {
  const text = readText(path.join(flavorPath, '.flavor.info'))
  return text ? parseFlavorInfo(text) : null
}

function readText(file: string): string | null {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

export function dedupeInstalls(
  installs: DiscoveredInstall[],
): DiscoveredInstall[] {
  const byPath = new Map<string, DiscoveredInstall>()
  for (const install of installs) {
    byPath.set(path.resolve(install.addonsPath), install)
  }
  return [...byPath.values()].sort((a, b) => a.label.localeCompare(b.label))
}

export function flavorLabel(flavor: WowFlavor): string {
  return flavorFromFolderName(folderForFlavor(flavor))?.label ?? flavor
}

function folderForFlavor(flavor: WowFlavor): string {
  switch (flavor) {
    case 'forever':
      return '_forever_'
    case 'retail':
      return '_retail_'
    case 'classic':
      return '_classic_'
    case 'classic_era':
      return '_classic_era_'
    case 'ptr':
      return '_ptr_'
    case 'beta':
      return '_beta_'
    case 'classic_ptr':
      return '_classic_ptr_'
    case 'xptr':
      return '_xptr_'
  }
}
