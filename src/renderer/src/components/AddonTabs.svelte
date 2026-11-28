<script lang="ts">
  import { FontAwesomeIcon } from '@fortawesome/svelte-fontawesome'
  import { faXmark } from '@fortawesome/free-solid-svg-icons'
  import { tabKey, type WorkspaceTab } from '../stores'

  let {
    tabs,
    activeKey,
    onSelect,
    onClose,
  }: {
    tabs: WorkspaceTab[]
    activeKey: string | null
    onSelect: (tab: WorkspaceTab) => void
    onClose: (tab: WorkspaceTab) => void
  } = $props()

  function focusWhenSelected(node: HTMLButtonElement, selected: boolean) {
    if (selected) node.focus()
    return {
      update(next: boolean) {
        if (next) node.focus()
      },
    }
  }
</script>

{#if tabs.length > 0}
  <div
    class="flex shrink-0 gap-1 overflow-x-auto border-b border-base-300 bg-base-200 px-3 pt-2"
    role="tablist"
    aria-label="Open tabs"
  >
    {#each tabs as tab (tabKey(tab))}
      {@const selected = tabKey(tab) === activeKey}
      <div
        class="flex max-w-64 items-center rounded-t-lg border border-b-0 {selected
          ? '-mb-px border-base-300 bg-base-100'
          : 'border-transparent bg-base-300/50'}"
      >
        <button
          type="button"
          role="tab"
          class="min-w-0 truncate px-3 py-1.5 text-left text-sm {selected
            ? 'font-medium'
            : 'opacity-70'}"
          aria-selected={selected}
          title={tab.title}
          use:focusWhenSelected={selected}
          onclick={() => onSelect(tab)}
        >
          {tab.title}
        </button>
        <button
          type="button"
          class="btn btn-ghost btn-xs btn-square mr-1"
          aria-label="Close {tab.title}"
          onclick={() => onClose(tab)}
        >
          <FontAwesomeIcon icon={faXmark} />
        </button>
      </div>
    {/each}
  </div>
{/if}
