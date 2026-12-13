// Aufgaben-Seite mit Leiste wie Things: Eingang, Heute, Geplant, Jederzeit und Logbuch, dazu die Projekte für die Leiste.
// Jede offene Aufgabe steht in genau einer Liste: Heute, Geplant, sonst Eingang (ohne Projekt) bzw. Jederzeit.
import type { ProjectColor, ProjectStatus } from '../projects.ts'
import { progress, type Task } from './model.ts'

export interface SourceLike { path: string; name: string; color: ProjectColor; status: ProjectStatus; tasks: readonly Task[] }
export interface Row { task: Task; path: string; project: { name: string; color: ProjectColor } | null; lateDays: number }
export interface Group { path: string; name: string; color: ProjectColor; rows: Row[] }
/** Aufgaben eines Tages; `day` null = ohne Datum. */
export interface DayGroup { day: string | null; rows: Row[] }
export interface SideProject { path: string; name: string; color: ProjectColor; done: number; total: number; open: number }
export type ListId = 'eingang' | 'heute' | 'geplant' | 'jederzeit' | 'logbuch'
export interface Lists {
  inbox: Row[]
  today: Row[]
  planned: DayGroup[]
  anytime: Group[]
  logbook: DayGroup[]
  /** Aktive Projekte mit offenen Aufgaben, nach Name. */
  projects: SideProject[]
  counts: Record<Exclude<ListId, 'logbuch'>, number>
}

const DAY_MS = 86_400_000
const utc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
const isOpen = (t: Task) => t.state === 'open' || t.state === 'doing'
const byName = (a: SourceLike, b: SourceLike) => a.name.localeCompare(b.name, 'de')

/** Heute: Wann oder Frist bis heute. */
const isToday = (t: Task, today: string) => (t.when !== null && t.when <= today) || (t.due !== null && t.due <= today)
/** Tag in der Zukunft, an dem die Aufgabe unter Geplant steht; null, wenn sie nicht geplant ist. */
function plannedDay(t: Task, today: string): string | null {
  if (isToday(t, today)) return null
  if (t.when !== null) return t.when
  return t.due
}

function byDay(rows: readonly { day: string | null; row: Row }[], newestFirst: boolean): DayGroup[] {
  const map = new Map<string | null, Row[]>()
  for (const { day, row } of rows) {
    const list = map.get(day)
    if (list) list.push(row)
    else map.set(day, [row])
  }
  return [...map.entries()]
    .sort(([a], [b]) => {
      if (a === null) return 1
      if (b === null) return -1
      return newestFirst ? b.localeCompare(a) : a.localeCompare(b)
    })
    .map(([day, rows]) => ({ day, rows }))
}

export function buildLists(
  projects: readonly SourceLike[],
  inbox: { path: string; tasks: readonly Task[] } | null,
  today: string,
): Lists {
  const row = (task: Task, path: string, project: Row['project']): Row => ({
    task, path, project, lateDays: task.when === null ? 0 : Math.max(0, Math.round((utc(today) - utc(task.when)) / DAY_MS)),
  })
  const sorted = projects.slice().sort(byName)
  const active = sorted.filter((p) => p.status === 'aktiv')

  const inboxRows: Row[] = []
  const todayRows: Row[] = []
  const planned: { day: string | null; row: Row }[] = []
  const done: { day: string | null; row: Row }[] = []
  const anytime: Group[] = []
  const side: SideProject[] = []

  for (const t of inbox?.tasks ?? []) {
    if (!inbox) break
    if (t.state === 'done') { done.push({ day: t.doneOn, row: row(t, inbox.path, null) }); continue }
    if (!isOpen(t)) continue
    const r = row(t, inbox.path, null)
    const day = plannedDay(t, today)
    if (isToday(t, today)) todayRows.push(r)
    else if (day !== null) planned.push({ day, row: r })
    else inboxRows.push(r)
  }
  for (const p of active) {
    const rows: Row[] = []
    let open = 0
    for (const t of p.tasks) {
      if (!isOpen(t)) continue
      open++
      const r = row(t, p.path, { name: p.name, color: p.color })
      const day = plannedDay(t, today)
      if (isToday(t, today)) todayRows.push(r)
      else if (day !== null) planned.push({ day, row: r })
      else rows.push(r)
    }
    if (rows.length) anytime.push({ path: p.path, name: p.name, color: p.color, rows })
    if (open > 0) side.push({ path: p.path, name: p.name, color: p.color, ...progress(p.tasks), open })
  }
  // Logbuch: auch pausierte, abgeschlossene und archivierte Projekte
  for (const p of sorted) {
    for (const t of p.tasks) if (t.state === 'done') done.push({ day: t.doneOn, row: row(t, p.path, { name: p.name, color: p.color }) })
  }

  const plannedGroups = byDay(planned, false)
  return {
    inbox: inboxRows,
    today: todayRows,
    planned: plannedGroups,
    anytime,
    logbook: byDay(done, true),
    projects: side,
    counts: {
      eingang: inboxRows.length,
      heute: todayRows.length,
      geplant: planned.length,
      jederzeit: anytime.reduce((n, g) => n + g.rows.length, 0),
    },
  }
}

/** Überschrift für einen Tag: Heute, Morgen, Gestern, sonst Wochentag und Datum (mit Jahr, wenn es ein anderes ist). */
export function dayHeading(iso: string, today: string): string {
  const diff = Math.round((utc(iso) - utc(today)) / DAY_MS)
  if (diff === 0) return 'Heute'
  if (diff === 1) return 'Morgen'
  if (diff === -1) return 'Gestern'
  const sameYear = iso.slice(0, 4) === today.slice(0, 4)
  return new Date(utc(iso)).toLocaleDateString('de-DE', {
    weekday: 'long', day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC',
  })
}

export function lateLabel(days: number): string | null {
  if (days <= 0) return null
  return days === 1 ? 'seit gestern' : `seit ${days} Tagen`
}
