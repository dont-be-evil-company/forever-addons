export type ParentMember = {
  folderName: string
  title: string
  partOf: string | null
  category: string | null
  dependencies: string[]
  optionalDependencies: string[]
  curseProjectId: number | null
  curseFileId: number | null
}

export type ParentGroup<T extends ParentMember> = {
  primary: T
  title: string
  folders: string[]
  members: T[]
}

// WowAce ships shared libraries with X-Part-Of: Libraries. Those folders belong
// to another addon, so they are not their own row in My Addons.
export function isBundledLibrary(member: ParentMember): boolean {
  const partOf = normalize(member.partOf)
  if (partOf === 'libraries') return true
  if (partOf) return false
  if (normalize(member.category) === 'library') return true
  const title = member.title.toLowerCase()
  return title.startsWith('lib:') || title.includes('(lib)')
}

export function groupParentAddons<T extends ParentMember>(
  members: T[],
): ParentGroup<T>[] {
  const parent = members.map((_, index) => index)
  const find = (index: number): number => {
    let root = index
    while (parent[root] !== root) root = parent[root]
    let cursor = index
    while (parent[cursor] !== root) {
      const next = parent[cursor]
      parent[cursor] = root
      cursor = next
    }
    return root
  }
  const union = (left: number, right: number) => {
    const leftRoot = find(left)
    const rightRoot = find(right)
    if (leftRoot !== rightRoot) parent[rightRoot] = leftRoot
  }

  const byProject = new Map<number, number>()
  const byPart = new Map<string, number>()
  members.forEach((member, index) => {
    if (member.curseProjectId != null) {
      const previous = byProject.get(member.curseProjectId)
      if (previous == null) byProject.set(member.curseProjectId, index)
      else union(previous, index)
    }
    if (isBundledLibrary(member)) return
    const partOf = normalize(member.partOf)
    if (!partOf) return
    const previous = byPart.get(partOf)
    if (previous == null) byPart.set(partOf, index)
    else union(previous, index)
  })

  const byFolder = new Map(
    members.map((member, index) => [normalize(member.folderName), index]),
  )
  members.forEach((member, index) => {
    if (isBundledLibrary(member)) return
    for (const dependency of member.dependencies) {
      const dependencyIndex = byFolder.get(normalize(dependency))
      if (dependencyIndex == null || dependencyIndex === index) continue
      if (isBundledLibrary(members[dependencyIndex])) continue
      union(dependencyIndex, index)
    }
  })

  const groups = new Map<number, T[]>()
  members.forEach((member, index) => {
    const root = find(index)
    const list = groups.get(root) ?? []
    list.push(member)
    groups.set(root, list)
  })

  const grouped: ParentGroup<T>[] = []
  for (const list of groups.values()) {
    const addons = list.filter(member => !isBundledLibrary(member))
    if (addons.length === 0) continue
    const primary = pickPrimary(addons, list)
    grouped.push({
      primary,
      title: sharedPartOf(addons) ?? primary.title,
      folders: [...new Set(list.map(member => member.folderName))].sort(
        (a, b) => a.localeCompare(b),
      ),
      members: list,
    })
  }
  grouped.sort(
    (a, b) =>
      a.title.localeCompare(b.title) ||
      a.primary.folderName.localeCompare(b.primary.folderName),
  )
  return grouped
}

function pickPrimary<T extends ParentMember>(candidates: T[], list: T[]): T {
  const votes = new Map<string, number>()
  for (const member of list) {
    for (const dependency of member.dependencies) {
      const key = normalize(dependency)
      votes.set(key, (votes.get(key) ?? 0) + 1)
    }
  }
  return [...candidates].sort((a, b) => {
    const vote =
      (votes.get(normalize(b.folderName)) ?? 0) -
      (votes.get(normalize(a.folderName)) ?? 0)
    if (vote !== 0) return vote
    const file = Number(b.curseFileId != null) - Number(a.curseFileId != null)
    if (file !== 0) return file
    const core = Number(/core/i.test(b.title)) - Number(/core/i.test(a.title))
    if (core !== 0) return core
    const length = a.folderName.length - b.folderName.length
    if (length !== 0) return length
    return a.folderName.localeCompare(b.folderName)
  })[0]
}

function sharedPartOf(members: ParentMember[]): string | null {
  const names = members
    .map(member => member.partOf?.trim())
    .filter((name): name is string => !!name && normalize(name) !== 'libraries')
  if (names.length === 0) return null
  const first = normalize(names[0])
  if (!names.every(name => normalize(name) === first)) return null
  return names[0]
}

function normalize(value: string | null | undefined): string {
  return value?.trim().toLowerCase() ?? ''
}
