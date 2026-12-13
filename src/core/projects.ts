// Projekte im Tresor: Ordner `<root>/<X>/` mit Hauptnotiz `<X>.md` (Notilla: Projekte mit typ, status, frist, farbe).
import { parseProps, setPropChange } from '../vendor/props.ts'
import { applyChange, diffChange, type Change } from './write.ts'

export const PROJECT_STATUS = ['aktiv', 'pausiert', 'fertig', 'archiv'] as const
export type ProjectStatus = typeof PROJECT_STATUS[number]
export const PROJECT_COLORS = ['akzent', 'ziegel', 'blau', 'grün', 'indigo'] as const
export type ProjectColor = typeof PROJECT_COLORS[number]

export interface ProjectFile { path: string }

export interface ProjectMeta {
  name: string
  status: ProjectStatus
  due: string | null
  color: ProjectColor
  goal: string
  finished: string | null
}

const nfc = (s: string) => s.normalize('NFC')

/** Pfade der Hauptnotizen, NFC-Vergleich. Lose `<root>/X.md` nur, wenn `isProjectDoc` sie als Projekt kennt. */
export function projectNotePaths(files: readonly ProjectFile[], root: string, isProjectDoc: (path: string) => boolean): string[] {
  const r = nfc(root).replace(/\/+$/, '')
  const out: string[] = []
  for (const f of files) {
    const p = nfc(f.path)
    if (!p.startsWith(r + '/') || !p.endsWith('.md')) continue
    const parts = p.slice(r.length + 1).split('/')
    if (parts.length === 2 && parts[1] === `${parts[0]}.md`) out.push(f.path)
    else if (parts.length === 1 && isProjectDoc(f.path)) out.push(f.path)
  }
  return out
}

const ISO = /^\d{4}-\d{2}-\d{2}$/

export function projectMeta(name: string, doc: string): ProjectMeta {
  const props = parseProps(doc)
  const get = (key: string): string => {
    const p = props.find((x) => nfc(x.key).toLowerCase() === key)
    return (p?.values[0] ?? '').trim()
  }
  const status = get('status').toLowerCase()
  const color = nfc(get('farbe').toLowerCase())
  const due = get('frist')
  const finished = get('abgeschlossen')
  const goal = /^Ziel:\s*(.*)$/m.exec(doc)?.[1]?.trim() ?? ''
  return {
    name,
    status: (PROJECT_STATUS as readonly string[]).includes(status) ? status as ProjectStatus : 'aktiv',
    due: ISO.test(due) ? due : null,
    color: (PROJECT_COLORS as readonly string[]).includes(color) ? color as ProjectColor : 'akzent',
    goal,
    finished: ISO.test(finished) ? finished : null,
  }
}

/**
 * `status` setzen; bei fertig `abgeschlossen` auf heute, bei archiv bleibt ein schon gesetztes Datum (sonst heute),
 * bei aktiv und pausiert wird es entfernt. Eine zusammengefasste Änderung.
 */
export function setProjectStatusChange(doc: string, to: ProjectStatus, today: string): Change {
  const before = projectMeta('', doc).finished
  const a = applyChange(doc, setPropChange(doc, 'status', [to]))
  const done = to === 'fertig' ? [today] : to === 'archiv' ? [before ?? today] : null
  const b = applyChange(a, setPropChange(a, 'abgeschlossen', done))
  return diffChange(doc, b)
}

/** `frist` setzen (ISO-Datum) oder mit null leeren. */
export function setProjectDueChange(doc: string, iso: string | null): Change {
  return setPropChange(doc, 'frist', iso === null ? null : [iso])
}

export function invalidProjectName(name: string): boolean {
  const n = name.trim()
  return n === '' || n.startsWith('.') || /[\\/:*?"<>|#^[\]]/.test(n)
}

export function newProjectDoc(m: { goal: string; color: ProjectColor; due: string | null }): string {
  return [
    '---', 'typ: projekt', 'status: aktiv', m.due ? `frist: ${m.due}` : 'frist:', `farbe: ${m.color}`, 'abgeschlossen:', '---',
    `Ziel: ${m.goal.trim()}`, '', '## Aufgaben', '', '## Zettel', '',
  ].join('\n')
}

/** Datei zu einem Pfad, Umlaute egal ob NFC oder NFD (Finder und iOS legen NFD an). */
export function findByPath<T extends { path: string }>(files: readonly T[], path: string): T | undefined {
  const want = path.normalize('NFC')
  return files.find((f) => f.path.normalize('NFC') === want)
}
