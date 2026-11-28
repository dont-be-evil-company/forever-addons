import { writable } from 'svelte/store'

export type Panel = 'addons' | 'browse' | 'backup' | 'settings'

export const selectedPanel = writable<Panel>('addons')

export type AddonTab = {
  installId: number
  modId: number
  title: string
}

export type ViewPanel = 'addons' | 'browse'

export type ViewTab = {
  kind: 'view'
  panel: ViewPanel
  title: string
}

export type AddonPage = {
  kind: 'addon'
  installId: number
  modId: number
  title: string
}

export type WorkspaceTab = ViewTab | AddonPage

export function tabKey(tab: WorkspaceTab): string {
  return tab.kind === 'view'
    ? `view:${tab.panel}`
    : `addon:${tab.installId}:${tab.modId}`
}

export function viewTabKey(panel: ViewPanel): string {
  return `view:${panel}`
}

/** Keep the list or search open and place the addon tab immediately to its right. */
export function openAddonBesideView(
  tabs: WorkspaceTab[],
  view: ViewTab,
  addon: AddonPage,
): { tabs: WorkspaceTab[]; activeKey: string } {
  const viewKey = tabKey(view)
  const addonKey = tabKey(addon)
  let next = tabs.map(tab =>
    tabKey(tab) === viewKey && tab.kind === 'view' ? { ...view } : tab,
  )
  if (!next.some(tab => tabKey(tab) === viewKey)) next = [...next, view]

  const existing = next.findIndex(tab => tabKey(tab) === addonKey)
  if (existing >= 0) {
    next = next.map((tab, index) => (index === existing ? { ...addon } : tab))
    return { tabs: next, activeKey: addonKey }
  }

  const viewIndex = next.findIndex(tab => tabKey(tab) === viewKey)
  next = [...next.slice(0, viewIndex + 1), addon, ...next.slice(viewIndex + 1)]
  return { tabs: next, activeKey: addonKey }
}

export function closeWorkspaceTab(
  tabs: WorkspaceTab[],
  activeKey: string | null,
  key: string,
): { tabs: WorkspaceTab[]; activeKey: string | null } {
  const index = tabs.findIndex(tab => tabKey(tab) === key)
  if (index < 0) return { tabs, activeKey }
  const neighbor = tabs[index + 1] ?? tabs[index - 1] ?? null
  const remaining = tabs.filter(tab => tabKey(tab) !== key)
  return {
    tabs: remaining,
    activeKey:
      activeKey === key ? (neighbor ? tabKey(neighbor) : null) : activeKey,
  }
}
