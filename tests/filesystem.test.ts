import { afterEach, describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import {
  createFullBackup,
  extractAddonFiles,
  readBackupZip,
} from '../src/lib/backup'
import { discoverInstallsAt, findInstallsUnder } from '../src/lib/wow/detect'
import { scanAddonFolder } from '../src/lib/wow/scan'
import { extractAddonFolders } from '../src/lib/wow/zip'

const temps: string[] = []

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forever-addons-'))
  temps.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of temps.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

describe('game discovery', () => {
  test('reads a forever flavor folder and a retail sibling', () => {
    const root = tempDir()
    const forever = path.join(root, 'World of Warcraft', '_forever_')
    const retail = path.join(root, 'World of Warcraft', '_retail_')
    fs.mkdirSync(path.join(forever, 'Interface', 'AddOns'), { recursive: true })
    fs.mkdirSync(retail, { recursive: true })
    fs.writeFileSync(
      path.join(forever, '.build.info'),
      'Version!STRING:0|1.60.1.100\nProduct!STRING:0|wow_forever\n',
    )
    const installs = discoverInstallsAt(path.join(root, 'World of Warcraft'))
    const flavors = installs.map(install => install.flavor).sort()
    expect(flavors).toEqual(['forever', 'retail'])
    const foreverInstall = installs.find(
      install => install.flavor === 'forever',
    )
    expect(foreverInstall?.gameVersion).toBe('1.60.1')
    expect(foreverInstall?.interfaceVersion).toBe(16001)
    expect(foreverInstall?.gameVersionTypeId).toBe(88568)
    expect(foreverInstall?.addonsPath).toBe(
      path.join(forever, 'Interface', 'AddOns'),
    )
  })

  test('reads the Battle.net build table beside the flavor folder', () => {
    const root = tempDir()
    const wow = path.join(root, 'World of Warcraft')
    const forever = path.join(wow, '_forever_')
    fs.mkdirSync(path.join(forever, 'Interface', 'AddOns'), { recursive: true })
    fs.writeFileSync(
      path.join(forever, '.flavor.info'),
      'Product Flavor!STRING:0\nwowf\n',
    )
    fs.writeFileSync(
      path.join(wow, '.build.info'),
      'Branch!STRING:0|Active!DEC:1|Version!STRING:0|Product!STRING:0\neu|1|1.60.1.71139|wowf\n',
    )
    const install = discoverInstallsAt(wow).find(
      item => item.flavor === 'forever',
    )
    expect(install?.gameVersion).toBe('1.60.1')
    expect(install?.product).toBe('wowf')
    expect(install?.interfaceVersion).toBe(16001)
    expect(install?.gameVersionTypeId).toBe(88568)
  })

  test('accepts a flavor folder directly and finds it under a parent', () => {
    const root = tempDir()
    const flavor = path.join(root, 'Games', 'WoW', '_forever_')
    fs.mkdirSync(flavor, { recursive: true })
    const direct = discoverInstallsAt(flavor)
    expect(direct).toHaveLength(1)
    expect(direct[0].flavor).toBe('forever')
    const walked = findInstallsUnder(root, 4)
    expect(walked.some(install => install.flavor === 'forever')).toBe(true)
  })
})

describe('scan and zip', () => {
  test('reads a toc and hashes its lua include', async () => {
    const root = tempDir()
    const folder = path.join(root, 'MyAddon')
    fs.mkdirSync(folder, { recursive: true })
    fs.writeFileSync(
      path.join(folder, 'MyAddon.toc'),
      '## Interface: 16001\n## Title: My Addon\n## Version: 9\n## X-Curse-Project-ID: 7\nMyAddon.lua\n',
    )
    fs.writeFileSync(path.join(folder, 'MyAddon.lua'), 'print("hi")\n')
    const scanned = await scanAddonFolder(folder, 'forever')
    expect(scanned?.toc?.title).toBe('My Addon')
    expect(scanned?.toc?.curseProjectId).toBe(7)
    expect(scanned?.fingerprint).toBeGreaterThan(0)
  })

  test('extracts addon folders from a zip', () => {
    const zip = zipSync({
      'Questie/Questie.toc': strToU8('## Title: Questie\n'),
      'Questie/Questie.lua': strToU8('print(1)\n'),
      'Questie/Libs/LibStub/LibStub.toc': strToU8('## Title: LibStub\n'),
      'Questie/Libs/LibStub/LibStub.lua': strToU8('print(2)\n'),
    })
    const folders = extractAddonFolders(zip)
    expect(folders.map(folder => folder.name).sort()).toEqual([
      'LibStub',
      'Questie',
    ])
    expect(
      folders
        .find(folder => folder.name === 'Questie')
        ?.files.some(file => file.relativePath === 'Questie.lua'),
    ).toBe(true)
  })
})

describe('backup zip', () => {
  test('round-trips the database and addon files', async () => {
    const root = tempDir()
    const addonsPath = path.join(root, '_forever_', 'Interface', 'AddOns')
    const addon = path.join(addonsPath, 'MyAddon')
    fs.mkdirSync(addon, { recursive: true })
    fs.writeFileSync(path.join(addon, 'MyAddon.toc'), '## Title: My Addon\n')
    const zip = await createFullBackup({
      databaseBytes: strToU8('sqlite-bytes'),
      installs: [
        {
          flavor: 'forever',
          label: 'Forever',
          addonsPath,
          folders: ['MyAddon'],
        },
      ],
    })
    const backup = readBackupZip(zip)
    expect(backup.manifest.installs[0].flavor).toBe('forever')
    expect(backup.files['addons/forever/MyAddon/MyAddon.toc']).toBeTruthy()
    const destRoot = tempDir()
    const dest = path.join(destRoot, 'AddOns')
    const written = await extractAddonFiles(backup.files, { forever: dest })
    expect(written).toBe(1)
    expect(
      fs.readFileSync(path.join(dest, 'MyAddon', 'MyAddon.toc'), 'utf8'),
    ).toContain('My Addon')
  })
})
