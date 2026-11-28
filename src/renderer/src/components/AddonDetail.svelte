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
    onInstalled,
  }: {
    installId: number
    modId: number
    onInstalled: () => void
  } = $props()

  let detail = $state<AddonDetail | null>(null)
  let error = $state('')
  let loading = $state(true)
  let installing = $state<number | null>(null)

  $effect(() => {
    loading = true
    error = ''
    detail = null
    window.electron
      .getAddonDetail(installId, modId)
      .then(result => {
        detail = result
      })
      .catch(err => {
        error = err instanceof Error ? err.message : 'Could not load addon'
      })
      .finally(() => {
        loading = false
      })
  })

  async function install(fileId?: number) {
    installing = fileId ?? 0
    error = ''
    try {
      await window.electron.installCurseMod(plain({ installId, modId, fileId }))
      onInstalled()
    } catch (err) {
      error = explainError(err, 'Install failed')
    } finally {
      installing = null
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
    <div class="mt-4">
      <button
        class="btn btn-primary btn-sm"
        disabled={installing != null}
        onclick={() => install()}
      >
        Install latest
      </button>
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
                <button
                  class="btn btn-xs"
                  disabled={installing != null}
                  onclick={() => install(file.id)}
                >
                  Install
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
  {#if error}
    <p class="mt-3 text-sm text-error">{error}</p>
  {/if}
</div>
