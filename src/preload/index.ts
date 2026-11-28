import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  AddonDetail,
  BackupInspection,
  Bootstrap,
  CategoryRecord,
  GameInstallRecord,
  GameVersionOption,
  ImportResult,
  InstalledAddonRecord,
  SearchPage,
  SearchRequest,
  UpdateAllResult,
} from '../shared/types'
import type { CurseForgeInstallLink } from '../lib/curseforge/links'

/**
 * contextBridge already rejected Svelte proxies before this function runs.
 * plain() in the renderer is what makes those values cloneable. This copy
 * only covers the later hop into the main process.
 */
function toPlain<T>(value: T): T {
  if (typeof value === 'function' || value === undefined) return value
  return JSON.parse(JSON.stringify(value)) as T
}

function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args.map(arg => toPlain(arg)))
}

const API = {
  bootstrap: (): Promise<Bootstrap> => invoke('bootstrap'),
  saveApiKey: (apiKey: string): Promise<void> => invoke('saveApiKey', apiKey),
  removeApiKey: (): Promise<void> => invoke('removeApiKey'),
  detectInstalls: (): Promise<GameInstallRecord[]> => invoke('detectInstalls'),
  addInstallFromPath: (targetPath: string): Promise<GameInstallRecord[]> =>
    invoke('addInstallFromPath', targetPath),
  forgetInstall: (id: number): Promise<GameInstallRecord[]> =>
    invoke('forgetInstall', id),
  rescanInstall: (id: number): Promise<InstalledAddonRecord[]> =>
    invoke('rescanInstall', id),
  listAddons: (installId: number): Promise<InstalledAddonRecord[]> =>
    invoke('listAddons', installId),
  ignoreAddon: (id: number, ignored: boolean): Promise<void> =>
    invoke('ignoreAddon', id, ignored),
  uninstallAddon: (id: number): Promise<void> => invoke('uninstallAddon', id),
  installCurseMod: (input: {
    installId: number
    modId: number
    fileId?: number
  }): Promise<InstalledAddonRecord> => invoke('installCurseMod', input),
  lookupWowAddon: (
    slug: string,
  ): Promise<{ id: number; name: string } | null> =>
    invoke('lookupWowAddon', slug),
  takePendingCurseForgeLinks: (): Promise<CurseForgeInstallLink[]> =>
    invoke('takePendingCurseForgeLinks'),
  updateAddon: (id: number): Promise<InstalledAddonRecord> =>
    invoke('updateAddon', id),
  updateAll: (installId: number): Promise<UpdateAllResult> =>
    invoke('updateAll', installId),
  searchCatalog: (request: SearchRequest): Promise<SearchPage> =>
    invoke('searchCatalog', request),
  listCategories: (): Promise<CategoryRecord[]> => invoke('listCategories'),
  refreshCategories: (): Promise<void> => invoke('refreshCategories'),
  listGameVersions: (installId: number): Promise<GameVersionOption[]> =>
    invoke('listGameVersions', installId),
  getAddonDetail: (installId: number, modId: number): Promise<AddonDetail> =>
    invoke('getAddonDetail', installId, modId),
  exportDataBackup: (dest: string): Promise<void> =>
    invoke('exportDataBackup', dest),
  exportFullBackup: (dest: string): Promise<void> =>
    invoke('exportFullBackup', dest),
  inspectBackup: (filePath: string): Promise<BackupInspection> =>
    invoke('inspectBackup', filePath),
  importBackup: (input: {
    filePath: string
    destinations?: Record<string, string>
  }): Promise<ImportResult> => invoke('importBackup', input),
  pickDirectory: (): Promise<string | null> => invoke('pickDirectory'),
  pickSave: (options: {
    title: string
    defaultPath: string
    extensions: string[]
  }): Promise<string | null> => invoke('pickSave', options),
  pickOpen: (extensions: string[]): Promise<string | null> =>
    invoke('pickOpen', extensions),
  onAppReady: (callback: () => void) => {
    const listener = () => callback()
    ipcRenderer.on('app-ready', listener)
    return () => ipcRenderer.removeListener('app-ready', listener)
  },
  onProgress: (callback: (message: string) => void) => {
    const listener = (_event: IpcRendererEvent, message: string) =>
      callback(message)
    ipcRenderer.on('task-progress', listener)
    return () => ipcRenderer.removeListener('task-progress', listener)
  },
  onCurseForgeInstall: (callback: (link: CurseForgeInstallLink) => void) => {
    const listener = (_event: IpcRendererEvent, link: CurseForgeInstallLink) =>
      callback(link)
    ipcRenderer.on('curseforge-install', listener)
    return () => ipcRenderer.removeListener('curseforge-install', listener)
  },
}

contextBridge.exposeInMainWorld('electron', API)

export type API = typeof API
