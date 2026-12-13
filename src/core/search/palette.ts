// Zeilen der Suchpalette wie Notilla (AppModel+SearchPalette.swift), ohne Obsidian: die Quelle liefert Notizen,
// Treffer, Stichworte, Ordner, Aufgaben und Anhänge.
import { fold, significant, tokenize } from './text.ts'

export type Scope = 'notes' | 'text' | 'keywords' | 'folders' | 'tasks' | 'attachments'

export const SCOPES: readonly { id: Scope; label: string; icon: string }[] = [
  { id: 'notes', label: 'Notizen', icon: 'file-text' },
  { id: 'text', label: 'Im Text', icon: 'type' },
  { id: 'keywords', label: 'Stichworte', icon: 'layers' },
  { id: 'folders', label: 'Ordner', icon: 'folder' },
  { id: 'tasks', label: 'Aufgaben', icon: 'square-check' },
  { id: 'attachments', label: 'Anhänge', icon: 'paperclip' },
]

export type TaskLine = { path: string; line: number; text: string; done: boolean }

export type Row =
  | { kind: 'recent'; query: string }
  | { kind: 'note'; path: string }
  | { kind: 'hit'; path: string }
  | { kind: 'keyword'; name: string; count: number }
  | { kind: 'folder'; path: string }
  | ({ kind: 'task' } & TaskLine)
  | { kind: 'attachment'; path: string }
  | { kind: 'create'; title: string }

export type Section = { title?: string; rows: Row[] }

export interface PaletteSource {
  now: number
  recentSearches: readonly string[]
  /** `key`/`words`: vorab gefalteter Titel und seine Wörter (spart Arbeit bei jeder Taste). */
  notes: readonly { path: string; title: string; mtime: number; key?: string; words?: readonly string[] }[]
  /** Volltext-Treffer (Pfade), beste zuerst. */
  fullText: (q: string) => readonly string[]
  /** Notizen mit genau dieser Wortfolge in Titel oder Text, beste zuerst (für Sätze ab 3 Wörtern). */
  phraseHits?: (q: string) => readonly string[]
  /** Einstellung: ab so vielen Wörtern Satzsuche (0 = aus); Standard SENTENCE_WORDS. */
  sentenceWords?: number
  /** Einstellung: Füllwörter beim Titel-Vergleich übergehen (Standard an). */
  stopwords?: boolean
  /** „Im Text“-Treffer (Pfade), neueste zuerst, alle. */
  textHits: (q: string) => readonly string[]
  keywords: readonly { name: string; count: number }[]
  folders: readonly string[]
  tasks: readonly TaskLine[]
  attachments: readonly string[]
}

const ENTITY_LIMIT = 3
const RECENT_LIMIT = 12
const LIST_LIMIT = 40
const SIMILAR_LIMIT = 5

const baseName = (p: string) => p.slice(p.lastIndexOf('/') + 1)

/** Anfang vor Enthalten, sonst in der gegebenen Reihenfolge; leer: alle. */
function matching<T>(items: readonly T[], q: string, name: (t: T) => string): T[] {
  const f = fold(q.trim())
  if (f === '') return items.slice(0, LIST_LIMIT)
  const folded = items.map((i) => [i, fold(name(i))] as const)
  return [...folded.filter(([, n]) => n.startsWith(f)), ...folded.filter(([, n]) => !n.startsWith(f) && n.includes(f))]
    .map(([i]) => i)
    .slice(0, LIST_LIMIT)
}

/** Titel trifft: enthält die Eingabe, oder jedes Wort der Eingabe ist Anfang eines Titelworts. */
function titleMatches(n: PaletteSource['notes'][number], fq: string, terms: readonly string[]): boolean {
  const ft = n.key ?? fold(n.title)
  if (ft.includes(fq)) return true
  const words = n.words ?? tokenize(n.title)
  return terms.length > 0 && terms.every((t) => words.some((w) => w.startsWith(t)))
}

function recentNotes(src: PaletteSource, out: Section[]): void {
  const day = new Date(src.now)
  day.setHours(0, 0, 0, 0)
  const newest = [...src.notes].sort((a, b) => b.mtime - a.mtime).slice(0, RECENT_LIMIT)
  add(out, 'Heute', newest.filter((n) => n.mtime >= day.getTime()).map((n) => ({ kind: 'note', path: n.path })))
  add(out, 'Älter', newest.filter((n) => n.mtime < day.getTime()).map((n) => ({ kind: 'note', path: n.path })))
}

function add(out: Section[], title: string | undefined, rows: Row[]): void {
  if (rows.length > 0) out.push(title === undefined ? { rows } : { title, rows })
}

function noteRows(q: string, src: PaletteSource): Row[] {
  const fq = fold(q)
  const terms = significant(tokenize(q), src.stopwords ?? true)
  const keyOf = (n: PaletteSource['notes'][number]) => n.key ?? fold(n.title)
  const titles = src.notes.filter((n) => titleMatches(n, fq, terms)).sort((a, b) => b.mtime - a.mtime)
  const hits = src.fullText(q)
  const hitSet = new Set(hits)
  const seen = new Set<string>()
  const rows: Row[] = []
  const push = (path: string) => {
    if (seen.has(path)) return
    seen.add(path)
    rows.push({ kind: hitSet.has(path) ? 'hit' : 'note', path })
  }
  titles.filter((n) => keyOf(n) === fq).forEach((n) => push(n.path))
  titles.filter((n) => keyOf(n).startsWith(fq)).forEach((n) => push(n.path))
  hits.forEach(push)
  titles.forEach((n) => push(n.path))
  return rows.slice(0, LIST_LIMIT)
}

/** Ab so vielen Wörtern gilt die Eingabe als Satz: genaue Wortfolge zuerst, sonst „Neue Notiz“ oben. */
export const SENTENCE_WORDS = 3

/** `full`: der Volltext ist schon gerechnet (vorher ist offen, ob es die Wortfolge gibt). */
export function paletteSections(text: string, scope: Scope | null, src: PaletteSource, full = true): Section[] {
  const q = text.trim()
  const out: Section[] = []
  const keywordRows = (s: string): Row[] =>
    matching(src.keywords, s.replace(/^#+/, ''), (k) => k.name).map((k) => ({ kind: 'keyword', name: k.name, count: k.count }))
  const folderRows = (s: string): Row[] => matching(src.folders, s, baseName).map((path) => ({ kind: 'folder', path }))
  const taskRows = (s: string): Row[] => matching(src.tasks, s, (t) => t.text).map((t) => ({ kind: 'task', ...t }))
  const attachmentRows = (s: string): Row[] => matching(src.attachments, s, baseName).map((path) => ({ kind: 'attachment', path }))

  if (q === '') {
    switch (scope) {
      case null:
        add(out, 'Letzte Suchanfragen', src.recentSearches.map((query) => ({ kind: 'recent', query })))
        recentNotes(src, out)
        break
      case 'notes': recentNotes(src, out); break
      case 'text': break
      case 'keywords': add(out, 'Stichworte', keywordRows('')); break
      case 'folders': add(out, 'Ordner', folderRows('')); break
      case 'tasks': add(out, 'Aufgaben', taskRows('')); break
      case 'attachments': add(out, 'Anhänge', attachmentRows('')); break
    }
    return out
  }
  const fq0 = fold(q)
  const exactTitle = src.notes.some((n) => (n.key ?? fold(n.title)) === fq0)
  const sentence = src.sentenceWords ?? SENTENCE_WORDS
  if (full && sentence > 0 && (scope === null || scope === 'notes') && tokenize(q).length >= sentence) {
    const phrase = src.phraseHits?.(q) ?? []
    const others = noteRows(q, src).filter((r) => !('path' in r && phrase.includes(r.path)))
    if (phrase.length > 0 || exactTitle) {
      // Nur die Notizen mit genau diesem Satz (bzw. diesem Titel), keine übrigen Treffer
      const titled = src.notes.filter((n) => (n.key ?? fold(n.title)) === fq0 && !phrase.includes(n.path)).map((n): Row => ({ kind: 'note', path: n.path }))
      add(out, 'Notizen', [...titled, ...phrase.map((path): Row => ({ kind: 'hit', path }))].slice(0, LIST_LIMIT))
      if (!exactTitle) out.push({ rows: [{ kind: 'create', title: q }] })
      return out
    }
    out.push({ rows: [{ kind: 'create', title: q }] })
    if (scope === null) {
      add(out, 'Stichworte', keywordRows(q).slice(0, ENTITY_LIMIT))
      add(out, 'Ordner', folderRows(q).slice(0, ENTITY_LIMIT))
    }
    add(out, 'Ähnliche Notizen', others.slice(0, SIMILAR_LIMIT))
    return out
  }
  switch (scope) {
    case null:
      add(out, 'Stichworte', keywordRows(q).slice(0, ENTITY_LIMIT))
      add(out, 'Ordner', folderRows(q).slice(0, ENTITY_LIMIT))
      add(out, 'Notizen', noteRows(q, src))
      break
    case 'notes': add(out, 'Notizen', noteRows(q, src)); break
    case 'text': {
      const all = src.textHits(q)
      add(out, `${all.length} Treffer im Text`, all.slice(0, LIST_LIMIT).map((path) => ({ kind: 'hit', path })))
      break
    }
    case 'keywords': add(out, undefined, keywordRows(q)); break
    case 'folders': add(out, undefined, folderRows(q)); break
    case 'tasks': add(out, undefined, taskRows(q)); break
    case 'attachments': add(out, undefined, attachmentRows(q)); break
  }
  if ((scope === null || scope === 'notes') && !exactTitle) out.push({ rows: [{ kind: 'create', title: q }] })
  return out
}

/** Vorgewählte Zeile: die erste Notiz bzw. Zeile, die keine Suchanfrage, kein Stichwort und kein Ordner ist. */
export function defaultSelection(sections: readonly Section[]): number {
  const i = sections.flatMap((s) => s.rows).findIndex((r) => r.kind !== 'recent' && r.kind !== 'keyword' && r.kind !== 'folder')
  return i === -1 ? 0 : i
}
