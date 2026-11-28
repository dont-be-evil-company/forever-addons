import path from 'node:path'
import { app, BrowserWindow } from 'electron'
import {
  parseCurseForgeInstallLink,
  type CurseForgeInstallLink,
} from '../lib/curseforge/links'

let rendererReady = false
const pending: CurseForgeInstallLink[] = []
let getWindow: () => BrowserWindow | null = () => null

export function registerCurseForgeProtocol(
  window: () => BrowserWindow | null,
): void {
  getWindow = window
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('curseforge', process.execPath, [
      path.resolve(process.argv[1]),
    ])
  } else {
    app.setAsDefaultProtocolClient('curseforge')
  }

  app.on('open-url', (event, url) => {
    event.preventDefault()
    acceptCurseForgeArgv([url])
  })
  app.on('second-instance', (_event, argv) => {
    const found = acceptCurseForgeArgv(argv)
    if (!found) focusWindow()
  })
  acceptCurseForgeArgv(process.argv)
}

export function takePendingCurseForgeLinks(): CurseForgeInstallLink[] {
  rendererReady = true
  return pending.splice(0)
}

function acceptCurseForgeArgv(argv: string[]): boolean {
  let found = false
  for (const arg of argv) {
    const link = parseCurseForgeInstallLink(arg)
    if (!link) continue
    found = true
    pending.push(link)
  }
  if (!found) return false
  focusWindow()
  if (rendererReady) deliverPending()
  return true
}

function deliverPending(): void {
  const win = getWindow()
  if (!win || win.isDestroyed()) return
  for (const link of pending.splice(0))
    win.webContents.send('curseforge-install', link)
}

function focusWindow(): void {
  const win = getWindow()
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}
