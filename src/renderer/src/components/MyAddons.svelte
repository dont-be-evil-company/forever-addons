<script lang="ts">
  import { RefreshCw } from '@lucide/svelte'
  import { formatDate } from '../lib/format'
  import type { AddonTab } from '../stores'
  import type {
    GameInstallRecord,
    InstalledAddonRecord,
  } from '../../../shared/types'

  let {
    install,
    hasApiKey,
    libraryRevision,
    onNotice,
    onOpenSettings,
    onOpenAddon,
  }: {
    install: GameInstallRecord | null
    hasApiKey: boolean
    libraryRevision: number
    onNotice: (message: string) => void
    onOpenSettings: () => void
    onOpenAddon: (tab: AddonTab) => void
  } = $props()

  let addons = $state<InstalledAddonRecord[]>([])
  let loading = $state(false)
  let busyId = $state<number | null>(null)
  let error = $state('')
  let confirmId = $state<number | null>(null)

  const updates = $derived(
    addons.filter(addon => addon.updateAvailable && !addon.ignored),
  )

  async function load(installId: number) {
    loading = true
    error = ''
    try {
      addons = await window.electron.listAddons(installId)
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not load addons'
    } finally {
      loading = false
    }
  }

  $effect(() => {
    void libraryRevision
    if (install) void load(install.id)
    else addons = []
  })

  async function updateOne(addon: InstalledAddonRecord) {
    busyId = addon.id
    error = ''
    try {
      await window.electron.updateAddon(addon.id)
      if (install) await load(install.id)
      onNotice(`Updated ${addon.title}`)
    } catch (err) {
      error = err instanceof Error ? err.message : 'Update failed'
    } finally {
      busyId = null
    }
  }

  async function updateEverything() {
    if (!install) return
    busyId = -1
    error = ''
    try {
      const result = await window.electron.updateAll(install.id)
      await load(install.id)
      onNotice(
        `Updated ${result.updated.length}. Failed ${result.failed.length}. Skipped ${result.skipped}.`,
      )
      if (result.failed.length > 0) {
        error = result.failed
          .map(item => `${item.title}: ${item.error}`)
          .join('\n')
      }
    } catch (err) {
      error = err instanceof Error ? err.message : 'Update failed'
    } finally {
      busyId = null
    }
  }

  async function toggleIgnore(addon: InstalledAddonRecord) {
    await window.electron.ignoreAddon(addon.id, !addon.ignored)
    if (install) await load(install.id)
  }

  async function uninstall(addon: InstalledAddonRecord) {
    busyId = addon.id
    try {
      await window.electron.uninstallAddon(addon.id)
      confirmId = null
      if (install) await load(install.id)
      onNotice(`Removed ${addon.title}`)
    } catch (err) {
      error = err instanceof Error ? err.message : 'Uninstall failed'
    } finally {
      busyId = null
    }
  }
</script>

{#if !install}
  <div class="mx-auto max-w-lg space-y-4 py-16 text-center">
    <h1 class="text-2xl font-semibold">No World of Warcraft install yet</h1>
    <p class="opacity-80">
      Forever Addons looks for <span class="font-mono">_forever_</span>, Retail,
      and Classic on first launch. You can also point it at the game folder
      yourself.
    </p>
    <button class="btn btn-primary" onclick={onOpenSettings}
      >Choose a folder</button
    >
  </div>
{:else}
  <div class="mb-4 flex flex-wrap items-center gap-3">
    <h1
      class="tooltip tooltip-right text-xl font-semibold"
      data-tip={install.addonsPath}
    >
      {install.label}
    </h1>
    <div class="ml-auto flex gap-2">
      <button
        class="btn btn-sm"
        disabled={loading || busyId != null}
        onclick={async () => {
          if (!install) return
          loading = true
          error = ''
          try {
            addons = await window.electron.rescanInstall(install.id)
          } catch (err) {
            error = err instanceof Error ? err.message : 'Scan failed'
          } finally {
            loading = false
          }
        }}
      >
        <RefreshCw size="14" /> Rescan
      </button>
      <button
        class="btn btn-sm btn-primary"
        disabled={!hasApiKey || busyId != null || updates.length === 0}
        onclick={updateEverything}
      >
        {#if busyId === -1}
          <span class="loading loading-spinner loading-xs"></span>
        {/if}
        Update all ({updates.length})
      </button>
    </div>
  </div>

  {#if !hasApiKey}
    <div class="alert alert-info mb-4">
      <span
        >Add a CurseForge API key in Settings to check for updates and install
        addons.</span
      >
      <button class="btn btn-sm" onclick={onOpenSettings}>Settings</button>
    </div>
  {/if}
  {#if error}
    <pre
      class="mb-4 whitespace-pre-wrap rounded-box bg-error/10 p-3 text-sm text-error">{error}</pre>
  {/if}

  {#if loading}
    <span class="loading loading-spinner"></span>
  {:else if addons.length === 0}
    <p class="opacity-70">
      No addons in this client yet. Browse CurseForge to install one.
    </p>
  {:else}
    <div class="overflow-x-auto rounded-box border border-base-300">
      <table class="table table-zebra">
        <thead>
          <tr>
            <th>Addon</th>
            <th>Version</th>
            <th>Updated</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each addons as addon (addon.id)}
            <tr class={addon.ignored ? 'opacity-50' : ''}>
              <td>
                <button
                  class="text-left font-medium hover:underline"
                  disabled={addon.curseProjectId == null}
                  onclick={() => {
                    if (!install || addon.curseProjectId == null) return
                    onOpenAddon({
                      installId: install.id,
                      modId: addon.curseProjectId,
                      title: addon.title,
                    })
                  }}
                >
                  {addon.title}
                </button>
                <div class="text-xs opacity-60">
                  {addon.folderName}
                  {#if addon.folders.length > 1}
                    · {addon.folders.length} folders
                  {/if}
                </div>
              </td>
              <td>{addon.version || '-'}</td>
              <td>{formatDate(addon.updatedAt)}</td>
              <td>
                {#if addon.ignored}
                  <span class="badge">Ignored</span>
                {:else if addon.curseProjectId == null}
                  <span class="badge badge-ghost"
                    >{addon.version || 'Installed'}</span
                  >
                {:else if addon.updateAvailable}
                  <span class="badge badge-warning">Update</span>
                {:else}
                  <span class="badge badge-success">Current</span>
                {/if}
              </td>
              <td class="space-x-1 whitespace-nowrap text-right">
                {#if addon.updateAvailable && !addon.ignored}
                  <button
                    class="btn btn-xs btn-primary"
                    disabled={busyId != null}
                    onclick={() => updateOne(addon)}
                  >
                    Update
                  </button>
                {/if}
                <button class="btn btn-xs" onclick={() => toggleIgnore(addon)}>
                  {addon.ignored ? 'Unignore' : 'Ignore'}
                </button>
                <button
                  class="btn btn-xs btn-ghost"
                  onclick={() => (confirmId = addon.id)}
                >
                  Remove
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}

  {#if confirmId != null}
    {@const addon = addons.find(item => item.id === confirmId)}
    <div class="modal modal-open">
      <div class="modal-box">
        <h3 class="text-lg font-semibold">Remove {addon?.title}?</h3>
        <p class="py-3 text-sm opacity-80">
          This deletes {addon?.folders.join(', ')} from the AddOns folder.
        </p>
        <div class="modal-action">
          <button class="btn" onclick={() => (confirmId = null)}>Cancel</button>
          <button
            class="btn btn-error"
            disabled={!addon || busyId != null}
            onclick={() => addon && uninstall(addon)}
          >
            Remove
          </button>
        </div>
      </div>
    </div>
  {/if}
{/if}
