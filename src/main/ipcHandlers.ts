import { BrowserWindow, dialog, ipcMain } from 'electron'
import {
  addInstallFromPath,
  bootstrapState,
  detectAndStoreInstalls,
  exportDataBackup,
  exportFullBackup,
  forgetInstall,
  getAddonDetail,
  ignoreAddon,
  importBackup,
  inspectBackup,
  installCurseMod,
  listAddonsWithUpdates,
  lookupWowAddon,
  listBrowseCategories,
  listGameVersions,
  refreshCategories,
  removeApiKey,
  rescanInstall,
  saveApiKey,
  searchCatalog,
  setAddonWindow,
  uninstallAddon,
  updateAddon,
  updateAll,
} from './addonService'
import { takePendingCurseForgeLinks } from './protocol'
import type { SearchRequest } from '../shared/types'

let ready = false

export const areHandlersReady = () => ready

export async function initIpcHandlers(win: BrowserWindow) {
  setAddonWindow(win)

  ipcMain.handle('bootstrap', () => bootstrapState())
  ipcMain.handle('saveApiKey', (_event, apiKey: string) => saveApiKey(apiKey))
  ipcMain.handle('removeApiKey', () => removeApiKey())
  ipcMain.handle('detectInstalls', () => detectAndStoreInstalls())
  ipcMain.handle('addInstallFromPath', (_event, targetPath: string) =>
    addInstallFromPath(targetPath),
  )
  ipcMain.handle('forgetInstall', (_event, id: number) => forgetInstall(id))
  ipcMain.handle('rescanInstall', (_event, id: number) => rescanInstall(id))
  ipcMain.handle('listAddons', (_event, installId: number) =>
    listAddonsWithUpdates(installId),
  )
  ipcMain.handle('ignoreAddon', (_event, id: number, ignored: boolean) =>
    ignoreAddon(id, ignored),
  )
  ipcMain.handle('uninstallAddon', (_event, id: number) => uninstallAddon(id))
  ipcMain.handle(
    'installCurseMod',
    (_event, input: { installId: number; modId: number; fileId?: number }) =>
      installCurseMod(input),
  )
  ipcMain.handle('lookupWowAddon', (_event, slug: string) =>
    lookupWowAddon(slug),
  )
  ipcMain.handle('takePendingCurseForgeLinks', () =>
    takePendingCurseForgeLinks(),
  )
  ipcMain.handle('updateAddon', (_event, id: number) => updateAddon(id))
  ipcMain.handle('updateAll', (_event, installId: number) =>
    updateAll(installId),
  )
  ipcMain.handle('searchCatalog', (_event, request: SearchRequest) =>
    searchCatalog(request),
  )
  ipcMain.handle('listCategories', () => listBrowseCategories())
  ipcMain.handle('refreshCategories', () => refreshCategories())
  ipcMain.handle('listGameVersions', (_event, installId: number) =>
    listGameVersions(installId),
  )
  ipcMain.handle('getAddonDetail', (_event, installId: number, modId: number) =>
    getAddonDetail(installId, modId),
  )
  ipcMain.handle('exportDataBackup', (_event, dest: string) =>
    exportDataBackup(dest),
  )
  ipcMain.handle('exportFullBackup', (_event, dest: string) =>
    exportFullBackup(dest),
  )
  ipcMain.handle('inspectBackup', (_event, filePath: string) =>
    inspectBackup(filePath),
  )
  ipcMain.handle(
    'importBackup',
    (
      _event,
      input: { filePath: string; destinations?: Record<string, string> },
    ) => importBackup(input),
  )
  ipcMain.handle('pickDirectory', async () => {
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory'],
      title: 'Choose a World of Warcraft folder',
    })
    return result.canceled ? null : result.filePaths[0]
  })
  ipcMain.handle(
    'pickSave',
    async (
      _event,
      options: { title: string; defaultPath: string; extensions: string[] },
    ) => {
      const result = await dialog.showSaveDialog(win, {
        title: options.title,
        defaultPath: options.defaultPath,
        filters: [{ name: 'Backup', extensions: options.extensions }],
      })
      return result.canceled ? null : result.filePath
    },
  )
  ipcMain.handle('pickOpen', async (_event, extensions: string[]) => {
    const result = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      title: 'Import a backup',
      filters: [{ name: 'Backup', extensions }],
    })
    return result.canceled ? null : result.filePaths[0]
  })

  ready = true
  win.webContents.send('app-ready')
}
