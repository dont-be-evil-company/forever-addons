<script lang="ts">
  import { onMount } from 'svelte'
  import { Archive, Library, Package, Search, Settings } from '@lucide/svelte'
  import MyAddons from './components/MyAddons.svelte'
  import Browse from './components/Browse.svelte'
  import BackupPanel from './components/BackupPanel.svelte'
  import SettingsPanel from './components/SettingsPanel.svelte'
  import AddonDetail from './components/AddonDetail.svelte'
  import AddonTabs from './components/AddonTabs.svelte'
  import {
    closeWorkspaceTab,
    openAddonBesideView,
    selectedPanel,
    tabKey,
    viewTabKey,
    type AddonTab,
    type Panel,
    type WorkspaceTab,
  } from './stores'
  import type { CurseForgeInstallLink } from '../../lib/curseforge/links'
  import { explainError } from './lib/format'
  import { plain } from './lib/plain'
  import type { GameInstallRecord } from '../../shared/types'

  let appReady = $state(false)
  let loadError = $state<string | null>(null)
  let installs = $state<GameInstallRecord[]>([])
  let hasApiKey = $state(false)
  let selectedInstallId = $state<number | null>(null)
  let progress = $state('')
  let notice = $state('')
  let tabs = $state<WorkspaceTab[]>([])
  let activeKey = $state<string | null>(null)
  let libraryRevision = $state(0)
  let main = $state<HTMLElement | null>(null)
  let browseAlive = $state(false)
  let browseTabTitle = $state('Browse')

  const showAddons = $derived(
    activeKey === viewTabKey('addons') ||
      (activeKey == null && $selectedPanel === 'addons'),
  )
  const showBrowse = $derived(
    activeKey === viewTabKey('browse') ||
      (activeKey == null && $selectedPanel === 'browse'),
  )

  const selectedInstall = $derived(
    installs.find(install => install.id === selectedInstallId) ?? null,
  )

  function rememberInstall(id: number | null) {
    selectedInstallId = id
    if (id != null) localStorage.setItem('forever-addons.install', String(id))
  }

  function applyInstalls(next: GameInstallRecord[]) {
    installs = next
    const saved = Number(localStorage.getItem('forever-addons.install'))
    if (next.some(install => install.id === saved)) rememberInstall(saved)
    else rememberInstall(next[0]?.id ?? null)
  }

  async function refresh() {
    const state = await window.electron.bootstrap()
    hasApiKey = state.hasApiKey
    applyInstalls(state.installs)
  }

  function showNotice(message: string) {
    notice = message
  }

  function selectPanel(panel: Panel) {
    selectedPanel.set(panel)
    if (panel === 'browse') browseAlive = true
    if (panel === 'addons' || panel === 'browse') {
      const key = viewTabKey(panel)
      activeKey = tabs.some(tab => tabKey(tab) === key) ? key : null
      return
    }
    activeKey = null
  }

  function rememberBrowseTitle(title: string) {
    browseTabTitle = title
    tabs = tabs.map(tab =>
      tab.kind === 'view' && tab.panel === 'browse' ? { ...tab, title } : tab,
    )
  }

  function openAddon(link: AddonTab) {
    const source = $selectedPanel === 'browse' ? 'browse' : 'addons'
    if (source === 'browse') browseAlive = true
    const next = openAddonBesideView(
      tabs,
      {
        kind: 'view',
        panel: source,
        title: source === 'browse' ? browseTabTitle : 'My Addons',
      },
      { kind: 'addon', ...link },
    )
    tabs = next.tabs
    activeKey = next.activeKey
  }

  function selectTab(tab: WorkspaceTab) {
    activeKey = tabKey(tab)
    if (tab.kind === 'view') {
      selectedPanel.set(tab.panel)
      if (tab.panel === 'browse') browseAlive = true
    }
  }

  function closeTab(tab: WorkspaceTab) {
    const next = closeWorkspaceTab(tabs, activeKey, tabKey(tab))
    tabs = next.tabs
    activeKey = next.activeKey
  }

  $effect(() => {
    if (!activeKey?.startsWith('addon:')) return
    main?.scrollTo({ top: 0 })
  })

  $effect(() => {
    const ids = new Set(installs.map(install => install.id))
    const next = tabs.filter(
      tab => tab.kind === 'view' || ids.has(tab.installId),
    )
    if (next.length === tabs.length) return
    tabs = next
    if (activeKey && !next.some(tab => tabKey(tab) === activeKey))
      activeKey = null
  })

  async function installFromLink(link: CurseForgeInstallLink) {
    if (!hasApiKey) {
      showNotice(
        'Add a CurseForge API key in Settings to install from CurseForge links.',
      )
      selectPanel('settings')
      return
    }
    const install = selectedInstall
    if (!install) {
      showNotice(
        'Choose a World of Warcraft folder before installing from CurseForge.',
      )
      selectPanel('settings')
      return
    }
    try {
      let modId = link.modId
      let title = link.slug ?? 'CurseForge addon'
      if (modId == null && link.slug) {
        const found = await window.electron.lookupWowAddon(link.slug)
        if (!found) {
          showNotice(`No WoW addon named ${link.slug} on CurseForge.`)
          return
        }
        modId = found.id
        title = found.name
      }
      if (modId == null) return
      openAddon({ installId: install.id, modId, title })
      const installed = await window.electron.installCurseMod(
        plain({ installId: install.id, modId, fileId: link.fileId }),
      )
      openAddon({ installId: install.id, modId, title: installed.title })
      showNotice(`Installed ${installed.title}`)
      libraryRevision += 1
    } catch (err) {
      showNotice(explainError(err, 'Install failed'))
    }
  }

  onMount(() => {
    const stopReady = window.electron.onAppReady(() => {
      appReady = true
      refresh()
        .then(async () => {
          const queued = await window.electron.takePendingCurseForgeLinks()
          for (const link of queued) void installFromLink(link)
        })
        .catch(error => {
          loadError = error instanceof Error ? error.message : 'Failed to load'
        })
    })
    const stopProgress = window.electron.onProgress(message => {
      progress = message
    })
    const stopLinks = window.electron.onCurseForgeInstall(link => {
      void installFromLink(link)
    })
    return () => {
      stopReady()
      stopProgress()
      stopLinks()
    }
  })
</script>

<div class="flex h-screen bg-base-100 text-base-content">
  {#if !appReady}
    <div class="flex flex-1 items-center justify-center">
      <div class="space-y-3 text-center">
        <span class="loading loading-spinner loading-lg"></span>
        <p>Looking for World of Warcraft and opening your library…</p>
      </div>
    </div>
  {:else if loadError}
    <div class="flex flex-1 items-center justify-center p-8">
      <div class="max-w-md space-y-2 text-center">
        <p class="text-lg font-semibold text-error">Something went wrong</p>
        <p>{loadError}</p>
      </div>
    </div>
  {:else}
    <aside
      class="flex w-60 shrink-0 flex-col border-r border-base-300 bg-base-200"
    >
      <div class="px-5 py-5">
        <p class="text-lg font-semibold tracking-tight">Forever Addons</p>
        <p class="text-xs opacity-70">WoW addon manager</p>
      </div>
      <nav class="flex flex-col gap-1 px-3">
        <button
          class="btn btn-ghost justify-start {$selectedPanel === 'addons'
            ? 'btn-active'
            : ''}"
          onclick={() => selectPanel('addons')}
        >
          <Library size="16" /> My Addons
        </button>
        <button
          class="btn btn-ghost justify-start {$selectedPanel === 'browse'
            ? 'btn-active'
            : ''}"
          onclick={() => selectPanel('browse')}
        >
          <Search size="16" /> Browse
        </button>
        <button
          class="btn btn-ghost justify-start {$selectedPanel === 'backup'
            ? 'btn-active'
            : ''}"
          onclick={() => selectPanel('backup')}
        >
          <Archive size="16" /> Backup
        </button>
        <button
          class="btn btn-ghost justify-start {$selectedPanel === 'settings'
            ? 'btn-active'
            : ''}"
          onclick={() => selectPanel('settings')}
        >
          <Settings size="16" /> Settings
        </button>
      </nav>
      <div class="mt-auto px-5 py-4 text-xs opacity-60">
        <Package size="14" class="mb-1" />
        CurseForge
      </div>
    </aside>
    <div class="flex min-w-0 flex-1 flex-col">
      <header
        class="flex items-center gap-3 border-b border-base-300 px-5 py-3"
      >
        <label class="text-sm opacity-70" for="client">Client</label>
        <select
          id="client"
          class="select select-bordered select-sm max-w-xs"
          value={selectedInstallId ?? ''}
          onchange={event => {
            const value = Number(
              (event.currentTarget as HTMLSelectElement).value,
            )
            rememberInstall(Number.isFinite(value) && value > 0 ? value : null)
          }}
        >
          {#if installs.length === 0}
            <option value="">No game found</option>
          {/if}
          {#each installs as install (install.id)}
            <option value={install.id}>
              {install.label}
              {install.gameVersion ? ` · ${install.gameVersion}` : ''}
            </option>
          {/each}
        </select>
        <div class="ml-auto truncate text-sm opacity-70">
          {progress || notice}
        </div>
      </header>
      <AddonTabs {tabs} {activeKey} onSelect={selectTab} onClose={closeTab} />
      <main bind:this={main} class="min-h-0 flex-1 overflow-auto p-5">
        <div class={showAddons ? '' : 'hidden'}>
          <MyAddons
            install={selectedInstall}
            {hasApiKey}
            {libraryRevision}
            onNotice={showNotice}
            onOpenSettings={() => selectPanel('settings')}
            onOpenAddon={openAddon}
          />
        </div>
        {#if browseAlive}
          <div class={showBrowse ? '' : 'hidden'}>
            <Browse
              install={selectedInstall}
              {hasApiKey}
              {libraryRevision}
              onNotice={showNotice}
              onOpenSettings={() => selectPanel('settings')}
              onOpenAddon={openAddon}
              onContextTitle={rememberBrowseTitle}
              onLibraryChanged={() => {
                libraryRevision += 1
              }}
            />
          </div>
        {/if}
        {#if activeKey == null && $selectedPanel === 'backup'}
          <BackupPanel
            {installs}
            onNotice={showNotice}
            onImported={async message => {
              await refresh()
              showNotice(message)
              selectPanel('addons')
            }}
          />
        {/if}
        {#if activeKey == null && $selectedPanel === 'settings'}
          <SettingsPanel
            {installs}
            {hasApiKey}
            onChanged={async message => {
              await refresh()
              showNotice(message)
            }}
          />
        {/if}
        {#each tabs as tab (tabKey(tab))}
          {#if tab.kind === 'addon'}
            <div class={activeKey === tabKey(tab) ? '' : 'hidden'}>
              <AddonDetail
                installId={tab.installId}
                modId={tab.modId}
                {libraryRevision}
                onLibraryChanged={message => {
                  showNotice(message)
                  libraryRevision += 1
                }}
              />
            </div>
          {/if}
        {/each}
      </main>
    </div>
  {/if}
</div>
