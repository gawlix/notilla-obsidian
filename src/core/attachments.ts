// Anhänge-Seite ohne Obsidian: was ein Anhang ist, wie er aussieht, Suche und Sortierung (Notilla: AttachmentsArea).
import { isExcluded, type AttachSort } from './data.ts'

export interface AttachmentRow {
  path: string
  name: string
  ext: string
  mtime: number
  size: number
  /** Pfade der Notizen und Werke, die den Anhang benutzen. */
  usedIn: string[]
}

const NOT_ATTACHMENTS = new Set(['md', 'base', 'canvas'])

/** Jede Datei außer Notizen, Bases und Leinwänden, ohne `.obsidian/` und ohne ausgeschlossene Ordner. */
export function isAttachment(path: string, ext: string, exclude: readonly string[]): boolean {
  if (NOT_ATTACHMENTS.has(ext.toLowerCase())) return false
  if (path.startsWith('.obsidian/')) return false
  return !isExcluded(path, exclude)
}

export type LookIcon = 'file-pdf' | 'file-image' | 'file-csv' | 'file-doc' | 'file-text' | 'file-zip' | 'file-audio' | 'file-video' | 'file'

const BY_EXT: Record<string, LookIcon> = {}
const group = (icon: LookIcon, exts: string) => { for (const e of exts.split(' ')) BY_EXT[e] = icon }
group('file-pdf', 'pdf')
group('file-image', 'png jpg jpeg gif webp heic svg')
group('file-csv', 'csv xls xlsx numbers')
group('file-doc', 'doc docx pages rtf')
group('file-text', 'txt md')
group('file-zip', 'zip gz tar rar 7z')
group('file-audio', 'mp3 m4a wav aiff aac')
group('file-video', 'mp4 mov m4v avi mkv')

const COLORS: Partial<Record<LookIcon, string>> = {
  'file-pdf': '#E5484D',
  'file-image': '#3B82F6',
  'file-csv': '#22A06B',
  'file-doc': '#6D7CFF',
}

/** Notillas Symbolnamen → Lucide (Obsidian). */
export const LOOK_TO_LUCIDE: Readonly<Record<LookIcon, string>> = Object.freeze({
  'file-pdf': 'file-text',
  'file-image': 'file-image',
  'file-csv': 'file-spreadsheet',
  'file-doc': 'file-type',
  'file-text': 'file-text',
  'file-zip': 'file-archive',
  'file-audio': 'file-audio',
  'file-video': 'file-video',
  'file': 'file',
})

function extOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export function attachmentLook(name: string): { icon: LookIcon; color: string | null; kind: string } {
  const e = extOf(name)
  const icon = BY_EXT[e] ?? 'file'
  const kind = icon === 'file-pdf' ? 'PDF' : icon === 'file-image' ? `Bild (${e.toUpperCase()})` : e === '' ? 'Datei' : `${e.toUpperCase()}-Datei`
  return { icon, color: COLORS[icon] ?? null, kind }
}

const UNITS = ['KB', 'MB', 'GB', 'TB']

/** Größe wie der Finder (Basis 1000), eine Nachkommastelle mit Komma. */
export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${Math.max(0, Math.round(bytes))} B`
  let v = bytes
  let unit = ''
  for (const u of UNITS) {
    v /= 1000
    unit = u
    if (v < 1000) break
  }
  return `${v.toFixed(1).replace('.', ',')} ${unit}`
}

export function formatDate(ms: number): string {
  const d = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

/** „9. Dezember 2026, 14:05“ für die Info im Seitenfeld. */
export function formatDateTime(ms: number): string {
  const d = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`
}

export type PreviewKind = 'image' | 'pdf' | 'none'

/** Was das Seitenfeld als Vorschau zeigen kann. */
export function previewKind(name: string): PreviewKind {
  const icon = attachmentLook(name).icon
  return icon === 'file-image' ? 'image' : icon === 'file-pdf' ? 'pdf' : 'none'
}

const USED_MAX = 8

/** „Verwendet in“: höchstens acht Notizen, der Rest als Zahl („und N weitere“). */
export function usedInShown(paths: readonly string[]): { shown: string[]; more: number } {
  return { shown: paths.slice(0, USED_MAX), more: Math.max(0, paths.length - USED_MAX) }
}

/** Neuer Pfad beim Umbenennen im Seitenfeld: gleicher Ordner, gleiche Endung (wird ergänzt). null = ungültig oder unverändert. */
export function renameTarget(oldPath: string, input: string): string | null {
  const name = input.trim().normalize('NFC').replace(/\.+$/, '')
  if (name === '' || name.startsWith('.') || /[\\/:*?"<>|#^[\]]/.test(name)) return null
  const slash = oldPath.lastIndexOf('/')
  const dir = slash >= 0 ? oldPath.slice(0, slash + 1) : ''
  // Die Endung bleibt immer: ein Punkt im Namen („Bericht v1.2“) ist keine neue Endung
  const oldExt = extOf(oldPath)
  const keeps = oldExt === '' || name.toLowerCase().endsWith(`.${oldExt}`)
  const full = keeps ? name : `${name}.${oldExt}`
  const next = dir + full
  return next === oldPath.normalize('NFC') ? null : next
}

const fold = (s: string) => s.normalize('NFC').toLowerCase()

export function filterRows(rows: readonly AttachmentRow[], query: string): AttachmentRow[] {
  const q = fold(query.trim())
  return q === '' ? [...rows] : rows.filter((r) => fold(r.name).includes(q))
}

const byName = (a: AttachmentRow, b: AttachmentRow) => a.name.normalize('NFC').localeCompare(b.name.normalize('NFC'), 'de')

export function sortRows(rows: readonly AttachmentRow[], sort: AttachSort): AttachmentRow[] {
  const dir = sort.desc ? -1 : 1
  const primary = (a: AttachmentRow, b: AttachmentRow): number => {
    switch (sort.key) {
      case 'date': return a.mtime - b.mtime
      case 'name': return byName(a, b)
      case 'kind': return attachmentLook(a.name).kind.localeCompare(attachmentLook(b.name).kind, 'de')
      case 'size': return a.size - b.size
      case 'used': return a.usedIn.length - b.usedIn.length
    }
  }
  return [...rows].sort((a, b) => (primary(a, b) * dir) || byName(a, b))
}

/** Rückwärtsverzeichnis Ziel → Quellen, einmal je Aufbau statt einmal je Anhang. */
export function backlinkIndex(resolvedLinks: Readonly<Record<string, Readonly<Record<string, number>>>>): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const [source, targets] of Object.entries(resolvedLinks)) {
    for (const target of Object.keys(targets)) {
      const list = out.get(target)
      if (list) list.push(source)
      else out.set(target, [source])
    }
  }
  return out
}

/** Notizen, die auf `path` zeigen, plus Werke mit diesem Cover, ohne Doppel, sortiert. */
export function usersOf(backlinks: ReadonlyMap<string, readonly string[]>, path: string, coverUsers: readonly string[]): string[] {
  const out = new Set<string>(coverUsers)
  for (const source of backlinks.get(path) ?? []) out.add(source)
  return [...out].sort((a, b) => a.localeCompare(b, 'de'))
}

/** Werke je Cover-Datei (Pfad), über Obsidians Link-Auflösung wie im Regal; nicht auflösbare Cover fallen weg. */
export function coverUsers(works: ReadonlyArray<{ path: string; cover: string }>, resolve: (cover: string, from: string) => string | null): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const w of works) {
    if (w.cover === '') continue
    const target = resolve(w.cover, w.path)
    if (target === null) continue
    const list = out.get(target)
    if (list) list.push(w.path)
    else out.set(target, [w.path])
  }
  return out
}

/** Obsidians `trashOption`: nur „local“ heißt .trash im Tresor, alles andere (auch „endgültig“) der Papierkorb des Systems. */
export function trashToSystem(option: unknown): boolean {
  return option !== 'local'
}
