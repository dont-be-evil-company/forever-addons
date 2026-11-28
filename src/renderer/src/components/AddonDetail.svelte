<script lang="ts">
  import {
    explainError,
    formatDate,
    formatDownloads,
    releaseLabel,
  } from '../lib/format'
  import { renderMarkdown } from '../lib/markdown'
  import { plain } from '../lib/plain'
  import type { AddonDetail } from '../../../shared/types'

  let {
    installId,
    modId,
    libraryRevision,
    onLibraryChanged,
  }: {
    installId: number
    modId: number
    libraryRevision: number
    onLibraryChanged: (message: string) => void
  } = $props()

  let detail = $state<AddonDetail | null>(null)
  let error = $state('')
  let loading = $state(true)
  let busy = $state<number | 'update' | 'remove' | null>(null)
  let confirmRemove = $state(false)
  let requestSerial = 0
  let shownKey = ''

  async function load(id: number, mod: number, showSpinner: boolean) {
    if (showSpinner) {
      loading = true
      detail = null
      error = ''
      confirmRemove = false
    }
    const token = ++requestSerial
    try {
      const result = await window.electron.getAddonDetail(id, mod)
      if (token !== requestSerial) return
      detail = result
      error = ''
    } catch (err) {
      if (token !== requestSerial) return
      error = err instanceof Error ? err.message : 'Could not load addon'
    } finally {
      if (token === requestSerial) loading = false
    }
  }

  $effect(() => {
    const id = installId
    const mod = modId
    void libraryRevision
    const key = `${id}:${mod}`
    const showSpinner = shownKey !== key
    shownKey = key
    void load(id, mod, showSpinner)
  })

  async function install(fileId?: number) {
    busy = fileId ?? 0
    error = ''
    const name = detail?.name ?? 'addon'
    try {
      await window.electron.installCurseMod(plain({ installId, modId, fileId }))
      onLibraryChanged(`Installed ${name}`)
    } catch (err) {
      error = explainError(err, 'Install failed')
    } finally {
      busy = null
    }
  }

  async function update() {
    if (!detail?.installed) return
    busy = 'update'
    error = ''
    const name = detail.name
    try {
      await window.electron.updateAddon(detail.installed.addonId)
      onLibraryChanged(`Updated ${name}`)
    } catch (err) {
      error = explainError(err, 'Update failed')
    } finally {
      busy = null
    }
  }

  async function remove() {
    if (!detail?.installed) return
    busy = 'remove'
    error = ''
    const name = detail.name
    try {
      await window.electron.uninstallAddon(detail.installed.addonId)
      confirmRemove = false
      onLibraryChanged(`Removed ${name}`)
    } catch (err) {
      error = explainError(err, 'Uninstall failed')
    } finally {
      busy = null
    }
  }
</script>

<div class="mx-auto max-w-5xl">
  {#if loading}
    <span class="loading loading-spinner"></span>
  {:else if detail}
    <div class="flex gap-4">
      {#if detail.logoUrl}
        <img
          src={detail.logoUrl}
          alt=""
          class="h-20 w-20 rounded-box object-cover"
        />
      {/if}
      <div>
        <h3 class="text-xl font-semibold">{detail.name}</h3>
        <p class="text-sm opacity-70">
          {detail.authors.join(', ')} · {formatDownloads(detail.downloadCount)} downloads
          · Updated {formatDate(detail.dateModified)}
        </p>
        {#if detail.websiteUrl}
          <button
            type="button"
            class="link link-hover text-sm"
            onclick={() => detail?.websiteUrl && window.open(detail.websiteUrl)}
          >
            CurseForge page
          </button>
        {/if}
      </div>
    </div>
    <div class="mt-3 flex flex-wrap gap-1">
      {#each detail.categories as category (category.id)}
        <span class="badge badge-outline badge-sm">{category.name}</span>
      {/each}
    </div>
    <div class="markdown-content mt-4 text-sm leading-relaxed">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -->
      {@html renderMarkdown(detail.description)}
    </div>
    {#if detail.screenshots.length > 0}
      <div class="mt-4 flex gap-2 overflow-auto">
        {#each detail.screenshots as shot, index (index)}
          <button type="button" onclick={() => window.open(shot.url)}>
            <img
              src={shot.thumbnailUrl}
              alt={shot.title}
              class="h-24 rounded-box"
            />
          </button>
        {/each}
      </div>
    {/if}
    <div class="mt-4 flex flex-wrap gap-2">
      {#if detail.installed?.updateAvailable}
        <button
          class="btn btn-primary btn-sm"
          disabled={busy != null}
          onclick={update}
        >
          {#if busy === 'update'}
            <span class="loading loading-spinner loading-xs"></span>
          {/if}
          Update
        </button>
        <button
          class="btn btn-ghost btn-sm"
          disabled={busy != null}
          onclick={() => (confirmRemove = true)}
        >
          Remove
        </button>
      {:else if detail.installed}
        <button
          class="btn btn-ghost btn-sm"
          disabled={busy != null}
          onclick={() => (confirmRemove = true)}
        >
          Remove
        </button>
      {:else}
        <button
          class="btn btn-primary btn-sm"
          disabled={busy != null}
          onclick={() => install()}
        >
          {#if busy === 0}
            <span class="loading loading-spinner loading-xs"></span>
          {/if}
          Install latest
        </button>
      {/if}
    </div>
    <div class="mt-4 overflow-x-auto">
      <table class="table table-sm">
        <thead>
          <tr>
            <th>File</th>
            <th>Type</th>
            <th>Game</th>
            <th>Date</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each detail.files as file (file.id)}
            <tr>
              <td>{file.displayName}</td>
              <td>{releaseLabel(file.releaseType)}</td>
              <td>{file.gameVersions.slice(0, 2).join(', ')}</td>
              <td>{formatDate(file.fileDate)}</td>
              <td>
                {#if detail.installed?.installedFileId === file.id}
                  <span class="badge badge-success badge-sm">Installed</span>
                {:else}
                  <button
                    class="btn btn-xs"
                    disabled={busy != null}
                    onclick={() => install(file.id)}
                  >
                    {#if busy === file.id}
                      <span class="loading loading-spinner loading-xs"></span>
                    {/if}
                    Install
                  </button>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if confirmRemove}
      <div class="modal modal-open">
        <div class="modal-box">
          <h3 class="text-lg font-semibold">Remove {detail.name}?</h3>
          <p class="py-3 text-sm opacity-80">
            This deletes the addon from the AddOns folder.
          </p>
          <div class="modal-action">
            <button class="btn" onclick={() => (confirmRemove = false)}
              >Cancel</button
            >
            <button
              class="btn btn-error"
              disabled={busy != null}
              onclick={remove}
            >
              Remove
            </button>
          </div>
        </div>
      </div>
    {/if}
  {/if}
  {#if error}
    <p class="mt-3 text-sm text-error">{error}</p>
  {/if}
</div>
