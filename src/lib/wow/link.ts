export type LinkedInstall = {
  id: number
  folderName: string
  folders: string[]
  curseProjectId: number | null
  curseFileId: number | null
}

export type InstallLink = {
  kept: LinkedInstall | null
  curseProjectId: number | null
  curseFileId: number | null
  dropIds: number[]
}

// A rescan can rename the primary folder when modules are grouped. The CurseForge
// id stays with whichever saved row already covers one of those folders.
export function findInstallLink(
  addon: {
    folderName: string
    folders: string[]
    curseProjectId: number | null
    curseFileId: number | null
  },
  existing: LinkedInstall[],
): InstallLink {
  const names = new Set(
    [addon.folderName, ...addon.folders].map(name => name.toLowerCase()),
  )
  const overlaps = existing.filter(row =>
    [row.folderName, ...row.folders].some(name =>
      names.has(name.toLowerCase()),
    ),
  )
  const linked = overlaps.find(row => row.curseProjectId != null) ?? null
  const kept =
    overlaps.find(
      row => row.folderName.toLowerCase() === addon.folderName.toLowerCase(),
    ) ??
    linked ??
    overlaps[0] ??
    null
  return {
    kept,
    curseProjectId: addon.curseProjectId ?? linked?.curseProjectId ?? null,
    curseFileId: addon.curseFileId ?? linked?.curseFileId ?? null,
    dropIds: overlaps
      .filter(row => kept != null && row.id !== kept.id)
      .map(row => row.id),
  }
}
