// Eine Aufgabe ändern: Stand setzen (mit ✅-Datum) oder ⏳/📅 setzen. Immer nur die eigene Zeile.
import type { Change } from '../write.ts'
import { parseTasks, stateOf, TASK_LINE, titleOf } from './model.ts'

export type EditResult = { ok: true; change: Change } | { ok: false; reason: 'moved' | 'recurring' | 'same' }

/**
 * Zeile der Aufgabe: `line`, wenn dort genau `expected` als Aufgabe im Aufgabenbereich steht. Sonst die einzige andere
 * Aufgabe dort mit genau diesem Text (mit `section` nur im selben ###-Abschnitt). Steht an `line` noch dieselbe Aufgabe
 * mit anderem Stand (zweiter Klick) oder gibt es keine bzw. mehrere Treffer: null. Lieber nichts als die falsche Zeile.
 */
export function findLine(doc: string, line: number, expected: string, section?: string | null): number | null {
  const tasks = parseTasks(doc, { section: 'Aufgaben' })
  if (tasks.some((t) => t.line === line && t.raw === expected)) return line
  const text = TASK_LINE.exec(expected)?.[3]
  const here = tasks.find((t) => t.line === line)
  if (here && text !== undefined && here.title === titleOf(text)) return null
  const hits = tasks.filter((t) => t.raw === expected && (section === undefined || t.section === section))
  return hits.length === 1 ? hits[0]?.line ?? null : null
}

/** Neue Zeile für die gefundene Aufgabe bauen und als Change zurückgeben. */
function edit(doc: string, line: number, expected: string, section: string | null | undefined, make: (text: string) => string | EditResult): EditResult {
  const at = findLine(doc, line, expected, section)
  if (at === null || !TASK_LINE.test(expected)) return { ok: false, reason: 'moved' }
  const next = make(expected)
  if (typeof next !== 'string') return next
  if (next === expected) return { ok: false, reason: 'same' }
  const lines = doc.split('\n')
  let from = 0
  for (let i = 0; i < at; i++) from += (lines[i]?.length ?? 0) + 1
  return { ok: true, change: { from, to: from + expected.length, insert: next } }
}

const SIGN = { when: '⏳', due: '📅', done: '✅' } as const

/** Angabe `sign` entfernen und, wenn `iso` gesetzt, vor einer Block-ID am Ende neu einfügen. */
function withDate(text: string, sign: string, iso: string | null): string {
  let t = text.replace(new RegExp(`\\s*${sign}\\uFE0F?\\s*\\d{4}-\\d{2}-\\d{2}`, 'u'), '')
  if (iso === null) return t
  const id = /\s\^[\w-]+\s*$/.exec(t)
  const tail = id ? id[0] : ''
  t = t.slice(0, t.length - tail.length).replace(/\s+$/, '')
  return `${t} ${sign} ${iso}${tail}`
}

export function setStateChange(doc: string, line: number, expected: string, to: 'open' | 'doing' | 'done', today: string, section?: string | null): EditResult {
  return edit(doc, line, expected, section, (text) => {
    const m = TASK_LINE.exec(text)
    const mark = m?.[2] ?? ' '
    if (stateOf(mark) === to && !(to === 'open' && mark !== ' ')) return { ok: false, reason: 'same' }
    if (to === 'done' && text.includes('🔁')) return { ok: false, reason: 'recurring' }
    const prefix = m?.[1] ?? ''
    const box = text.indexOf('[', prefix.length)
    const nextMark = to === 'done' ? 'x' : to === 'doing' ? '/' : ' '
    let out = text.slice(0, box + 1) + nextMark + text.slice(box + 2)
    out = withDate(out, SIGN.done, to === 'done' ? today : null)
    return out
  })
}

export function setDateChange(doc: string, line: number, expected: string, kind: 'when' | 'due', iso: string | null, section?: string | null): EditResult {
  return edit(doc, line, expected, section, (text) => withDate(text, SIGN[kind], iso))
}
