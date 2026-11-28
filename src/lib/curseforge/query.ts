import { SORT_FIELD, type SortKey, type SortOrder } from '../../shared/types'

export const WOW_GAME_ID = 1
export const DEFAULT_PAGE_SIZE = 20

export type SearchQueryInput = {
  gameVersionTypeId: number
  gameVersion?: string
  categoryId?: number
  classId?: number
  searchFilter?: string
  sort?: SortKey
  sortOrder?: SortOrder
  index?: number
  pageSize?: number
}

export function defaultSortOrder(sort: SortKey): SortOrder {
  return sort === 'name' || sort === 'author' ? 'asc' : 'desc'
}

export function buildSearchParams(input: SearchQueryInput): URLSearchParams {
  const sort = input.sort ?? 'downloads'
  const params = new URLSearchParams()
  params.set('gameId', String(WOW_GAME_ID))
  params.set('gameVersionTypeId', String(input.gameVersionTypeId))
  params.set('index', String(input.index ?? 0))
  params.set(
    'pageSize',
    String(clampPageSize(input.pageSize ?? DEFAULT_PAGE_SIZE)),
  )
  params.set('sortField', String(SORT_FIELD[sort]))
  params.set('sortOrder', input.sortOrder ?? defaultSortOrder(sort))
  const filter = input.searchFilter?.trim()
  if (filter) params.set('searchFilter', filter)
  if (input.gameVersion) params.set('gameVersion', input.gameVersion)
  if (input.categoryId != null)
    params.set('categoryId', String(input.categoryId))
  if (input.classId != null) params.set('classId', String(input.classId))
  return params
}

export function buildCategorySearches(
  input: Omit<SearchQueryInput, 'categoryId'> & { categoryIds?: number[] },
): URLSearchParams[] {
  const ids = (input.categoryIds ?? []).filter(id => Number.isFinite(id))
  if (ids.length === 0) return [buildSearchParams(input)]
  return ids.map(categoryId => buildSearchParams({ ...input, categoryId }))
}

function clampPageSize(size: number): number {
  if (!Number.isFinite(size) || size < 1) return DEFAULT_PAGE_SIZE
  return Math.min(50, Math.floor(size))
}

export type SortableAddon = {
  name: string
  downloadCount: number
  dateModified: string
  dateReleased: string
  authors: string[]
}

export function compareCatalogAddons(
  a: SortableAddon,
  b: SortableAddon,
  sort: SortKey,
  order: SortOrder,
): number {
  let diff = 0
  switch (sort) {
    case 'name':
      diff = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      break
    case 'author':
      diff = (a.authors[0] ?? '').localeCompare(b.authors[0] ?? '', undefined, {
        sensitivity: 'base',
      })
      break
    case 'downloads':
    case 'popularity':
    case 'rating':
      diff = a.downloadCount - b.downloadCount
      break
    case 'released':
      diff = Date.parse(a.dateReleased || '') - Date.parse(b.dateReleased || '')
      break
    case 'updated':
      diff = Date.parse(a.dateModified || '') - Date.parse(b.dateModified || '')
      break
  }
  if (Number.isNaN(diff)) diff = 0
  return order === 'asc' ? diff : -diff
}
