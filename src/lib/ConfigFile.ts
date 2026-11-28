import os from 'node:os'
import path from 'node:path'
import { access, mkdir } from 'node:fs/promises'
import logger from 'node-color-log'

const APP_NAME = 'forever-addons'

export function getUserConfigDir() {
  const platform = process.platform
  if (platform === 'win32') {
    return (
      process.env.APPDATA ||
      path.join(os.homedir(), 'AppData', 'Roaming', APP_NAME)
    )
  }
  if (platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', APP_NAME)
  }
  return process.env.XDG_CONFIG_HOME
    ? path.join(process.env.XDG_CONFIG_HOME, APP_NAME)
    : path.join(os.homedir(), '.config', APP_NAME)
}

export function getUserDataDir() {
  const platform = process.platform
  if (platform === 'win32') {
    const base =
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
    return path.join(base, APP_NAME)
  }
  if (platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', APP_NAME)
  }
  const dataHome =
    process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share')
  return path.join(dataHome, APP_NAME)
}

export const getDBFilePath = async (): Promise<string> => {
  const userDataDir = getUserDataDir()
  try {
    await access(userDataDir)
  } catch (error) {
    const err = error as NodeJS.ErrnoException
    if (err.code === 'ENOENT') {
      logger.info('Creating user data dir:', userDataDir)
      await mkdir(userDataDir, { recursive: true })
    }
  }
  return path.join(userDataDir, 'forever-addons.db')
}
