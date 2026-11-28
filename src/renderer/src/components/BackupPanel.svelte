<script lang="ts">
  import type {
    BackupInspection,
    GameInstallRecord,
  } from '../../../shared/types'
  import { plain } from '../lib/plain'

  let {
    installs,
    onNotice,
    onImported,
  }: {
    installs: GameInstallRecord[]
    onNotice: (message: string) => void
    onImported: (message: string) => void
  } = $props()

  let error = $state('')
  let busy = $state(false)
  let pending = $state<{
    filePath: string
    inspection: BackupInspection
  } | null>(null)
  let destinations = $state<Record<string, string>>({})

  async function exportData() {
    const dest = await window.electron.pickSave({
      title: 'Export addon database',
      defaultPath: 'forever-addons.sqlite',
      extensions: ['sqlite', 'db'],
    })
    if (!dest) return
    busy = true
    error = ''
    try {
      await window.electron.exportDataBackup(dest)
      onNotice('Database exported')
    } catch (err) {
      error = err instanceof Error ? err.message : 'Export failed'
    } finally {
      busy = false
    }
  }

  async function exportFull() {
    const dest = await window.electron.pickSave({
      title: 'Export full backup',
      defaultPath: 'forever-addons-backup.zip',
      extensions: ['zip'],
    })
    if (!dest) return
    busy = true
    error = ''
    try {
      await window.electron.exportFullBackup(dest)
      onNotice('Full backup exported')
    } catch (err) {
      error = err instanceof Error ? err.message : 'Export failed'
    } finally {
      busy = false
    }
  }

  async function startImport() {
    const filePath = await window.electron.pickOpen(['sqlite', 'db', 'zip'])
    if (!filePath) return
    busy = true
    error = ''
    try {
      const inspection = await window.electron.inspectBackup(filePath)
      if (inspection.kind === 'sqlite') {
        const result = await window.electron.importBackup({ filePath })
        onImported(
          `Imported database. ${result.addonsRestored} addons on disk.`,
        )
        return
      }
      const next: Record<string, string> = {}
      for (const entry of inspection.installs) {
        const match = installs.find(install => install.flavor === entry.flavor)
        if (match) next[entry.flavor] = match.addonsPath
      }
      const missing = inspection.installs.some(entry => !next[entry.flavor])
      if (!missing) {
        const result = await window.electron.importBackup(
          plain({ filePath, destinations: next }),
        )
        onImported(`Restored backup (${result.addonsRestored} files).`)
        return
      }
      destinations = next
      pending = { filePath, inspection }
    } catch (err) {
      error = err instanceof Error ? err.message : 'Import failed'
    } finally {
      busy = false
    }
  }

  async function chooseDest(flavor: string) {
    const folder = await window.electron.pickDirectory()
    if (!folder) return
    destinations = { ...destinations, [flavor]: folder }
  }

  async function confirmImport() {
    if (!pending) return
    busy = true
    error = ''
    try {
      const result = await window.electron.importBackup(
        plain({
          filePath: pending.filePath,
          destinations,
        }),
      )
      pending = null
      onImported(`Restored backup (${result.addonsRestored} files).`)
    } catch (err) {
      error = err instanceof Error ? err.message : 'Import failed'
    } finally {
      busy = false
    }
  }
</script>

<div class="mx-auto max-w-2xl space-y-6">
  <div>
    <h1 class="text-xl font-semibold">Backup</h1>
    <p class="text-sm opacity-70">
      A data backup is the SQLite library only. A full backup also zips the
      tracked addon folders. The CurseForge API key is never included.
    </p>
  </div>
  <div class="flex flex-wrap gap-2">
    <button class="btn btn-primary" disabled={busy} onclick={exportData}
      >Export database</button
    >
    <button class="btn" disabled={busy} onclick={exportFull}
      >Export full backup</button
    >
    <button class="btn" disabled={busy} onclick={startImport}
      >Import backup</button
    >
  </div>
  {#if error}
    <p class="text-sm text-error">{error}</p>
  {/if}

  {#if pending}
    <div class="rounded-box border border-base-300 p-4">
      <h2 class="font-semibold">Choose where to restore each client</h2>
      <div class="mt-3 space-y-3">
        {#each pending.inspection.installs as entry (entry.flavor)}
          <div class="flex items-center gap-2">
            <div class="min-w-0 flex-1">
              <p class="font-medium">{entry.label}</p>
              <p class="truncate text-xs opacity-60">
                {destinations[entry.flavor] || 'No folder yet'}
              </p>
            </div>
            <button class="btn btn-sm" onclick={() => chooseDest(entry.flavor)}
              >Browse</button
            >
          </div>
        {/each}
      </div>
      <div class="mt-4 flex gap-2">
        <button
          class="btn btn-primary btn-sm"
          disabled={busy}
          onclick={confirmImport}
        >
          Restore
        </button>
        <button class="btn btn-sm" onclick={() => (pending = null)}
          >Cancel</button
        >
      </div>
    </div>
  {/if}
</div>
