<script lang="ts">
  import type { GameInstallRecord } from '../../../shared/types'

  let {
    installs,
    hasApiKey,
    onChanged,
  }: {
    installs: GameInstallRecord[]
    hasApiKey: boolean
    onChanged: (message: string) => void
  } = $props()

  let apiKey = $state('')
  let error = $state('')
  let busy = $state(false)

  async function saveKey() {
    busy = true
    error = ''
    try {
      await window.electron.saveApiKey(apiKey)
      apiKey = ''
      onChanged('API key saved')
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not save the API key'
    } finally {
      busy = false
    }
  }

  async function clearKey() {
    busy = true
    error = ''
    try {
      await window.electron.removeApiKey()
      onChanged('API key removed')
    } catch (err) {
      error =
        err instanceof Error ? err.message : 'Could not remove the API key'
    } finally {
      busy = false
    }
  }

  async function detect() {
    busy = true
    error = ''
    try {
      const found = await window.electron.detectInstalls()
      onChanged(`Found ${found.length} client${found.length === 1 ? '' : 's'}`)
    } catch (err) {
      error = err instanceof Error ? err.message : 'Detection failed'
    } finally {
      busy = false
    }
  }

  async function browse() {
    const folder = await window.electron.pickDirectory()
    if (!folder) return
    busy = true
    error = ''
    try {
      const found = await window.electron.addInstallFromPath(folder)
      onChanged(`Added ${found.length} client${found.length === 1 ? '' : 's'}`)
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not add that folder'
    } finally {
      busy = false
    }
  }

  async function forget(install: GameInstallRecord) {
    busy = true
    try {
      await window.electron.forgetInstall(install.id)
      onChanged(`Removed ${install.label}`)
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not remove the client'
    } finally {
      busy = false
    }
  }

  async function rescan(install: GameInstallRecord) {
    busy = true
    try {
      const addons = await window.electron.rescanInstall(install.id)
      onChanged(`Scanned ${addons.length} addons in ${install.label}`)
    } catch (err) {
      error = err instanceof Error ? err.message : 'Scan failed'
    } finally {
      busy = false
    }
  }

  async function refreshCategories() {
    busy = true
    error = ''
    try {
      await window.electron.refreshCategories()
      onChanged('Categories refreshed')
    } catch (err) {
      error =
        err instanceof Error ? err.message : 'Could not refresh categories'
    } finally {
      busy = false
    }
  }
</script>

<div class="mx-auto max-w-3xl space-y-8">
  <section class="space-y-3">
    <h1 class="text-xl font-semibold">CurseForge</h1>
    <p class="text-sm opacity-70">
      {hasApiKey
        ? 'A key is saved in secrets.yaml next to the database.'
        : 'Paste an API key from the CurseForge for Studios console.'}
    </p>
    <div class="flex flex-wrap gap-2">
      <input
        class="input input-bordered w-full max-w-md"
        type="password"
        placeholder="x-api-key"
        bind:value={apiKey}
      />
      <button
        class="btn btn-primary"
        disabled={busy || !apiKey.trim()}
        onclick={saveKey}
      >
        Save key
      </button>
      {#if hasApiKey}
        <button class="btn" disabled={busy} onclick={clearKey}
          >Remove key</button
        >
        <button class="btn" disabled={busy} onclick={refreshCategories}
          >Refresh categories</button
        >
      {/if}
    </div>
  </section>

  <section class="space-y-3">
    <div class="flex flex-wrap items-center gap-2">
      <h2 class="text-xl font-semibold">Game clients</h2>
      <button class="btn btn-sm" disabled={busy} onclick={detect}
        >Detect again</button
      >
      <button class="btn btn-sm btn-primary" disabled={busy} onclick={browse}
        >Choose folder</button
      >
    </div>
    <p class="text-sm opacity-70">
      Pick the World of Warcraft folder, or one flavor folder such as
      <span class="font-mono">_forever_</span>.
    </p>
    {#if installs.length === 0}
      <p>No clients yet.</p>
    {:else}
      <div class="space-y-2">
        {#each installs as install (install.id)}
          <article class="rounded-box border border-base-300 p-3">
            <div class="flex flex-wrap items-start gap-2">
              <div class="min-w-0 flex-1">
                <p class="font-medium">
                  {install.label}
                  <span class="badge badge-ghost badge-sm ml-1"
                    >{install.flavor}</span
                  >
                </p>
                <p class="text-sm opacity-70">
                  {install.gameVersion || 'Version unknown'}
                  {install.interfaceVersion
                    ? ` · Interface ${install.interfaceVersion}`
                    : ''}
                </p>
                <p class="truncate text-xs opacity-50">{install.addonsPath}</p>
              </div>
              <button
                class="btn btn-xs"
                disabled={busy}
                onclick={() => rescan(install)}>Rescan</button
              >
              <button
                class="btn btn-xs btn-ghost"
                disabled={busy}
                onclick={() => forget(install)}
              >
                Remove
              </button>
            </div>
          </article>
        {/each}
      </div>
    {/if}
  </section>
  {#if error}
    <p class="text-sm text-error">{error}</p>
  {/if}
</div>
