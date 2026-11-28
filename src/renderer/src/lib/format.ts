export function explainError(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : fallback
  return message.replace(/^Error invoking remote method '[^']+':\s*/, '')
}

export function formatDownloads(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`
  return String(count)
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function releaseLabel(releaseType: number): string {
  if (releaseType === 2) return 'Beta'
  if (releaseType === 3) return 'Alpha'
  return 'Release'
}
