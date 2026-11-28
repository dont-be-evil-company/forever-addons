import type { WowFlavor } from '../../shared/types'

export type FlavorInfo = {
  folder: string
  flavor: WowFlavor
  label: string
}

export const FLAVOR_FOLDERS: FlavorInfo[] = [
  { folder: '_forever_', flavor: 'forever', label: 'Forever' },
  { folder: '_retail_', flavor: 'retail', label: 'Retail' },
  { folder: '_classic_era_', flavor: 'classic_era', label: 'Classic Era' },
  { folder: '_classic_', flavor: 'classic', label: 'Classic' },
  { folder: '_classic_ptr_', flavor: 'classic_ptr', label: 'Classic PTR' },
  { folder: '_ptr_', flavor: 'ptr', label: 'PTR' },
  { folder: '_xptr_', flavor: 'xptr', label: 'XPTR' },
  { folder: '_beta_', flavor: 'beta', label: 'Beta' },
]

const FOLDER_BY_NAME = new Map(FLAVOR_FOLDERS.map(info => [info.folder, info]))

export function flavorFromFolderName(name: string): FlavorInfo | null {
  return FOLDER_BY_NAME.get(name) ?? null
}

export function isFlavorFolder(name: string): boolean {
  return FOLDER_BY_NAME.has(name)
}

/**
 * CurseForge gameVersionTypeId values. Classic progression is resolved from
 * the interface version because `_classic_` moves forward with each expansion.
 */
const PRODUCT_TYPE_IDS: Record<string, number> = {
  wow: 517,
  wow_retail: 517,
  wowt: 517,
  wow_beta: 517,
  wowxptr: 517,
  wow_classic_era: 67408,
  wow_classic_era_ptr: 67408,
  wow_forever: 88568,
  wowf: 88568,
  forever: 88568,
}

const CLASSIC_BY_MAJOR: Record<number, number> = {
  1: 67408,
  2: 73246,
  3: 73713,
  4: 77522,
  5: 79434,
}

export function gameVersionTypeIdFor(input: {
  flavor: WowFlavor
  product: string | null
  interfaceVersion: number | null
}): number {
  const product = input.product?.trim().toLowerCase() ?? ''
  if (product && PRODUCT_TYPE_IDS[product] != null) {
    return PRODUCT_TYPE_IDS[product]
  }
  switch (input.flavor) {
    case 'forever':
      return 88568
    case 'retail':
    case 'ptr':
    case 'beta':
    case 'xptr':
      return 517
    case 'classic_era':
      return 67408
    case 'classic':
    case 'classic_ptr': {
      if (input.interfaceVersion != null) {
        const major = Math.floor(input.interfaceVersion / 10000)
        if (CLASSIC_BY_MAJOR[major] != null) return CLASSIC_BY_MAJOR[major]
      }
      return 79434
    }
  }
}

export type RemoteVersionType = {
  id: number
  slug: string
  name: string
}

export function matchVersionType(
  types: RemoteVersionType[],
  input: {
    flavor: WowFlavor
    product: string | null
    gameVersion: string | null
  },
): number | null {
  if (types.length === 0) return null
  const product = (input.product ?? '').toLowerCase()
  const flavor = input.flavor
  const scored = types.map(type => {
    const slug = type.slug.toLowerCase()
    const name = type.name.toLowerCase()
    let score = 0
    if (
      product &&
      (slug === product || slug.endsWith(product) || name === product)
    ) {
      score += 5
    }
    if (
      flavor === 'forever' &&
      (slug.includes('forever') || name.includes('forever'))
    ) {
      score += 4
    }
    if (
      (flavor === 'retail' || flavor === 'ptr' || flavor === 'beta') &&
      (slug.includes('retail') || name === 'wow')
    ) {
      score += 3
    }
    if (
      flavor === 'classic_era' &&
      (slug.includes('era') || slug.includes('vanilla'))
    ) {
      score += 4
    }
    if (
      flavor === 'classic' &&
      slug.includes('classic') &&
      !slug.includes('era')
    ) {
      score += 2
    }
    return { id: type.id, score }
  })
  scored.sort((a, b) => b.score - a.score)
  return scored[0].score > 0 ? scored[0].id : null
}
