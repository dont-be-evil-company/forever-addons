import { app, BrowserWindow, shell } from 'electron'
import { electronApp } from '@electron-toolkit/utils'
import { join } from 'path'
import { initDB, listInstalls } from '../database'
import { detectAndStoreInstalls, setAddonWindow } from './addonService'
import { areHandlersReady, initIpcHandlers } from './ipcHandlers'
import { registerCurseForgeProtocol } from './protocol'
import { loadWindowContents } from './utils'
import icon from './../assets/icon/icon.png?asset'
import {
  loadWindowState,
  persistWindowState,
  saveWindowState,
  windowOptionsFromState,
} from '../lib/WindowState'

let MAIN_WINDOW: BrowserWindow | null = null

async function createWindow(): Promise<BrowserWindow> {
  const savedState = await loadWindowState()
  MAIN_WINDOW = new BrowserWindow({
    ...windowOptionsFromState(savedState),
    title: 'Forever Addons',
    minWidth: 880,
    minHeight: 560,
    show: true,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })

  if (savedState.isMaximized) MAIN_WINDOW.maximize()
  persistWindowState(MAIN_WINDOW)
  await loadWindowContents(MAIN_WINDOW, 'index.html')

  MAIN_WINDOW.webContents.setWindowOpenHandler(details => {
    if (
      details.url.startsWith('file://') ||
      details.url.startsWith('http://localhost')
    ) {
      return { action: 'allow' }
    }
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  MAIN_WINDOW.webContents.on('did-finish-load', () => {
    if (areHandlersReady()) MAIN_WINDOW?.webContents.send('app-ready')
  })

  return MAIN_WINDOW
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  registerCurseForgeProtocol(() => MAIN_WINDOW)

  app.on('window-all-closed', async () => {
    if (MAIN_WINDOW && !MAIN_WINDOW.isDestroyed())
      await saveWindowState(MAIN_WINDOW)
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow()
  })

  app.whenReady().then(async () => {
    electronApp.setAppUserModelId('com.the-dont-be-evil-company.forever-addons')
    const win = await createWindow()
    setAddonWindow(win)
    await initDB()
    const installs = await listInstalls()
    if (installs.length === 0) {
      win.setTitle('Forever Addons - looking for World of Warcraft')
      await detectAndStoreInstalls()
      win.setTitle('Forever Addons')
    }
    await initIpcHandlers(win)
  })
}
