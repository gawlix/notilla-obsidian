// Eine Aufgabe als ganzer Block (Entwurf F2): Titel, Beschreibung, Unterpunkte ändern, Block verschieben.
import { applyChange, diffChange, type Change } from '../write.ts'
import { findLine, type EditResult } from './edit.ts'
import { parseTasks, stateOf, TASK_LINE, titleOf } from './model.ts'
import { insertedLine, insertTaskChange } from './quick.ts'

export interface Subtask { line: number; title: string; done: boolean }
export interface TaskBlockInfo {
  line: number
  /** Letzte Zeile des Blocks. */
  end: number
  head: string
  description: string[]
  subtasks: Subtask[]
  /** Erste Zeile nach der Beschreibung (erster Unterpunkt oder end + 1). */
  rest: number
  /** Einrückung der Unterpunkte. */
  indent: string
}

const strip = (l: string) => (l.endsWith('\r') ? l.slice(0, -1) : l)
const lead = (l: string) => /^[ \t]*/.exec(l)?.[0] ?? ''
const width = (s: string) => [...s].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0)
/** Zitatzeichen am Anfang (Callout), mit dem Leerzeichen danach. */
const quoteOf = (l: string) => /^\s*(?:>\s?)+/.exec(l)?.[0] ?? ''
/** Einrückung innerhalb eines Callouts bzw. der Zeile. */
const inner = (l: string) => width(lead(l.slice(quoteOf(l).length)))

/** Anfang für Zeilen eine Stufe unter der Kopfzeile: Callout-Zeichen der Kopfzeile, ihre Einrückung und vier Leerzeichen. */
function childPrefix(head: string): string {
  const q = quoteOf(head)
  return q + lead(head.slice(q.length)) + '    '
}

/** Beschreibungszeile, die sonst als Aufgabe oder Codeblock gelesen würde, mit \ entschärfen. */
function safeDescription(d: string): string {
  return TASK_LINE.test(d) || /^(```|~~~)/.test(d) ? `\\${d}` : d
}

function starts(doc: string): number[] {
  const out: number[] = []
  let at = 0
  for (const l of doc.split('\n')) { out.push(at); at += l.length + 1 }
  return out
}

/** Block der Aufgabe, wenn sie noch so dasteht wie gezeichnet (sonst null, siehe findLine). */
export function readBlock(doc: string, line: number, expected: string, section?: string | null): TaskBlockInfo | null {
  const at = findLine(doc, line, expected, section)
  if (at === null) return null
  const task = parseTasks(doc, { section: 'Aufgaben' }).find((t) => t.line === at)
  if (!task) return null
  const lines = doc.split('\n').map(strip)
  const q = quoteOf(lines[at] ?? '')
  const description: string[] = []
  let rest = task.endLine + 1
  const subLines: number[] = []
  for (let i = at + 1; i <= task.endLine; i++) {
    const l = lines[i] ?? ''
    if (TASK_LINE.test(l)) { if (rest > i) rest = i; subLines.push(i) } else if (rest > i) description.push((q !== '' && l.startsWith(q.trimEnd()) ? l.slice(quoteOf(l).length) : l).trim())
  }
  const min = Math.min(...subLines.map((i) => inner(lines[i] ?? '')))
  const top = subLines.filter((i) => inner(lines[i] ?? '') === min)
  const subtasks = top.map((i) => {
    const m = TASK_LINE.exec(lines[i] ?? '')
    return { line: i, title: titleOf(m?.[3] ?? ''), done: stateOf(m?.[2] ?? ' ') === 'done' }
  })
  const first = top.length ? lines[top[0] ?? 0] ?? '' : null
  const indent = first !== null ? TASK_LINE.exec(first)?.[1] ?? childPrefix(lines[at] ?? '') : childPrefix(lines[at] ?? '')
  return { line: at, end: task.endLine, head: lines[at] ?? '', description, subtasks, rest, indent }
}

/** Zeilen [from, to] ersetzen. */
function replaceLines(doc: string, from: number, to: number, next: readonly string[]): Change {
  const s = starts(doc)
  const lines = doc.split('\n').map(strip)
  const start = s[from] ?? 0
  return { from: start, to: (s[to] ?? 0) + (lines[to]?.length ?? 0), insert: next.join('\n') }
}

function withBlock(doc: string, line: number, expected: string, section: string | null | undefined, make: (b: TaskBlockInfo, lines: string[]) => Change | null): EditResult {
  const b = readBlock(doc, line, expected, section)
  if (b === null) return { ok: false, reason: 'moved' }
  const change = make(b, doc.split('\n').map(strip))
  if (change === null || applyChange(doc, change) === doc) return { ok: false, reason: 'same' }
  return { ok: true, change }
}

export function setTitleChange(doc: string, line: number, expected: string, title: string, section?: string | null): EditResult {
  const t = title.replace(/\s+/gu, ' ').trim()
  if (t === '') return { ok: false, reason: 'same' }
  return withBlock(doc, line, expected, section, (b) => {
    const text = TASK_LINE.exec(b.head)?.[3]
    if (text === undefined) return null
    const old = titleOf(text)
    const at = text.indexOf(old)
    const next = b.head.slice(0, b.head.length - text.length) + text.slice(0, at) + t + text.slice(at + old.length)
    return replaceLines(doc, b.line, b.line, [next])
  })
}

export function setDescriptionChange(doc: string, line: number, expected: string, description: string, section?: string | null): EditResult {
  const desc = description.split('\n').map((l) => l.trim()).filter((l) => l !== '')
  return withBlock(doc, line, expected, section, (b, lines) =>
    replaceLines(doc, b.line, b.end, [b.head, ...desc.map((d) => `${childPrefix(b.head)}${safeDescription(d)}`), ...lines.slice(b.rest, b.end + 1)]))
}

export function toggleSubtaskChange(doc: string, line: number, expected: string, subLine: number, section?: string | null): EditResult {
  return withBlock(doc, line, expected, section, (b, lines) => {
    const sub = b.subtasks.find((s) => s.line === subLine)
    const raw = lines[subLine]
    if (!sub || raw === undefined) return null
    const box = raw.indexOf('[')
    return replaceLines(doc, subLine, subLine, [raw.slice(0, box + 1) + (sub.done ? ' ' : 'x') + raw.slice(box + 2)])
  })
}

export function addSubtaskChange(doc: string, line: number, expected: string, title: string, section?: string | null): EditResult {
  const t = title.replace(/\s+/gu, ' ').trim()
  if (t === '') return { ok: false, reason: 'same' }
  return withBlock(doc, line, expected, section, (b, lines) => {
    const at = (starts(doc)[b.end] ?? 0) + (lines[b.end]?.length ?? 0)
    return { from: at, to: at, insert: `\n${b.indent}- [ ] ${t}` }
  })
}

/** Block mit Zeilenende herausnehmen; `block` ist sein Text zum Einfügen anderswo. */
export function removeBlockChange(doc: string, line: number, expected: string, section?: string | null): { change: Change; block: string } | null {
  const b = readBlock(doc, line, expected, section)
  if (b === null) return null
  const s = starts(doc)
  const lines = doc.split('\n').map(strip)
  const block = lines.slice(b.line, b.end + 1).join('\n')
  const next = s[b.end + 1]
  if (next !== undefined) return { change: { from: s[b.line] ?? 0, to: next, insert: '' }, block }
  // Zeilenende davor mit entfernen, bei CRLF beide Zeichen
  const nl = (s[b.line] ?? 0) - 1
  const from = Math.max(0, doc[nl - 1] === '\r' ? nl - 1 : nl)
  return { change: { from, to: doc.length, insert: '' }, block }
}

/** In derselben Notiz in einen anderen ###-Abschnitt (null: ohne Abschnitt) verschieben; `line`: neue Kopfzeile. */
export function moveWithin(doc: string, line: number, expected: string, toSection: string | null, inbox: boolean, section?: string | null): { result: EditResult; line: number | null } {
  const r = removeBlockChange(doc, line, expected, section)
  if (r === null) return { result: { ok: false, reason: 'moved' }, line: null }
  const without = applyChange(doc, r.change)
  const ins = insertTaskChange(without, r.block, toSection, inbox)
  const next = applyChange(without, ins)
  if (next === doc) return { result: { ok: false, reason: 'same' }, line: null }
  return { result: { ok: true, change: diffChange(doc, next) }, line: insertedLine(without, ins, r.block) }
}

export function moveWithinChange(doc: string, line: number, expected: string, toSection: string | null, inbox: boolean, section?: string | null): EditResult {
  return moveWithin(doc, line, expected, toSection, inbox, section).result
}
