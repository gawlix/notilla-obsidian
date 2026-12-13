// Vorschläge im Feld „Stichwort hinzufügen“ wie in Notilla (NoteBarKeys.swift, AppModel+NoteHead.swift).
import { normalizeKey, type KeywordEntry } from './keywords.ts'

export interface Suggestion { name: string; count: number; isNew: boolean }

export const MIN_CHARS = 3
export const MAX_SUGGESTIONS = 8

function stripHash(s: string): string {
  return s.trim().replace(/^#+/, '').trim()
}

/** Zeichen, die für die Schwelle zählen: ohne führende #, ohne Leerraum. */
export function countedChars(text: string): number {
  return [...text.trim().replace(/^#+/, '').replace(/\s/g, '')].length
}

export function suggest(typed: string, all: readonly KeywordEntry[], own: readonly string[]): Suggestion[] {
  if (countedChars(typed) < MIN_CHARS) return []
  const name = stripHash(typed)
  const q = name.replace(/^\[+|\]+$/g, '').toLowerCase()
  const have = new Set(own.map(normalizeKey))
  const pool = [...all]
    .filter((e) => !have.has(e.id))
    .sort((a, b) => b.paths.length - a.paths.length)
  const lower = (e: KeywordEntry) => e.name.toLowerCase()
  const start = pool.filter((e) => lower(e).startsWith(q))
  const inside = pool.filter((e) => !lower(e).startsWith(q) && lower(e).includes(q))
  const list: Suggestion[] = [...start, ...inside].slice(0, MAX_SUGGESTIONS)
    .map((e) => ({ name: e.name, count: e.paths.length, isNew: false }))
  const exact = list.findIndex((s) => s.name.toLowerCase() === q)
  if (exact >= 0) {
    const [hit] = list.splice(exact, 1)
    return hit ? [hit, ...list] : list
  }
  if (name !== '' && !have.has(normalizeKey(name))) list.push({ name, count: 0, isNew: true })
  return list
}

/** Getippter Text → Stichwort: Schreibweise des Vaults, sonst mit # großer Anfangsbuchstabe, sonst wie getippt. */
export function resolveTyped(typed: string, all: readonly KeywordEntry[]): string | null {
  const t = typed.trim()
  const hadHash = t.startsWith('#')
  const name = stripHash(t)
  if (name === '') return null
  const id = normalizeKey(name)
  const known = all.find((e) => e.id === id)
  if (known) return known.name
  if (!hadHash) return name
  const [first = '', ...rest] = [...name]
  return first.toUpperCase() + rest.join('')
}
