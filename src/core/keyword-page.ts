// Seite je Stichwort (Notilla: KeywordPage): Chips, Filter, Sortierung, Zählzeile, Vorschau.
import { compareNames, fold, normalizeKey } from './keywords.ts'

export interface PageNote {
  path: string
  title: string
  mtime: number
  /** Alle Stichworte der Notiz, auch das eigene. */
  keywords: string[]
  preview: string
}

export interface NarrowChip { id: string; name: string; count: number }

export type PageSort = 'recent' | 'title' | 'oldest'

export const SORT_LABELS: Readonly<Record<PageSort, string>> = {
  recent: 'Zuletzt bearbeitet ↓', title: 'Titel A → Z', oldest: 'Älteste zuerst ↑',
}

export function narrowChips(name: string, notes: readonly Pick<PageNote, 'keywords'>[]): NarrowChip[] {
  const own = normalizeKey(name)
  const chips = new Map<string, NarrowChip>()
  for (const n of notes) {
    const seen = new Set<string>()
    for (const k of n.keywords) {
      const id = normalizeKey(k)
      if (id === own || seen.has(id)) continue
      seen.add(id)
      const c = chips.get(id)
      if (c) c.count++
      else chips.set(id, { id, name: k.normalize('NFC'), count: 1 })
    }
  }
  return [...chips.values()].sort((a, b) => b.count - a.count || compareNames(a.name, b.name))
}

export function filterNotes<T extends PageNote>(notes: readonly T[], active: readonly string[], query: string): T[] {
  const q = fold(query.trim())
  return notes.filter((n) => {
    const ids = new Set(n.keywords.map(normalizeKey))
    if (!active.every((id) => ids.has(id))) return false
    if (q === '') return true
    return [n.title, n.preview, ...n.keywords].some((s) => fold(s).includes(q))
  })
}

export function sortNotes<T extends Pick<PageNote, 'title' | 'mtime'>>(notes: readonly T[], sort: PageSort): T[] {
  const byTitle = (a: T, b: T) => compareNames(a.title, b.title)
  const list = [...notes]
  if (sort === 'title') return list.sort(byTitle)
  if (sort === 'recent') return list.sort((a, b) => b.mtime - a.mtime || byTitle(a, b))
  return list.sort((a, b) => a.mtime - b.mtime || byTitle(a, b))
}

export function countLine(shown: number, total: number, active: readonly string[], name: string): string {
  const base = `${shown} von ${total} ${total === 1 ? 'Notiz' : 'Notizen'}`
  if (active.length === 0) return base
  const names = [name, ...active]
  return `${base} · ${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`
}

export function headLine(n: number): string {
  return n === 1 ? '1 Notiz, die dieses Stichwort trägt' : `${n} Notizen, die dieses Stichwort tragen`
}

export function stripFrontmatter(doc: string): string {
  if (!doc.startsWith('---')) return doc
  const m = /^---\r?\n[\s\S]*?\r?\n(---|\.\.\.)[ \t]*(\r?\n|$)/.exec(doc)
  return m ? doc.slice(m[0].length) : doc
}

export function inline(s: string): string {
  return s
    .replace(/!\[\[[^\]]*\]\]/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]#|]*)(#[^\]]*)?\]\]/g, (_m, t: string, h: string | undefined) => t || (h ?? '').slice(1))
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|~~|==)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])[*_]([^*_\s][^*_]*?)[*_](?=[^\w*]|$)/g, '$1$2')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Vorschau in einer Zeile: ohne Frontmatter, Codeblöcke und Markdown-Zeichen; erste Überschrift gleich Titel fällt weg. */
export function previewText(doc: string, title: string, max = 145): string {
  const out: string[] = []
  let fence: string | null = null
  let first = true
  let length = 0
  for (const raw of stripFrontmatter(doc).split(/\r?\n/)) {
    const line = raw.trim()
    const f = /^(```+|~~~+)/.exec(line)
    if (fence !== null) { if (f && line.startsWith(fence)) fence = null; continue }
    if (f) { fence = f[1] ?? '```'; continue }
    if (line === '' || /^(---+|\*\*\*+|___+)$/.test(line) || /^%%/.test(line)) continue
    const heading = /^#{1,6}\s+/.test(line)
    let text = line.replace(/^#{1,6}\s+/, '').replace(/^>\s?/, '').replace(/^([-*+]|\d+[.)])\s+(\[.\]\s+)?/, '')
    if (line.startsWith('|')) {
      if (/^\|[\s:|-]+\|?$/.test(line)) continue
      text = text.replace(/\|/g, ' ')
    }
    text = inline(text)
    if (first) {
      first = false
      if (heading && normalizeKey(text) === normalizeKey(title)) continue
    }
    if (text === '') continue
    out.push(text)
    length += text.length + 1
    if (length > max) break
  }
  const one = out.join(' ')
  return one.length > max ? one.slice(0, max).trimEnd() + '…' : one
}
