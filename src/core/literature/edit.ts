// Werke bearbeiten wie Notilla (LiteraturePage.swift, WorkDetails.swift). Jede Funktion gibt das neue Dokument zurück;
// gleich wie vorher heißt: nichts zu schreiben. null: ungültige Eingabe. Geschrieben wird nur die betroffene Zeile
// (setPropChange, dieselbe Logik wie Notilla), alles andere bleibt byte-gleich.
import { parseProps, setPropChange } from '../../vendor/props.ts'
import { applyChange } from '../write.ts'
import { kindInfo, stepsUnit, unitKey, type CustomKind, type Status, type Unit } from './kinds.ts'
import { parseFinishes, parseProgress, progressKey, progressUnit, progressValue, readWork, shownProgress, type Work } from './work.ts'

function set(doc: string, key: string, values: string[] | null, list = false): string {
  return applyChange(doc, setPropChange(doc, key, values, { list }))
}

/**
 * Das Werk, wie es jetzt im Dokument steht. Die Seite merkt sich `w` beim Zeichnen; schreibt sie zweimal schnell
 * hintereinander (oder nach einer Änderung im Editor), wäre `w` veraltet (Prüfung 09.12., Punkt 1).
 */
function fresh(doc: string, w: Work, custom: readonly CustomKind[]): Work {
  const fm: Record<string, unknown> = {}
  for (const p of parseProps(doc)) fm[p.key] = p.list ? p.values : p.values[0]
  return readWork(w.path, fm, w.mtime, custom)
}

/** Von Hand verschachtelte Angabe (`status:` mit eingerückten Zeilen darunter): die schreibt das Plugin nicht um. */
export function isNested(doc: string, key: string): boolean {
  const k = key.normalize('NFC').toLowerCase()
  return parseProps(doc).some((p) => p.key.normalize('NFC').toLowerCase() === k && p.nested === true)
}

const one = (v: string | null): string[] | null => (v === null || v.trim() === '' ? null : [v.trim()])

export function setFinishesDoc(doc: string, list: readonly string[]): string {
  const clean = parseFinishes([...list])
  return set(doc, 'beendet', clean.length === 0 ? null : clean, true)
}

function withFinish(doc: string, w: Work, today: string): string {
  return w.finished.includes(today) ? doc : setFinishesDoc(doc, [...w.finished, today])
}

/** Status setzen; Wechsel auf fertig hängt heute an `beendet` (nicht doppelt). Zurück: die Daten bleiben. */
export function setStatusDoc(doc: string, stale: Work, status: Status | null, today: string, custom: readonly CustomKind[]): string {
  const w = fresh(doc, stale, custom)
  const out = set(doc, 'status', status === null ? null : [status])
  return status === 'fertig' && w.status !== 'fertig' ? withFinish(out, w, today) : out
}

/** „Erneut …“: neue Runde (dabei, Fortschritt auf den Anfang); Filme bekommen nur das heutige Datum. */
export function againDoc(doc: string, stale: Work, today: string, custom: readonly CustomKind[]): string {
  const w = fresh(doc, stale, custom)
  const info = w.kind === null ? null : kindInfo(w.kind, custom)
  const filmLike = info !== null && info.base === 'film' && w.status !== 'dabei'
  if (filmLike) return withFinish(doc, w, today)
  let out = set(doc, 'status', ['dabei'])
  const p = shownProgress(w, custom)
  const unit = progressUnit(w, custom)
  if (p !== null) {
    const start = unit !== null && stepsUnit(unit) ? 1 : 0
    out = set(out, progressKey(w, custom), [progressValue({ current: start, total: p.total })])
  }
  return out
}

/** Fortschritt aus dem Feld; nur eine Zahl behält die Gesamtzahl; leer entfernt. */
export function setProgressDoc(doc: string, stale: Work, input: string, custom: readonly CustomKind[]): string | null {
  const w = fresh(doc, stale, custom)
  const key = progressKey(w, custom)
  const t = input.trim()
  if (t === '') return set(doc, key, null)
  let p = parseProgress(t)
  if (p === null) return null
  if (p.total === null && !t.includes('/') && !t.toLowerCase().includes('von')) {
    p = { current: p.current, total: shownProgress(w, custom)?.total ?? null }
  }
  return set(doc, key, [progressValue(p)])
}

/** „+1 Kapitel“ / „−“: nie unter 0, nie über die Gesamtzahl; ohne Zahl beginnt +1 bei 1. */
export function stepProgressDoc(doc: string, stale: Work, delta: 1 | -1, custom: readonly CustomKind[]): string {
  const w = fresh(doc, stale, custom)
  if (progressUnit(w, custom) === null) return doc
  const now = shownProgress(w, custom)
  const cur = now ?? { current: 0, total: null }
  let n = Math.max(0, cur.current + delta)
  if (cur.total !== null) n = Math.min(n, Math.max(cur.total, cur.current))
  if (now !== null && n === now.current) return doc
  return set(doc, progressKey(w, custom), [progressValue({ current: n, total: cur.total })])
}

/** Einheit umschalten; `einheit` steht nur, wenn die Wahl von dem abweicht, was sich ohnehin ergäbe. */
export function setUnitDoc(doc: string, stale: Work, unit: Unit, custom: readonly CustomKind[]): string {
  const w = fresh(doc, stale, custom)
  if (progressUnit(w, custom) === unit) return doc
  const derived = progressUnit({ ...w, unitChoice: null }, custom)
  return set(doc, 'einheit', derived === unit ? null : [unit])
}

export function setRatingDoc(doc: string, n: number | null): string {
  if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 5)) return doc
  return set(doc, 'bewertung', n === null ? null : [String(n)])
}

export function yearHint(s: string): string | null {
  const t = s.trim()
  if (t === '') return null
  if (!/^\d+$/.test(t)) return 'Nur Ziffern, z. B. 2019'
  if (t.length > 4) return 'Höchstens vier Ziffern, z. B. 2019'
  return null
}

export function setYearDoc(doc: string, s: string): string | null {
  return yearHint(s) === null ? set(doc, 'jahr', one(s)) : null
}

/** Nur http/https; ohne Schema kommt „https://“ davor; leer entfernt. */
export function normalizeLink(raw: string): string | null {
  const t = raw.trim()
  if (t === '') return ''
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`
  let url: URL
  try { url = new URL(withScheme) } catch { return null }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null
  return withScheme
}

export function setLinkDoc(doc: string, key: 'link' | 'kaufen', raw: string): string | null {
  const v = normalizeLink(raw)
  return v === null ? null : set(doc, key, one(v))
}

export function setTextDoc(doc: string, key: 'autor' | 'untertitel' | 'plattform', s: string): string {
  return set(doc, key, one(s))
}

export function setKindDoc(doc: string, kind: string | null): string {
  return set(doc, 'art', one(kind))
}

export function setCoverDoc(doc: string, name: string | null): string {
  return set(doc, 'cover', one(name))
}

/** Gesamtzahl im Feld „Über das Buch“: behält den Stand, leer entfernt die Gesamtzahl. */
export function setTotalDoc(doc: string, stale: Work, s: string, custom: readonly CustomKind[]): string | null {
  const w = fresh(doc, stale, custom)
  const t = s.trim()
  if (t !== '' && !/^\d{1,6}$/.test(t)) return null
  const old = shownProgress(w, custom)
  const key = progressKey(w, custom)
  if (t === '') return old === null || old.current === 0 ? set(doc, key, null) : set(doc, key, [String(old.current)])
  return set(doc, key, [progressValue({ current: old?.current ?? 0, total: Number(t) })])
}

export interface NewWork { kind: string | null; status: Status | null; author: string; year: string; today: string }

/** Neue Werk-Datei in der Reihenfolge von Oscars Dateien: datum, art, status, autor, jahr. */
export function newWorkDoc(f: NewWork): string {
  let doc = `---\ndatum: ${f.today}\n---\n`
  if (f.kind !== null) doc = set(doc, 'art', [f.kind])
  if (f.status !== null) doc = set(doc, 'status', [f.status])
  doc = set(doc, 'autor', one(f.author))
  if (yearHint(f.year) === null) doc = set(doc, 'jahr', one(f.year))
  return doc
}

export { unitKey }
