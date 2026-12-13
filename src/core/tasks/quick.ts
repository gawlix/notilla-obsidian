// Schnelleingabe (Entwurf F1): Wann, Frist, #Projekt und /Abschnitt im Titel erkennen, Zeile bauen und einfügen.
import type { Change } from '../write.ts'
import { findDates } from './dates.ts'
import { frontmatterEnd, headings, parseTasks } from './model.ts'

export interface QuickProject { name: string; sections: readonly string[] }
export type QuickKind = 'when' | 'due' | 'project' | 'section'
export interface QuickHit {
  from: number
  to: number
  kind: QuickKind
  /** ISO-Datum oder Name. */
  value: string
  /** Zum Zurücknehmen: gleiche Art und gleicher Text werden nicht wieder erkannt. */
  key: string
}
export interface Quick {
  hits: QuickHit[]
  title: string
  when: string | null
  due: string | null
  project: string | null
  section: string | null
}

const low = (s: string) => s.toLocaleLowerCase('de')
const keyOf = (kind: QuickKind, text: string) => `${kind}:${low(text)}`
const ENDS = /[\s,;:!?).]/u

/** `#Name` bzw. `/Name` an Wortanfang, längster passender Name, nur ganze Wörter. */
function named(text: string, sigil: string, kind: QuickKind, names: readonly string[]): QuickHit[] {
  const out: QuickHit[] = []
  const lowText = low(text)
  for (let i = text.indexOf(sigil); i >= 0; i = text.indexOf(sigil, i + 1)) {
    if (i > 0 && !/\s/u.test(text[i - 1] ?? '')) continue
    let best: string | null = null
    for (const n of names) {
      const end = i + 1 + n.length
      if (n === '' || lowText.slice(i + 1, end) !== low(n)) continue
      if (end < text.length && !ENDS.test(text[end] ?? '')) continue
      if (best === null || n.length > best.length) best = n
    }
    if (best !== null) out.push({ from: i, to: i + 1 + best.length, kind, value: best, key: keyOf(kind, text.slice(i, i + 1 + best.length)) })
  }
  return out
}

const overlaps = (a: QuickHit, b: QuickHit) => a.from < b.to && b.from < a.to
const last = (hits: readonly QuickHit[]) => hits.length ? hits[hits.length - 1] ?? null : null

export function parseQuick(text: string, today: string, projects: readonly QuickProject[], dismissed: readonly string[], picked: string | null): Quick {
  const off = new Set(dismissed)
  const keep = (h: QuickHit) => !off.has(h.key)
  const project = last(named(text, '#', 'project', projects.map((p) => p.name)).filter(keep))
  const projectName = project?.value ?? picked
  const sections = projects.find((p) => p.name === projectName)?.sections ?? []
  const section = last(named(text, '/', 'section', sections).filter(keep))
  const taken = [project, section].filter((h): h is QuickHit => h !== null)
  const dates = findDates(text, today)
    .map((d): QuickHit => ({ from: d.from, to: d.to, kind: d.kind, value: d.iso, key: keyOf(d.kind, text.slice(d.from, d.to)) }))
    .filter((h) => keep(h) && !taken.some((t) => overlaps(t, h)))
  const when = last(dates.filter((h) => h.kind === 'when'))
  const due = last(dates.filter((h) => h.kind === 'due'))
  const hits = [when, due, project, section].filter((h): h is QuickHit => h !== null).sort((a, b) => a.from - b.from)
  let title = ''
  let at = 0
  for (const h of hits) { title += text.slice(at, h.from) + ' '; at = h.to }
  title = (title + text.slice(at)).replace(/\s+/gu, ' ').trim()
  return { hits, title, when: when?.value ?? null, due: due?.value ?? null, project: projectName, section: section?.value ?? null }
}

export interface NewTask {
  title: string
  when: string | null
  due: string | null
  state: 'open' | 'doing'
  description: readonly string[]
  subtasks: readonly string[]
}

/** Aufgabe als Markdown-Block (Einrückung 4 Leerzeichen wie in Notilla). */
export function taskBlock(t: NewTask): string {
  let head = `- [${t.state === 'doing' ? '/' : ' '}] ${t.title.replace(/\s+/gu, ' ').trim()}`
  if (t.when !== null) head += ` ⏳ ${t.when}`
  if (t.due !== null) head += ` 📅 ${t.due}`
  const lines = [head]
  for (const d of t.description) if (d.trim() !== '') lines.push(`    ${d.trim()}`)
  for (const s of t.subtasks) if (s.trim() !== '') lines.push(`    - [ ] ${s.replace(/\s+/gu, ' ').trim()}`)
  return lines.join('\n')
}

function splitLines(doc: string): { lines: string[]; starts: number[] } {
  const lines = doc.split('\n')
  const starts: number[] = []
  let at = 0
  for (const l of lines) { starts.push(at); at += l.length + 1 }
  return { lines: lines.map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l)), starts }
}

/** ###-Abschnitte unter `## Aufgaben` (ohne die Überschrift: in der ganzen Notiz). */
export function taskSections(doc: string): string[] {
  const { lines } = splitLines(doc)
  const heads = headings(lines, frontmatterEnd(lines))
  const top = heads.find((h) => h.level === 2 && low(h.text) === 'aufgaben')
  const end = top ? heads.find((h) => h.line > top.line && h.level <= 2)?.line ?? lines.length : lines.length
  const from = top?.line ?? -1
  const out: string[] = []
  for (const h of heads) if (h.level === 3 && h.line > from && h.line < end && !out.includes(h.text)) out.push(h.text)
  return out
}

/**
 * Wo die neue Aufgabe hinkommt: ans Ende des ###-Abschnitts in `## Aufgaben`, ohne Abschnitt ans Ende von `## Aufgaben`.
 * Fehlt `## Aufgaben`: im Projekt vor `## Zettel` oder am Ende anlegen, in der Eingangsnotiz einfach ans Ende.
 */
export function insertTaskChange(doc: string, block: string, section: string | null, inbox: boolean): Change {
  const { lines, starts } = splitLines(doc)
  const heads = headings(lines, frontmatterEnd(lines))
  const top = heads.find((h) => h.level === 2 && low(h.text) === 'aufgaben')
  if (!top) {
    if (inbox) {
      const sep = doc === '' || doc.endsWith('\n') ? '' : '\n'
      return { from: doc.length, to: doc.length, insert: `${sep}${block}\n` }
    }
    // Ganze Notiz ist Aufgabenbereich, solange es `## Aufgaben` nicht gibt. Stehen schon Aufgaben drin, nicht die
    // Überschrift anlegen: danach zählte nur noch, was darunter steht, und die bisherigen verschwänden (Prüfung 10.12.)
    const last = parseTasks(doc).at(-1)
    if (last) {
      const at = (starts[last.endLine] ?? 0) + (doc.split('\n')[last.endLine]?.length ?? 0)
      return { from: at, to: at, insert: `\n${block}` }
    }
    const notes = heads.find((h) => h.level === 2 && low(h.text) === 'zettel')
    if (notes) { const at = starts[notes.line] ?? doc.length; return { from: at, to: at, insert: `## Aufgaben\n\n${block}\n\n` } }
    const sep = doc === '' ? '' : doc.endsWith('\n\n') ? '' : doc.endsWith('\n') ? '\n' : '\n\n'
    return { from: doc.length, to: doc.length, insert: `${sep}## Aufgaben\n\n${block}\n` }
  }
  let from = top.line + 1
  let to = heads.find((h) => h.line > top.line && h.level <= 2)?.line ?? lines.length
  const sec = section === null ? undefined : heads.find((h) => h.level === 3 && h.line > top.line && h.line < to && low(h.text) === low(section))
  if (sec) {
    from = sec.line + 1
    to = heads.find((h) => h.line > sec.line && h.level <= 3)?.line ?? to
  } else {
    // ohne Abschnitt: vor den ersten ###, sonst zählte die Aufgabe zum letzten Abschnitt
    to = heads.find((h) => h.level === 3 && h.line > top.line && h.line < to)?.line ?? to
  }
  let lastLine = from - 1
  for (let i = from; i < to; i++) if ((lines[i] ?? '').trim() !== '') lastLine = i
  const at = (starts[lastLine] ?? 0) + (doc.split('\n')[lastLine]?.length ?? 0)
  const gap = lastLine === top.line ? '\n' : ''
  const next = lines[lastLine + 1]
  // direkt nach „## Aufgaben“ und vor einem ###: Leerzeile dazwischen lassen
  const tail = lastLine === top.line && next !== undefined && next.trim() !== '' ? '\n' : ''
  return { from: at, to: at, insert: `\n${gap}${block}${tail}` }
}

/** Zeile (0-basiert), auf der die Kopfzeile von `block` nach dem Einfügen mit `c` steht. */
export function insertedLine(doc: string, c: Change, block: string): number {
  const offset = c.from + Math.max(0, c.insert.indexOf(block))
  const before = doc.slice(0, c.from) + c.insert.slice(0, offset - c.from)
  return before.split('\n').length - 1
}
