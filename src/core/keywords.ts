// Stichworte wie in Notilla (AppModel+Keywords.swift, KeywordProperty.swift, Literature.keywordName).
// Reine Logik ohne Obsidian, damit sie mit node --test geprüft werden kann.

export type ColorId = 'indigo' | 'blue' | 'teal' | 'green' | 'yellow' | 'orange' | 'red' | 'pink'

export const PALETTE: Readonly<Record<ColorId, string>> = {
  indigo: '#6E7DFF', blue: '#3B8FF5', teal: '#29B3B3', green: '#40B866',
  yellow: '#EDBA29', orange: '#F58533', red: '#EB4D4D', pink: '#E65CA8',
}

export const COLOR_NAMES: Readonly<Record<ColorId, string>> = {
  indigo: 'Indigo', blue: 'Blau', teal: 'Türkis', green: 'Grün', yellow: 'Gelb', orange: 'Orange', red: 'Rot', pink: 'Pink',
}

export function isColorId(v: unknown): v is ColorId {
  return typeof v === 'string' && Object.hasOwn(PALETTE, v)
}

export interface NoteMeta {
  path: string
  frontmatter: Record<string, unknown> | undefined
  mtime: number
}

export interface KeywordEntry {
  /** normalizeKey(name) */
  id: string
  /** häufigste Schreibweise im Vault */
  name: string
  /** Notizen mit diesem Stichwort, nach Pfad sortiert */
  paths: string[]
}

/** Eigenschaft, unter der das Plugin Stichworte schreibt. Gelesen werden auch die alten Namen aus Notilla. */
export const KEYWORD_KEY = 'stichworte'
/** Alle Stichwort-Schlüssel in Lese-Reihenfolge: neu, Notilla, ganz alt. */
export const KEYWORD_KEYS: readonly string[] = Object.freeze([KEYWORD_KEY, 'schlagwörter'])
export const LITERATURE_FOLDER = 'Literatur/'

export function normalizeKey(s: string): string {
  return s.normalize('NFC').toLowerCase().trim()
}

/** Ohne Groß/klein und Akzente (NoteListQuery.fold). */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function keyOf(k: string): string {
  return k.trim().normalize('NFC').toLowerCase()
}

/** Name aus einem Wert in `stichworte:`; alte Verknüpfungen `[[Ordner/Ziel#Abschnitt|Anzeige]]` ergeben den Namen. */
export function keywordName(raw: unknown): string | null {
  let s: string
  if (typeof raw === 'string') s = raw
  else if (typeof raw === 'number' && Number.isFinite(raw)) s = String(raw)
  else return null
  s = s.trim()
  const link = /^\[\[(.*)\]\]$/.exec(s)
  if (link) {
    const inner = link[1] ?? ''
    const bar = inner.indexOf('|')
    if (bar >= 0) s = inner.slice(bar + 1)
    else {
      const target = inner.split('#')[0] ?? ''
      s = target.split('/').pop() ?? ''
    }
    s = s.trim()
  }
  return s === '' ? null : s
}

function valuesOf(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [v]
}

/** Stichworte einer Notiz in Datei-Reihenfolge: erst `stichworte`, dann `schlagwörter`, ohne Doppel (`maps` zählt nicht, Oscar 10.12.). */
export function keywordsOf(fm: Record<string, unknown> | undefined): string[] {
  if (!fm) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const wanted of KEYWORD_KEYS) {
    for (const [k, v] of Object.entries(fm)) {
      if (keyOf(k) !== wanted) continue
      for (const raw of valuesOf(v)) {
        const name = keywordName(raw)
        if (name === null) continue
        const id = normalizeKey(name)
        if (seen.has(id)) continue
        seen.add(id)
        out.push(name)
      }
    }
  }
  return out
}

export function compareNames(a: string, b: string): number {
  return a.localeCompare(b, 'de', { numeric: true, sensitivity: 'base' })
}

export function buildEntries(notes: readonly NoteMeta[], extraNames: readonly string[]): KeywordEntry[] {
  const paths = new Map<string, Set<string>>()
  const spellings = new Map<string, Map<string, number>>()
  for (const n of notes) {
    for (const name of keywordsOf(n.frontmatter)) {
      const id = normalizeKey(name)
      let p = paths.get(id)
      if (!p) { p = new Set(); paths.set(id, p) }
      p.add(n.path)
      let sp = spellings.get(id)
      if (!sp) { sp = new Map(); spellings.set(id, sp) }
      const nfc = name.normalize('NFC')
      sp.set(nfc, (sp.get(nfc) ?? 0) + 1)
    }
  }
  const entries: KeywordEntry[] = []
  for (const [id, set] of paths) {
    let best = ''
    let bestN = -1
    for (const [name, n] of spellings.get(id) ?? []) {
      if (n > bestN || (n === bestN && name < best)) { best = name; bestN = n }
    }
    entries.push({ id, name: best, paths: [...set].sort() })
  }
  for (const raw of extraNames) {
    const name = keywordName(raw)
    if (name === null) continue
    const id = normalizeKey(name)
    if (paths.has(id) || entries.some((e) => e.id === id)) continue
    entries.push({ id, name: name.normalize('NFC'), paths: [] })
  }
  return entries.sort((a, b) => compareNames(a.name, b.name))
}

let literature = LITERATURE_FOLDER

/** Ordner der Werke (Einstellung „Literatur-Ordner“), ohne Schrägstrich am Ende. */
export function setLiteratureFolder(folder: string): void {
  const f = folder.normalize('NFC').trim().replace(/\/+$/, '')
  literature = f === '' ? LITERATURE_FOLDER : f + '/'
}

export function isWork(path: string): boolean {
  return path.normalize('NFC').startsWith(literature) && path.toLowerCase().endsWith('.md')
}

/** Erster Buchstabe ohne Akzent, groß; Ziffern und Zeichen unter „#“. */
export function letterOf(name: string): string {
  const first = [...name.trim()][0]
  if (first === undefined) return '#'
  const base = (first.normalize('NFD').replace(/\p{M}/gu, '')[0] ?? first).toUpperCase()
  return /\p{L}/u.test(base) ? base : '#'
}

export interface KeywordGroup { letter: string; entries: KeywordEntry[] }

export function groupEntries(entries: readonly KeywordEntry[], query: string): KeywordGroup[] {
  const q = fold(query.trim())
  const order: string[] = []
  const byLetter = new Map<string, KeywordEntry[]>()
  for (const e of entries) {
    if (q !== '' && !fold(e.name).includes(q)) continue
    const l = letterOf(e.name)
    let list = byLetter.get(l)
    if (!list) { list = []; byLetter.set(l, list); order.push(l) }
    list.push(e)
  }
  const letters = [...order.filter((l) => l !== '#'), ...order.filter((l) => l === '#')]
  return letters.map((letter) => ({ letter, entries: byLetter.get(letter) ?? [] }))
}

export interface RailLetter { letter: string; enabled: boolean }

const AZ = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i))

export function rail(all: readonly KeywordGroup[], shown: readonly KeywordGroup[]): RailLetter[] {
  const extra = all.map((g) => g.letter).filter((l) => l !== '#' && !AZ.includes(l))
  const letters = [...AZ, ...extra, ...(all.some((g) => g.letter === '#') ? ['#'] : [])]
  const present = new Set(shown.map((g) => g.letter))
  return letters.map((letter) => ({ letter, enabled: present.has(letter) }))
}
