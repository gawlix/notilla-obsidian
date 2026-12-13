// Angepinnte Einträge der Seitenleiste: feste Bereiche oder `folder:<Pfad>`.

export const PIN_KINDS = ['inbox', 'literature', 'keywords', 'projects', 'tasks', 'attachments', 'graph', 'canvas', 'bookmarks'] as const
export type PinKind = typeof PIN_KINDS[number]

export const FOLDER_PREFIX = 'folder:'

const kinds = new Set<string>(PIN_KINDS)

/** Bekannter Bereich oder Ordner mit nicht leerem Pfad. */
export function isPinId(id: string): boolean {
  if (kinds.has(id)) return true
  return id.startsWith(FOLDER_PREFIX) && id.slice(FOLDER_PREFIX.length).trim() !== ''
}

const LABELS: Record<PinKind, string> = {
  inbox: 'Inbox',
  literature: 'Literatur',
  keywords: 'Stichworte',
  projects: 'Projekte',
  tasks: 'Aufgaben',
  attachments: 'Anhänge',
  graph: 'Graph',
  canvas: 'Canvas',
  bookmarks: 'Lesezeichen',
}

const ICONS: Record<PinKind, string> = {
  inbox: 'inbox',
  literature: 'library',
  keywords: 'tags',
  projects: 'folder-kanban',
  tasks: 'square-check',
  attachments: 'paperclip',
  graph: 'git-fork',
  canvas: 'layout-dashboard',
  bookmarks: 'bookmark',
}

/** Ordnerpfad eines Ordner-Pins, sonst null. */
export function pinFolder(id: string): string | null {
  return id.startsWith(FOLDER_PREFIX) ? id.slice(FOLDER_PREFIX.length) : null
}

export function pinLabel(id: string): string {
  const folder = pinFolder(id)
  if (folder !== null) return folder.split('/').pop() ?? folder
  return LABELS[id as PinKind] ?? id
}

export function pinIcon(id: string): string {
  return pinFolder(id) !== null ? 'folder' : ICONS[id as PinKind] ?? 'circle'
}

/** Feste Bereiche, die nicht angepinnt sind (Inhalt von „Mehr“). */
export function morePins(pins: readonly string[], literatureOn: boolean, inboxOn = false): string[] {
  return PIN_KINDS.filter((k) => !pins.includes(k) && (literatureOn || k !== 'literature') && (inboxOn || k !== 'inbox'))
}

/** Pins, die gerade gezeigt werden: ohne fehlende Ordner und ohne Literatur, wenn sie aus ist. */
export function visiblePins(pins: readonly string[], literatureOn: boolean, folderExists: (path: string) => boolean, inboxOn = false): string[] {
  return pins.filter((id) => {
    if (id === 'literature') return literatureOn
    if (id === 'inbox') return inboxOn
    const folder = pinFolder(id)
    return folder === null || folderExists(folder)
  })
}

/** Inbox vorne in die Symbolreihe, wenn sie noch fehlt. */
export function withInboxPin(pins: readonly string[]): string[] {
  return pins.includes('inbox') ? [...pins] : ['inbox', ...pins]
}

export function addPin(pins: readonly string[], id: string): string[] {
  const n = id.normalize('NFC')
  return pins.includes(n) ? [...pins] : [...pins, n]
}

export function removePin(pins: readonly string[], id: string): string[] {
  const n = id.normalize('NFC')
  return pins.filter((p) => p !== n)
}

export function movePin(pins: readonly string[], from: number, to: number): string[] {
  const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i < pins.length
  if (!inRange(from) || !inRange(to) || from === to) return [...pins]
  const next = [...pins]
  const [item] = next.splice(from, 1)
  if (item === undefined) return [...pins]
  next.splice(to, 0, item)
  return next
}

/** Ordner umbenannt: Pins des Ordners und seiner Unterordner folgen. */
export function renamePinFolder(pins: readonly string[], oldPath: string, newPath: string): string[] {
  const o = oldPath.normalize('NFC')
  const n = newPath.normalize('NFC')
  return pins.map((id) => {
    const folder = pinFolder(id)
    if (folder === null) return id
    if (folder === o) return FOLDER_PREFIX + n
    if (folder.startsWith(o + '/')) return FOLDER_PREFIX + n + folder.slice(o.length)
    return id
  })
}

/** Tatsächlicher Pfad eines Ordners zu einem (NFC-)Pin; Ordner können auf der Platte NFD heißen. */
export function folderPath(pinned: string, folders: readonly string[]): string | null {
  const want = pinned.normalize('NFC')
  return folders.find((f) => f === pinned) ?? folders.find((f) => f.normalize('NFC') === want) ?? null
}
