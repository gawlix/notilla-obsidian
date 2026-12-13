// Aufgaben einer Notiz als Blöcke lesen: Stand, Angaben (⏳ 📅 ✅ 🔁), Abschnitt, Beschreibung und Unterpunkte.

export type TaskState = 'open' | 'doing' | 'done' | 'cancelled'

export interface Task {
  /** 0-basiert. */
  line: number
  /** Ganze Zeile wie im Dokument, ohne \r. */
  raw: string
  state: TaskState
  /** Zeichen in den eckigen Klammern. */
  mark: string
  /** Ohne ⏳/📅/✅/🔁-Angaben und ohne Block-ID. */
  title: string
  when: string | null
  due: string | null
  doneOn: string | null
  recurring: boolean
  /** Letzte ###-Überschrift davor. */
  section: string | null
  /** Eingerückte Zeilen darunter, die keine Aufgaben sind, ohne Einrückung. */
  description: string[]
  subtasks: { done: number; total: number }
  /** Letzte Zeile des Blocks. */
  endLine: number
}

export const TASK_LINE = /^(\s*(?:>\s*)*)[-*+]\s+\[(.)\]\s+(.*)$/
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/
const DATE = '(\\d{4}-\\d{2}-\\d{2})'
/** Zeichen der Tasks-Erweiterung, die eine Angabe beginnen. */
const SIGNS = '⏳📅✅🔁➕🛫❌⏫🔼🔽⏬🔺'

export function stateOf(mark: string): TaskState {
  if (mark === ' ') return 'open'
  if (mark === '/') return 'doing'
  if (mark === 'x' || mark === 'X') return 'done'
  if (mark === '-') return 'cancelled'
  return 'open'
}

function dateAfter(text: string, sign: string): string | null {
  return new RegExp(`${sign}\\uFE0F?\\s*${DATE}`, 'u').exec(text)?.[1] ?? null
}

/** Titel ohne Angaben: alles ab dem ersten bekannten Zeichen fällt weg, eine Block-ID am Ende auch. */
export function titleOf(text: string): string {
  let t = text.replace(/\s\^[\w-]+\s*$/, '')
  const at = [...t].findIndex((ch) => SIGNS.includes(ch))
  if (at >= 0) t = [...t].slice(0, at).join('')
  return t.trim()
}

/** Einrückung in Spalten (Tab = 4), Zitatzeichen zählen nicht mit. */
function indentOf(line: string): number {
  const rest = line.replace(/^\s*(?:>\s?)+/, '')
  return [...(/^[ \t]*/.exec(rest)?.[0] ?? '')].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0)
}

export function frontmatterEnd(lines: readonly string[]): number {
  if (lines[0] !== '---') return 0
  for (let i = 1; i < lines.length; i++) if (lines[i] === '---' || lines[i] === '...') return i + 1
  return 0
}

/** Zeilenbereich [from, to) der Aufgaben. Mit `section` nur unter `## <section>`, wenn es die Überschrift gibt. */
function range(lines: readonly string[], section: string | null, start: number): [number, number] {
  if (section === null) return [start, lines.length]
  const want = section.toLocaleLowerCase('de')
  const heads = headings(lines, start)
  const at = heads.find((h) => h.level === 2 && h.text.toLocaleLowerCase('de') === want)
  if (!at) return [start, lines.length]
  const end = heads.find((h) => h.line > at.line && h.level <= 2)
  return [at.line + 1, end ? end.line : lines.length]
}

/** Überschriften außerhalb von Codeblöcken (``` und ~~~ werden nur mit ihrem eigenen Zeichen geschlossen). */
export function headings(lines: readonly string[], start: number): { line: number; level: number; text: string }[] {
  const out: { line: number; level: number; text: string }[] = []
  let fence: string | null = null
  for (let i = start; i < lines.length; i++) {
    const l = lines[i] ?? ''
    const f = /^\s*(```+|~~~+)/.exec(l)
    if (fence !== null) { if (f && l.trim().startsWith(fence)) fence = null; continue }
    if (f) { fence = f[1] ?? '```'; continue }
    const h = HEADING.exec(l)
    if (h) out.push({ line: i, level: h[1]?.length ?? 0, text: h[2] ?? '' })
  }
  return out
}

export function parseTasks(doc: string, opts: { section?: 'Aufgaben' | null } = {}): Task[] {
  const lines = doc.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l))
  const [from, to] = range(lines, opts.section ?? null, frontmatterEnd(lines))
  const out: Task[] = []
  let fence: string | null = null
  let section: string | null = null
  let current: Task | null = null
  let currentIndent = 0
  for (let i = from; i < to; i++) {
    const raw = lines[i] ?? ''
    const f = /^\s*(```+|~~~+)/.exec(raw)
    if (fence !== null) { if (f && raw.trim().startsWith(fence)) fence = null; continue }
    if (f) { fence = f[1] ?? '```'; current = null; continue }
    const h = HEADING.exec(raw)
    if (h) {
      current = null
      const level = h[1]?.length ?? 0
      if (level === 3) section = h[2] ?? null
      else if (level < 3) section = null
      continue
    }
    if (raw.trim() === '') { current = null; continue }
    const indent = indentOf(raw)
    if (current !== null && indent > currentIndent) {
      const sub = TASK_LINE.exec(raw)
      if (sub) {
        current.subtasks.total++
        if (stateOf(sub[2] ?? ' ') === 'done') current.subtasks.done++
      } else {
        current.description.push(raw.trim())
      }
      current.endLine = i
      continue
    }
    current = null
    const m = TASK_LINE.exec(raw)
    if (!m) continue
    const mark = m[2] ?? ' '
    const text = m[3] ?? ''
    const title = titleOf(text)
    if (title === '') continue
    current = {
      line: i, raw, state: stateOf(mark), mark, title,
      when: dateAfter(text, '⏳'), due: dateAfter(text, '📅'), doneOn: dateAfter(text, '✅'),
      recurring: text.includes('🔁'), section, description: [], subtasks: { done: 0, total: 0 }, endLine: i,
    }
    currentIndent = indent
    out.push(current)
  }
  return out
}

export function progress(tasks: readonly Task[]): { done: number; total: number } {
  let done = 0
  let total = 0
  for (const t of tasks) {
    if (t.state === 'cancelled') continue
    total++
    if (t.state === 'done') done++
  }
  return { done, total }
}
