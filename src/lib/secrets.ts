import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { dump, load } from 'js-yaml'
import { getUserDataDir } from './ConfigFile'

type SecretsFile = {
  curseforgeApiKey?: string
}

function secretsPath(): string {
  return path.join(getUserDataDir(), 'secrets.yaml')
}

export async function readApiKey(): Promise<string | null> {
  try {
    const content = await readFile(secretsPath(), 'utf8')
    const parsed = load(content) as SecretsFile | null
    const key = parsed?.curseforgeApiKey?.trim()
    return key || null
  } catch {
    return null
  }
}

export async function writeApiKey(apiKey: string): Promise<void> {
  const dir = getUserDataDir()
  await mkdir(dir, { recursive: true })
  const file = secretsPath()
  const body = dump({ curseforgeApiKey: apiKey.trim() })
  await writeFile(file, body, { encoding: 'utf8', mode: 0o600 })
  await chmod(file, 0o600)
}

export async function clearApiKey(): Promise<void> {
  const dir = getUserDataDir()
  await mkdir(dir, { recursive: true })
  const file = secretsPath()
  await writeFile(file, dump({}), { encoding: 'utf8', mode: 0o600 })
  await chmod(file, 0o600)
}
