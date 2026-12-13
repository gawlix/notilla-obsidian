// Inbox: Liste der neuen Notizen nach Tagen, Filter und Ziele beim Einsortieren. Ohne Obsidian, damit testbar.
import { fileKeywords } from './write.ts'

export interface InboxNote { path: string; name: string; ctime: number; doc: string }
export type InboxFilter = 'all' | 'untagged' | 'attachments'
export interface InboxRow { path: string; name: string; text: string; when: string; attachment: boolean; tagged: boolean }
export type InboxGroupName = 'Heute' | 'Gestern' | 'Diese Woche' | 'Älter'
export interface InboxGroup { name: InboxGroupName; rows: InboxRow[] }

const nfc = (s: string): string => s.normalize('NFC')
const trimSlashes = (s: string): string => nfc(s.trim()).replace(/^\/+|\/+$/g, '')

/** Markdown-Datei direkt im Inbox-Ordner (nicht in Unterordnern). */
export function isInboxNote(path: string, folder: string): boolean {
  const f = trimSlashes(folder)
  if (f === '') return false
  const p = nfc(path)
  if (!p.startsWith(f + '/') || !p.toLowerCase().endsWith('.md')) return false
  return !p.slice(f.length + 1).includes('/')
}

function bodyOf(doc: string): string {
  const m = /^---\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/.exec(doc)
  return m ? doc.slice(m[0].length) : doc
}

/** Erste echte Textzeile, ohne Markdown-Zeichen, höchstens 140 Zeichen. */
export function firstLine(doc: string): string {
  for (const raw of bodyOf(doc).split(/\r?\n/)) {
    const line = raw.trim()
    if (line === '' || /^#{1,6}(\s|$)/.test(line)) continue
    const text = line
      .replace(/!?\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
      .replace(/!?\[\[([^\]]*)\]\]/g, '$1')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^>\s*/, '')
      .replace(/^[-*+]\s+(\[.\]\s+)?/, '')
      .replace(/\*\*|__|`/g, '')
      .replace(/(^|\s)[*_]|[*_](?=\s|$)/g, '$1')
      .trim()
    if (text !== '') return text.slice(0, 140)
  }
  return ''
}

/** Bild oder Datei eingebettet; eingebettete Notizen ohne Endung zählen nicht. */
export function hasAttachment(doc: string): boolean {
  if (/!\[\[[^\]|#]+\.(?!md\b)[a-z][a-z0-9]{1,4}(?:[|#][^\]]*)?\]\]/i.test(doc)) return true
  return /!\[[^\]]*\]\([^)]+\)/.test(doc)
}

export function isTagged(doc: string): boolean {
  return fileKeywords(doc).length > 0
}

const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const
const pad = (n: number): string => String(n).padStart(2, '0')

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

function dayShift(base: number, days: number): number {
  const d = new Date(base)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime()
}

function place(ctime: number, now: Date): { group: InboxGroupName; when: string } {
  const today = startOfDay(now)
  const yesterday = dayShift(today, -1)
  const weekStart = dayShift(yesterday, -7)
  const d = new Date(ctime)
  if (ctime >= today) return { group: 'Heute', when: `${pad(d.getHours())}:${pad(d.getMinutes())}` }
  if (ctime >= yesterday) return { group: 'Gestern', when: 'Gestern' }
  if (ctime >= weekStart) return { group: 'Diese Woche', when: DAYS[d.getDay()] ?? '' }
  return { group: 'Älter', when: `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.` }
}

const ORDER: readonly InboxGroupName[] = ['Heute', 'Gestern', 'Diese Woche', 'Älter']

export function buildInbox(notes: readonly InboxNote[], now: Date, filter: InboxFilter): { groups: InboxGroup[]; counts: Record<InboxFilter, number> } {
  const counts: Record<InboxFilter, number> = { all: 0, untagged: 0, attachments: 0 }
  const byGroup = new Map<InboxGroupName, { row: InboxRow; ctime: number }[]>()
  for (const n of notes) {
    const tagged = isTagged(n.doc)
    const attachment = hasAttachment(n.doc)
    counts.all++
    if (!tagged) counts.untagged++
    if (attachment) counts.attachments++
    if (filter === 'untagged' && tagged) continue
    if (filter === 'attachments' && !attachment) continue
    const { group, when } = place(n.ctime, now)
    const list = byGroup.get(group) ?? []
    list.push({ row: { path: n.path, name: n.name, text: firstLine(n.doc), when, attachment, tagged }, ctime: n.ctime })
    byGroup.set(group, list)
  }
  const groups: InboxGroup[] = []
  for (const name of ORDER) {
    const list = byGroup.get(name)
    if (list && list.length > 0) groups.push({ name, rows: list.sort((a, b) => b.ctime - a.ctime).map((x) => x.row) })
  }
  return { groups, counts }
}

/** Zuletzt benutzte Zielordner: vorne einfügen, ohne Doppel, höchstens 5. */
export function pushRecent(list: readonly string[], folder: string): string[] {
  const f = nfc(folder)
  return [f, ...list.filter((x) => nfc(x) !== f)].slice(0, 5)
}

/** Zielpfad einer Datei in einem Ordner; leerer Ordner = Tresor-Wurzel. Echte Schreibweise (NFD bleibt NFD). */
export function targetPath(file: string, folder: string): string {
  const name = file.split('/').pop() ?? ''
  const f = folder.trim().replace(/^\/+|\/+$/g, '')
  return f === '' ? name : `${f}/${name}`
}
