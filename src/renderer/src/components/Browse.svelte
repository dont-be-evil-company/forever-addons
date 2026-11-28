<script lang="ts">
  import { describeInstall } from '../../../lib/curseforge/client'
  import { explainError, formatDate, formatDownloads } from '../lib/format'
  import { plain } from '../lib/plain'
  import type { AddonTab } from '../stores'
  import {
    SORT_LABELS,
    type CatalogAddon,
    type CategoryRecord,
    type GameInstallRecord,
    type GameVersionOption,
    type SearchRequest,
    type SortKey,
    type SortOrder,
  } from '../../../shared/types'

  let {
    install,
    hasApiKey,
    libraryRevision,
    onNotice,
    onOpenSettings,
    onOpenAddon,
    onContextTitle,
    onLibraryChanged,
  }: {
    install: GameInstallRecord | null
    hasApiKey: boolean
    libraryRevision: number
    onNotice: (message: string) => void
    onOpenSettings: () => void
    onOpenAddon: (tab: AddonTab) => void
    onContextTitle: (title: string) => void
    onLibraryChanged: () => void
  } = $props()

  let query = $state('')
  let searchedQuery = $state('')
  let categories = $state<CategoryRecord[]>([])
  let selectedCategories = $state<number[]>([])
  let versions = $state<GameVersionOption[]>([])
  let gameVersion = $state('')
  let sort = $state<SortKey>('downloads')
  let sortOrder = $state<SortOrder>('desc')
  let page = $state(0)
  let pageSize = 20
  let total = $state(0)
  let results = $state<CatalogAddon[]>([])
  let loading = $state(false)
  let error = $state('')
  let busyId = $state<number | null>(null)
  let confirmAddon = $state<CatalogAddon | null>(null)
  let searchToken = 0
  let requestSnapshot: SearchRequest | null = null
  let appliedRevision: number | null = null

  async function loadFilters(installId: number) {
    if (!hasApiKey) return
    try {
      categories = await window.electron.listCategories()
      versions = await window.electron.listGameVersions(installId)
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not load filters'
    }
  }

  $effect(() => {
    const current = install
    const keyReady = hasApiKey
    if (!current || !keyReady) return
    gameVersion = ''
    page = 0
    void loadFilters(current.id)
  })

  function searchTitle() {
    return searchedQuery ? `Search: ${searchedQuery}` : 'Browse'
  }

  async function search(nextPage = 0) {
    if (!install) return
    if (nextPage === 0) {
      searchedQuery = query.trim()
      onContextTitle(searchTitle())
    }
    const request: SearchRequest = {
      installId: install.id,
      searchFilter: query,
      categoryIds: selectedCategories,
      gameVersion: gameVersion || undefined,
      sort,
      sortOrder,
      index: nextPage * pageSize,
      pageSize,
    }
    requestSnapshot = request
    page = nextPage
    await runSearch(request)
  }

  async function reloadSearch() {
    if (!install || !requestSnapshot) return
    await runSearch({ ...requestSnapshot, installId: install.id })
  }

  async function runSearch(request: SearchRequest) {
    const token = ++searchToken
    loading = true
    error = ''
    try {
      const response = await window.electron.searchCatalog(plain(request))
      if (token !== searchToken) return
      results = response.addons
      total = response.totalCount
    } catch (err) {
      if (token !== searchToken) return
      error = err instanceof Error ? err.message : 'Search failed'
    } finally {
      if (token === searchToken) loading = false
    }
  }

  $effect(() => {
    const revision = libraryRevision
    if (appliedRevision === null || revision === appliedRevision) {
      appliedRevision = revision
      return
    }
    appliedRevision = revision
    if (!requestSnapshot || !install) return
    void reloadSearch()
  })

  function toggleCategory(id: number) {
    selectedCategories = selectedCategories.includes(id)
      ? selectedCategories.filter(item => item !== id)
      : [...selectedCategories, id]
  }

  function changeSort(next: SortKey) {
    sort = next
    sortOrder = next === 'name' || next === 'author' ? 'asc' : 'desc'
  }

  function rememberInstall(
    addon: CatalogAddon,
    saved: { id: number; curseFileId: number | null },
  ) {
    results = results.map(item =>
      item.id === addon.id
        ? {
            ...item,
            installed: describeInstall(item.latestFileId, saved),
          }
        : item,
    )
  }

  async function installAddon(addon: CatalogAddon) {
    if (!install) return
    busyId = addon.id
    error = ''
    try {
      const saved = await window.electron.installCurseMod(
        plain({ installId: install.id, modId: addon.id }),
      )
      rememberInstall(addon, saved)
      onNotice(`Installed ${addon.name}`)
      onLibraryChanged()
    } catch (err) {
      error = explainError(err, 'Install failed')
    } finally {
      busyId = null
    }
  }

  async function updateAddon(addon: CatalogAddon) {
    if (!addon.installed) return
    busyId = addon.id
    error = ''
    try {
      const saved = await window.electron.updateAddon(addon.installed.addonId)
      rememberInstall(addon, saved)
      onNotice(`Updated ${addon.name}`)
      onLibraryChanged()
    } catch (err) {
      error = explainError(err, 'Update failed')
    } finally {
      busyId = null
    }
  }

  async function removeAddon(addon: CatalogAddon) {
    if (!addon.installed) return
    busyId = addon.id
    error = ''
    try {
      await window.electron.uninstallAddon(addon.installed.addonId)
      results = results.map(item =>
        item.id === addon.id ? { ...item, installed: null } : item,
      )
      confirmAddon = null
      onNotice(`Removed ${addon.name}`)
      onLibraryChanged()
    } catch (err) {
      error = explainError(err, 'Uninstall failed')
    } finally {
      busyId = null
    }
  }
</script>

{#if !install}
  <p>Add a game client in Settings before browsing.</p>
{:else if !hasApiKey}
  <div class="mx-auto max-w-lg space-y-3 py-16 text-center">
    <h1 class="text-2xl font-semibold">CurseForge API key required</h1>
    <p class="opacity-80">
      Create a key in the CurseForge for Studios console, then paste it in
      Settings. It stays on this machine and is not included in backups.
    </p>
    <button class="btn btn-primary" onclick={onOpenSettings}
      >Open Settings</button
    >
  </div>
{:else}
  <div class="mb-4 flex flex-wrap items-end gap-2">
    <label class="form-control w-full max-w-sm">
      <span class="label-text mb-1 text-xs opacity-70">Search</span>
      <input
        class="input input-bordered input-sm w-full"
        placeholder="Addon name"
        bind:value={query}
        onkeydown={event => {
          if (event.key === 'Enter') void search(0)
        }}
      />
    </label>
    <label class="form-control">
      <span class="label-text mb-1 text-xs opacity-70">Game version</span>
      <select class="select select-bordered select-sm" bind:value={gameVersion}>
        <option value=""
          >This client ({install.gameVersion || 'detected'})</option
        >
        <option value="any">Any version</option>
        {#each versions as version (version.id)}
          <option value={version.name}>{version.name}</option>
        {/each}
      </select>
    </label>
    <label class="form-control">
      <span class="label-text mb-1 text-xs opacity-70">Sort</span>
      <select
        class="select select-bordered select-sm"
        value={sort}
        onchange={event =>
          changeSort(
            (event.currentTarget as HTMLSelectElement).value as SortKey,
          )}
      >
        {#each SORT_LABELS as option (option.key)}
          <option value={option.key}>{option.label}</option>
        {/each}
      </select>
    </label>
    <button
      class="btn btn-sm"
      onclick={() => (sortOrder = sortOrder === 'asc' ? 'desc' : 'asc')}
    >
      {sortOrder === 'asc' ? 'Ascending' : 'Descending'}
    </button>
    <details class="dropdown">
      <summary class="btn btn-sm">
        Categories{selectedCategories.length
          ? ` (${selectedCategories.length})`
          : ''}
      </summary>
      <div
        class="dropdown-content z-20 mt-1 max-h-80 w-72 overflow-auto rounded-box border border-base-300 bg-base-200 p-3 shadow"
      >
        {#each categories as category (category.id)}
          <label class="flex cursor-pointer items-center gap-2 py-1 text-sm">
            <input
              type="checkbox"
              class="checkbox checkbox-xs"
              checked={selectedCategories.includes(category.id)}
              onchange={() => toggleCategory(category.id)}
            />
            {category.name}
          </label>
        {/each}
      </div>
    </details>
    <button
      class="btn btn-sm btn-primary"
      disabled={loading}
      onclick={() => search(0)}
    >
      {#if loading}<span class="loading loading-spinner loading-xs"></span>{/if}
      Search
    </button>
  </div>

  {#if selectedCategories.length > 1}
    <p class="mb-3 text-xs opacity-60">
      Several categories are combined with OR. Each page merges that page from
      every category.
    </p>
  {/if}
  {#if error}
    <pre
      class="mb-4 whitespace-pre-wrap rounded-box bg-error/10 p-3 text-sm text-error">{error}</pre>
  {/if}

  <div class="grid gap-3">
    {#each results as addon (addon.id)}
      <article class="card card-side border border-base-300 bg-base-200">
        {#if addon.logoUrl}
          <img src={addon.logoUrl} alt="" class="h-24 w-24 object-cover" />
        {/if}
        <div class="card-body gap-2 p-4">
          <div class="flex flex-wrap items-start gap-2">
            <button
              class="text-left text-lg font-semibold hover:underline"
              onclick={() => {
                if (!install) return
                onContextTitle(searchTitle())
                onOpenAddon({
                  installId: install.id,
                  modId: addon.id,
                  title: addon.name,
                })
              }}
            >
              {addon.name}
            </button>
            <span class="ml-auto text-sm opacity-70"
              >{formatDownloads(addon.downloadCount)} downloads</span
            >
          </div>
          <p class="text-sm opacity-80">{addon.summary}</p>
          <div class="flex flex-wrap items-center gap-2 text-xs opacity-70">
            <span>{addon.authors.join(', ') || 'Unknown author'}</span>
            <span>·</span>
            <span>Updated {formatDate(addon.dateModified)}</span>
            {#each addon.categories.slice(0, 3) as category (category.id)}
              <span class="badge badge-ghost badge-sm">{category.name}</span>
            {/each}
          </div>
          <div class="flex flex-wrap gap-2">
            {#if addon.installed?.updateAvailable}
              <button
                class="btn btn-sm btn-primary"
                disabled={busyId != null}
                onclick={() => updateAddon(addon)}
              >
                {#if busyId === addon.id}
                  <span class="loading loading-spinner loading-xs"></span>
                {/if}
                Update
              </button>
              <button
                class="btn btn-sm btn-ghost"
                disabled={busyId != null}
                onclick={() => (confirmAddon = addon)}
              >
                Remove
              </button>
            {:else if addon.installed}
              <button
                class="btn btn-sm btn-ghost"
                disabled={busyId != null}
                onclick={() => (confirmAddon = addon)}
              >
                {#if busyId === addon.id}
                  <span class="loading loading-spinner loading-xs"></span>
                {/if}
                Remove
              </button>
            {:else}
              <button
                class="btn btn-sm btn-primary"
                disabled={busyId != null}
                onclick={() => installAddon(addon)}
              >
                {#if busyId === addon.id}
                  <span class="loading loading-spinner loading-xs"></span>
                {/if}
                Install
              </button>
            {/if}
          </div>
        </div>
      </article>
    {/each}
  </div>

  {#if results.length > 0}
    <div class="mt-4 flex items-center gap-2">
      <button
        class="btn btn-sm"
        disabled={page === 0 || loading}
        onclick={() => search(page - 1)}
      >
        Previous
      </button>
      <span class="text-sm opacity-70">
        Page {page + 1} · {total} results
      </span>
      <button
        class="btn btn-sm"
        disabled={loading || (page + 1) * pageSize >= total}
        onclick={() => search(page + 1)}
      >
        Next
      </button>
    </div>
  {/if}

  {#if confirmAddon}
    <div class="modal modal-open">
      <div class="modal-box">
        <h3 class="text-lg font-semibold">Remove {confirmAddon.name}?</h3>
        <p class="py-3 text-sm opacity-80">
          This deletes the addon from the AddOns folder.
        </p>
        <div class="modal-action">
          <button class="btn" onclick={() => (confirmAddon = null)}
            >Cancel</button
          >
          <button
            class="btn btn-error"
            disabled={busyId != null}
            onclick={() => confirmAddon && removeAddon(confirmAddon)}
          >
            Remove
          </button>
        </div>
      </div>
    </div>
  {/if}
{/if}
