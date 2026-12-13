// Schreiben ins Frontmatter genau wie Notilla: dieselbe Logik (src/vendor/props.ts, aus Notillas Editor), keine eigene YAML-Ausgabe.
import { isKeywordKey, parseProps, setKeywordsChange, setPropChange, type Change } from '../vendor/props.ts'
import { KEYWORD_KEY, KEYWORD_KEYS, keywordName, normalizeKey } from './keywords.ts'

export type { Change }

export const NO_CHANGE: Change = { from: 0, to: 0, insert: '' }

export function applyChange(doc: string, c: Change): string {
  return doc.slice(0, c.from) + c.insert + doc.slice(c.to)
}

export function isNoChange(c: Change): boolean {
  return c.from === c.to && c.insert === ''
}

/** Kleinste Änderung von `a` nach `b` (gleicher Anfang und gleiches Ende bleiben); nie mitten in einem Ersatzpaar. */
export function diffChange(a: string, b: string): Change {
  if (a === b) return NO_CHANGE
  let start = 0
  const max = Math.min(a.length, b.length)
  while (start < max && a.charCodeAt(start) === b.charCodeAt(start)) start++
  if (start > 0 && start < a.length && isLowSurrogate(a.charCodeAt(start))) start--
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a.charCodeAt(endA - 1) === b.charCodeAt(endB - 1)) { endA--; endB-- }
  if (endA < a.length && isLowSurrogate(a.charCodeAt(endA))) { endA++; endB++ }
  return { from: start, to: endA, insert: b.slice(start, endB) }
}

const isLowSurrogate = (c: number): boolean => c >= 0xdc00 && c <= 0xdfff

/** Stichwort-Schlüssel in Lese-Reihenfolge: `stichworte`, dann das alte `schlagwörter`. */
function keywordProps(doc: string) {
  const props = parseProps(doc).filter((p) => isKeywordKey(p.key))
  const rank = (k: string) => KEYWORD_KEYS.indexOf(keyFold(k))
  return props.map((p, i) => ({ p, i })).sort((a, b) => (rank(a.p.key) - rank(b.p.key)) || (a.i - b.i)).map((x) => x.p)
}

const keyFold = (k: string) => k.trim().replace(/^(["'])(.*)\1$/, '$2').normalize('NFC').toLowerCase()

/** Schreiben setzt alle Stichwort-Schlüssel zu einer Liste unter `stichworte` zusammen. */
const setKeywords = (doc: string, values: string[] | null): Change => setKeywordsChange(doc, values, KEYWORD_KEY)

/** Rohe Werte aus `stichworte` und `schlagwörter` (in dieser Reihenfolge), ohne Doppel nach Namen. */
export function keywordValues(doc: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const p of keywordProps(doc)) {
    for (const v of p.values) {
      const name = keywordName(v)
      if (name === null) continue
      const id = normalizeKey(name)
      if (seen.has(id)) continue
      seen.add(id)
      out.push(v)
    }
  }
  return out
}

/** Namen der Stichworte in Datei-Reihenfolge. */
export function fileKeywords(doc: string): string[] {
  return keywordValues(doc).map((v) => keywordName(v)).filter((n): n is string => n !== null)
}

/** Von Hand gepflegt (verschachtelt, Kommentar, mehrzeilig): nur lesen. */
export function keywordsLocked(doc: string): boolean {
  return keywordProps(doc).some((p) => p.nested === true)
}

export function addKeywordChange(doc: string, name: string): Change | null {
  if (keywordsLocked(doc)) return null
  const clean = keywordName(name)
  if (clean === null) return null
  const id = normalizeKey(clean)
  const values = keywordValues(doc)
  if (values.some((v) => { const n = keywordName(v); return n !== null && normalizeKey(n) === id })) return null
  return setKeywords(doc, [...values, clean])
}

/** Wie addKeywordChange, aber ein schon vorhandenes Stichwort ist erledigt (NO_CHANGE) statt Fehler. */
export function ensureKeywordChange(doc: string, name: string): Change | null {
  const clean = keywordName(name)
  if (clean === null || keywordsLocked(doc)) return null
  const id = normalizeKey(clean)
  if (keywordValues(doc).some((v) => { const n = keywordName(v); return n !== null && normalizeKey(n) === id })) return NO_CHANGE
  return addKeywordChange(doc, clean)
}

export function removeKeywordChange(doc: string, name: string): Change {
  const id = normalizeKey(name)
  const rest = keywordValues(doc).filter((v) => { const n = keywordName(v); return n === null || normalizeKey(n) !== id })
  return setKeywords(doc, rest.length ? rest : null)
}

/** Alten Schlüssel `schlagwörter` unter `stichworte` zusammenführen. null: von Hand gepflegt, nicht anfassen. */
export function migrateKeywordsChange(doc: string): Change | null {
  const props = keywordProps(doc)
  if (props.every((p) => keyFold(p.key) === KEYWORD_KEY) && props.length <= 1) return NO_CHANGE
  if (keywordsLocked(doc)) return null
  return setKeywords(doc, keywordValues(doc))
}

/** Stichwort in einer Notiz umbenennen; steht der neue Name schon da, bleibt er nur einmal. */
export function renameKeywordChange(doc: string, oldName: string, newName: string): Change | null {
  const clean = keywordName(newName)
  if (clean === null) return null
  const oldId = normalizeKey(oldName)
  const newId = normalizeKey(clean)
  const values = keywordValues(doc)
  const idOf = (v: string) => { const n = keywordName(v); return n === null ? null : normalizeKey(n) }
  if (!values.some((v) => idOf(v) === oldId)) return NO_CHANGE
  if (keywordsLocked(doc)) return null
  const out: string[] = []
  let placed = false
  for (const v of values) {
    const id = idOf(v)
    if (id === oldId || id === newId) {
      if (!placed) { out.push(clean.normalize('NFC')); placed = true }
      continue
    }
    out.push(v)
  }
  return setKeywords(doc, out)
}

function tagProp(doc: string) {
  return parseProps(doc).find((p) => p.key.toLowerCase() === 'tags')
}

export function fileTags(doc: string): string[] {
  return (tagProp(doc)?.values ?? []).map((t) => t.replace(/^#/, '').trim()).filter((t) => t !== '')
}

export function tagsLocked(doc: string): boolean {
  return tagProp(doc)?.nested === true
}

export function removeTagChange(doc: string, tag: string): Change {
  const p = tagProp(doc)
  if (!p) return NO_CHANGE
  const id = normalizeKey(tag.replace(/^#/, ''))
  const rest = p.values.filter((v) => normalizeKey(v.replace(/^#/, '')) !== id)
  return setPropChange(doc, p.key, rest.length ? rest : null, { list: true })
}
