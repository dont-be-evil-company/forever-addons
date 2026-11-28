import { describe, expect, test } from 'bun:test'
import {
  curseForgeDownloadPage,
  parseCurseForgeInstallLink,
} from '../src/lib/curseforge/links'
import { explainError } from '../src/renderer/src/lib/format'
import { renderMarkdown } from '../src/renderer/src/lib/markdown'
import { plain } from '../src/renderer/src/lib/plain'
import {
  closeWorkspaceTab,
  openAddonBesideView,
  type AddonPage,
  type ViewTab,
} from '../src/renderer/src/stores'
import {
  fingerprintBuffer,
  fingerprintConcat,
} from '../src/lib/curseforge/fingerprint'
import { describeInstall } from '../src/lib/curseforge/client'
import {
  buildCategorySearches,
  buildSearchParams,
  compareCatalogAddons,
} from '../src/lib/curseforge/query'
import {
  interfaceFromGameVersion,
  parseBuildInfo,
  parseFlavorInfo,
  selectBuild,
} from '../src/lib/wow/buildinfo'
import { gameVersionTypeIdFor, matchVersionType } from '../src/lib/wow/flavors'
import { findInstallLink } from '../src/lib/wow/link'
import { groupParentAddons, type ParentMember } from '../src/lib/wow/parents'
import { parseToc, pickTocFile } from '../src/lib/wow/toc'

describe('ipc payloads', () => {
  test('copies proxies into data Electron can clone', () => {
    const selectedCategories = new Proxy([3, 9], {})
    expect(() => structuredClone({ categoryIds: selectedCategories })).toThrow(
      /clon/,
    )
    const payload = plain({
      searchFilter: 'forever',
      categoryIds: selectedCategories,
      gameVersion: undefined,
    })
    expect(payload).toEqual({ searchFilter: 'forever', categoryIds: [3, 9] })
    expect(structuredClone(payload)).toEqual(payload)
  })
})

describe('curseforge install links', () => {
  test('reads the website install button', () => {
    expect(
      parseCurseForgeInstallLink(
        'curseforge://install?addonId=248787&fileId=4573208',
      ),
    ).toEqual({ modId: 248787, fileId: 4573208 })
    expect(
      parseCurseForgeInstallLink(
        'curseforge://linkout?remoteUrl=' +
          encodeURIComponent(
            'https://www.curseforge.com/wow/addons/deadly-boss-mods/files/12345',
          ),
      ),
    ).toEqual({ slug: 'deadly-boss-mods', fileId: 12345 })
  })

  test('points a blocked download at the CurseForge file page', () => {
    expect(curseForgeDownloadPage('auctionator', 456)).toBe(
      'https://www.curseforge.com/wow/addons/auctionator/files/456',
    )
    expect(
      explainError(
        new Error(
          "Error invoking remote method 'installCurseMod': Auctionator does not allow API downloads.",
        ),
        'Install failed',
      ),
    ).toBe('Auctionator does not allow API downloads.')
  })

  test('reads a wow addon page and ignores other games', () => {
    expect(
      parseCurseForgeInstallLink(
        'https://www.curseforge.com/wow/addons/questie',
      ),
    ).toEqual({
      slug: 'questie',
    })
    expect(
      parseCurseForgeInstallLink(
        'https://www.curseforge.com/minecraft/mc-mods/jei',
      ),
    ).toBeNull()
  })
})

describe('markdown', () => {
  test('renders curseforge description markdown', () => {
    const html = renderMarkdown(`![Menu](https://media.forgecdn.net/menu.jpg)

## Controller Forever

Play on a **controller**.

[**Watch**](https://youtu.be/abc)
`)
    expect(html).toContain(
      '<img src="https://media.forgecdn.net/menu.jpg" alt="Menu"',
    )
    expect(html).toContain('<h2>Controller Forever</h2>')
    expect(html).toContain('<strong>controller</strong>')
    expect(html).toContain('href="https://youtu.be/abc"')
    expect(html).toContain('<strong>Watch</strong>')
  })

  test('drops javascript links and raw html', () => {
    const html = renderMarkdown(
      '[click](javascript:alert(1))\n\n<script>alert(1)</script>',
    )
    expect(html).not.toContain('javascript:')
    expect(html).not.toContain('<script')
    expect(html).toContain('click')
  })
})

describe('addon tabs', () => {
  const search: ViewTab = {
    kind: 'view',
    panel: 'browse',
    title: 'Search: forever',
  }
  const library: ViewTab = { kind: 'view', panel: 'addons', title: 'My Addons' }
  const questie: AddonPage = {
    kind: 'addon',
    installId: 1,
    modId: 10,
    title: 'Questie',
  }
  const bagpad: AddonPage = {
    kind: 'addon',
    installId: 1,
    modId: 11,
    title: 'BagPad',
  }

  test('keeps the current view open beside the addon', () => {
    const opened = openAddonBesideView([], search, bagpad)
    expect(opened.tabs.map(tab => tab.title)).toEqual([
      'Search: forever',
      'BagPad',
    ])
    expect(opened.activeKey).toBe('addon:1:11')

    const again = openAddonBesideView(
      opened.tabs,
      { ...search, title: 'Search: bag' },
      {
        ...bagpad,
        title: 'BagPad Forever',
      },
    )
    expect(again.tabs).toHaveLength(2)
    expect(again.tabs.map(tab => tab.title)).toEqual([
      'Search: bag',
      'BagPad Forever',
    ])
    expect(again.activeKey).toBe('addon:1:11')

    const second = openAddonBesideView(again.tabs, search, questie)
    expect(second.tabs.map(tab => tab.title)).toEqual([
      'Search: forever',
      'Questie',
      'BagPad Forever',
    ])
    expect(second.activeKey).toBe('addon:1:10')
  })

  test('opens a library addon beside My Addons without closing search', () => {
    const withSearch = openAddonBesideView([], search, bagpad)
    const withLibrary = openAddonBesideView(withSearch.tabs, library, questie)
    expect(withLibrary.tabs.map(tab => tab.title)).toEqual([
      'Search: forever',
      'BagPad',
      'My Addons',
      'Questie',
    ])
    expect(withLibrary.activeKey).toBe('addon:1:10')
  })

  test('closing the addon returns to the view beside it', () => {
    const opened = openAddonBesideView([], search, bagpad)
    const closed = closeWorkspaceTab(
      opened.tabs,
      opened.activeKey,
      'addon:1:11',
    )
    expect(closed.tabs.map(tab => tab.title)).toEqual(['Search: forever'])
    expect(closed.activeKey).toBe('view:browse')
  })
})

describe('toc', () => {
  test('parses curse metadata and strips color codes', () => {
    const parsed = parseToc(
      'Questie.toc',
      `
## Interface: 16001, 110005
## Title: |cffffffffQuestie|r
## Version: 1.2.3
## Author: Questie
## X-Curse-Project-ID: 42
## Dependencies: LibStub, CallbackHandler-1.0
`,
    )
    expect(parsed.title).toBe('Questie')
    expect(parsed.version).toBe('1.2.3')
    expect(parsed.interfaceVersion).toBe(16001)
    expect(parsed.curseProjectId).toBe(42)
    expect(parsed.dependencies).toEqual(['LibStub', 'CallbackHandler-1.0'])
    expect(parsed.partOf).toBeNull()
    expect(parsed.optionalDependencies).toEqual([])
  })

  test('splits space-separated dependencies and reads the parent package', () => {
    const parsed = parseToc(
      'Auc-Stat-Sales.toc',
      `
## Title: Auc:Stat:Sales Prices
## Dependencies: Auc-Advanced BeanCounter
## OptionalDeps: Stubby, !nLog
## X-Part-Of: Auctioneer
## X-Category: Auction House
`,
    )
    expect(parsed.dependencies).toEqual(['Auc-Advanced', 'BeanCounter'])
    expect(parsed.optionalDependencies).toEqual(['Stubby', '!nLog'])
    expect(parsed.partOf).toBe('Auctioneer')
    expect(parsed.category).toBe('Auction House')
  })

  test('prefers a forever toc for the forever client', () => {
    expect(
      pickTocFile(
        ['Questie.toc', 'Questie_Forever.toc', 'Questie_Vanilla.toc'],
        'forever',
      ),
    ).toBe('Questie_Forever.toc')
  })
})

describe('parent addons', () => {
  const member = (
    overrides: Partial<ParentMember> &
      Pick<ParentMember, 'folderName' | 'title'>,
  ): ParentMember => ({
    partOf: null,
    category: null,
    dependencies: [],
    optionalDependencies: [],
    curseProjectId: null,
    curseFileId: null,
    ...overrides,
  })

  test('keeps one parent for a multi-folder package and hides bundled libraries', () => {
    const grouped = groupParentAddons([
      member({
        folderName: 'Auc-Advanced',
        title: 'Auc:Auctioneer Core',
        partOf: 'Auctioneer',
        dependencies: ['Stubby', 'Informant'],
      }),
      member({
        folderName: 'Auc-Filter-Basic',
        title: 'Auc:Filter:Basic',
        partOf: 'Auctioneer',
        dependencies: ['Auc-Advanced'],
      }),
      member({
        folderName: 'BeanCounter',
        title: 'BeanCounter',
        partOf: 'Auctioneer',
        dependencies: ['Auc-Advanced'],
        optionalDependencies: ['Babylonian', 'LibDataBroker'],
      }),
      member({
        folderName: 'Informant',
        title: 'Informant Classic',
        dependencies: ['Stubby'],
        category: 'Item Data',
      }),
      member({
        folderName: 'BagPad',
        title: 'BagPad',
        category: 'Bags & Inventory',
      }),
      member({
        folderName: 'Stubby',
        title: 'Stubby (lib)',
        partOf: 'Libraries',
        category: 'Library',
      }),
      member({
        folderName: 'Babylonian',
        title: 'Babylonian (lib)',
        partOf: 'Libraries',
        category: 'Library',
      }),
      member({
        folderName: 'LibDataBroker',
        title: 'Lib: LibDataBroker-1.1',
        category: 'Library',
      }),
      member({
        folderName: 'ChatThrottleLib',
        title: 'Lib: ChatThrottleLib',
        category: 'Library',
      }),
    ])

    expect(grouped.map(group => group.title)).toEqual(['Auctioneer', 'BagPad'])
    const auctioneer = grouped[0]
    expect(auctioneer.primary.folderName).toBe('Auc-Advanced')
    expect(auctioneer.folders).toEqual([
      'Auc-Advanced',
      'Auc-Filter-Basic',
      'BeanCounter',
      'Informant',
    ])
  })

  test('groups curse folders and name-prefixed modules under the parent', () => {
    const grouped = groupParentAddons([
      member({
        folderName: 'Details',
        title: 'Details',
        curseProjectId: 10,
        curseFileId: 99,
      }),
      member({
        folderName: 'Details_DataStorage',
        title: 'Details Data',
        curseProjectId: 10,
        dependencies: ['Details'],
      }),
      member({
        folderName: 'Details_TinyThreat',
        title: 'Tiny Threat',
        dependencies: ['Details'],
      }),
    ])
    expect(grouped).toHaveLength(1)
    expect(grouped[0].primary.folderName).toBe('Details')
    expect(grouped[0].title).toBe('Details')
    expect(grouped[0].folders).toEqual([
      'Details',
      'Details_DataStorage',
      'Details_TinyThreat',
    ])
  })
})

describe('install link', () => {
  test('keeps the CurseForge id when a rescan changes the primary folder', () => {
    const link = findInstallLink(
      {
        folderName: 'Auc-Advanced',
        folders: ['Auc-Advanced', 'BeanCounter', 'Informant'],
        curseProjectId: null,
        curseFileId: null,
      },
      [
        {
          id: 7,
          folderName: 'Auctioneer',
          folders: ['Auctioneer', 'Auc-Advanced', 'BeanCounter'],
          curseProjectId: 1722215,
          curseFileId: 9832265,
        },
        {
          id: 8,
          folderName: 'Informant',
          folders: ['Informant'],
          curseProjectId: null,
          curseFileId: null,
        },
      ],
    )
    expect(link.kept?.id).toBe(7)
    expect(link.curseProjectId).toBe(1722215)
    expect(link.curseFileId).toBe(9832265)
    expect(link.dropIds).toEqual([8])
  })
})

describe('build info and flavors', () => {
  test('reads version and product', () => {
    const info = parseBuildInfo(`
Version!STRING:0|1.60.1.59999
Product!STRING:0|wow_forever
Branch!STRING:0|forever
`)
    expect(info.version).toBe('1.60.1.59999')
    expect(info.product).toBe('wow_forever')
  })

  test('reads the Battle.net build table and the flavor product', () => {
    const table = `
Branch!STRING:0|Active!DEC:1|Version!STRING:0|Product!STRING:0
us|1|11.0.5.12345|wow
eu|1|1.60.1.71139|wowf
`
    expect(selectBuild(table, 'wowf').version).toBe('1.60.1.71139')
    expect(selectBuild(table, 'wowf').product).toBe('wowf')
    expect(parseFlavorInfo('Product Flavor!STRING:0\nwowf\n')).toBe('wowf')
    expect(interfaceFromGameVersion('1.60.1')).toBe(16001)
    expect(interfaceFromGameVersion('11.0.5')).toBe(110005)
  })

  test('maps forever and classic interface versions', () => {
    expect(
      gameVersionTypeIdFor({
        flavor: 'forever',
        product: null,
        interfaceVersion: 16001,
      }),
    ).toBe(88568)
    expect(
      gameVersionTypeIdFor({
        flavor: 'classic',
        product: 'wow_classic',
        interfaceVersion: 50500,
      }),
    ).toBe(79434)
    expect(
      matchVersionType(
        [
          { id: 517, slug: 'wow_retail', name: 'Retail' },
          { id: 88568, slug: 'wow_forever', name: 'Forever' },
        ],
        { flavor: 'forever', product: 'wow_forever', gameVersion: '1.60.1' },
      ),
    ).toBe(88568)
  })
})

describe('curseforge search', () => {
  test('builds one query per category and defaults to downloads', () => {
    const queries = buildCategorySearches({
      gameVersionTypeId: 88568,
      gameVersion: '1.60.1',
      categoryIds: [1011, 1019],
      searchFilter: 'map',
      index: 20,
    })
    expect(queries).toHaveLength(2)
    expect(queries[0].get('gameId')).toBe('1')
    expect(queries[0].get('gameVersionTypeId')).toBe('88568')
    expect(queries[0].get('gameVersion')).toBe('1.60.1')
    expect(queries[0].get('categoryId')).toBe('1011')
    expect(queries[1].get('categoryId')).toBe('1019')
    expect(queries[0].get('sortField')).toBe('6')
    expect(queries[0].get('sortOrder')).toBe('desc')
    expect(queries[0].get('index')).toBe('20')
    expect(queries[0].get('searchFilter')).toBe('map')
  })

  test('sorts name ascending by default', () => {
    const params = buildSearchParams({ gameVersionTypeId: 517, sort: 'name' })
    expect(params.get('sortField')).toBe('4')
    expect(params.get('sortOrder')).toBe('asc')
  })

  test('marks an installed addon current or outdated', () => {
    expect(describeInstall(11, undefined)).toBeNull()
    expect(describeInstall(10, { id: 3, curseFileId: 10 })).toEqual({
      addonId: 3,
      installedFileId: 10,
      latestFileId: 10,
      updateAvailable: false,
    })
    expect(
      describeInstall(11, { id: 3, curseFileId: 10 })?.updateAvailable,
    ).toBe(true)
    expect(
      describeInstall(null, { id: 3, curseFileId: 10 })?.updateAvailable,
    ).toBe(false)
  })

  test('orders catalog rows by downloads', () => {
    const rows = [
      {
        name: 'B',
        downloadCount: 10,
        dateModified: '',
        dateReleased: '',
        authors: ['A'],
      },
      {
        name: 'A',
        downloadCount: 50,
        dateModified: '',
        dateReleased: '',
        authors: ['B'],
      },
    ]
    const sorted = [...rows].sort((a, b) =>
      compareCatalogAddons(a, b, 'downloads', 'desc'),
    )
    expect(sorted.map(row => row.name)).toEqual(['A', 'B'])
  })
})

describe('fingerprint', () => {
  test('ignores whitespace and stays positive', () => {
    const spaced = fingerprintBuffer(Buffer.from('a b\tc\nd'))
    const compact = fingerprintBuffer(Buffer.from('abcd'))
    expect(spaced).toBe(compact)
    expect(spaced).toBeGreaterThan(0)
    expect(spaced).toBeLessThanOrEqual(0x7fffffff)
  })

  test('folder fingerprint sorts file hashes numerically before joining', () => {
    const low = fingerprintBuffer(Buffer.from('low'))
    const high = fingerprintBuffer(Buffer.from('high-value-file'))
    const forward = fingerprintConcat([high, low])
    const backward = fingerprintConcat([low, high])
    expect(forward).toBe(backward)
  })
})
