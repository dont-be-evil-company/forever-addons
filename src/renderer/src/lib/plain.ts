/**
 * contextBridge structured-clones arguments before preload code runs.
 * Svelte $state values are proxies, and Electron rejects those with
 * "An object could not be cloned." A JSON round-trip yields plain data.
 */
export function plain<T>(value: T): T {
  if (value === undefined || value === null || typeof value !== 'object')
    return value
  return JSON.parse(JSON.stringify(value)) as T
}
