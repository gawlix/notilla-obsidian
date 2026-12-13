// Übersicht und Seite je Art: filtern, sortieren, zählen (Notilla: LiteraturePage.swift).
import { compareNames, fold } from '../keywords.ts'
import { dateShort } from '../labels.ts'
import {
  KIND_ORDER, kindInfo, STATUSES, statusChoices, statusLabel, UNIT_SINGLE, type CustomKind, type Status, type Unit,
} from './kinds.ts'
import { isDay, progressUnit, shownProgress, type Work } from './work.ts'

export type LitSort = 'recent' | 'title' | 'creator' | 'year' | 'status' | 'progress' | 'keywords' | 'zettel' | 'rating' | 'runs' | 'platform'
export const LIT_SORT_LABELS: Record<LitSort, string> = {
  recent: 'Zuletzt', title: 'Titel', creator: 'Autor', year: 'Jahr', status: 'Status', progress: 'Fortschritt',
  keywords: 'Stichworte', zettel: 'Zettel', rating: 'Bewertung', runs: 'Durchgänge', platform: 'Plattform',
}
/** Im Menü „Sortieren“. */
export const SORT_MENU: readonly LitSort[] = ['recent', 'title', 'creator', 'year']

export function matchesQuery(w: Work, q: string): boolean {
  const t = fold(q.trim())
  if (t === '') return true
  return [w.title, w.subtitle, w.author, w.year, ...w.keywords].some((x) => fold(x).includes(t))
}

export function filterWorks(works: readonly Work[], f: { kind?: string | null; status?: Status | null; query?: string }): Work[] {
  return works.filter((w) => (f.kind == null || w.kind === f.kind) && (f.status == null || w.status === f.status)
    && matchesQuery(w, f.query ?? ''))
}

function byTitle(a: Work, b: Work): number {
  return compareNames(a.title, b.title) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
}

/** Werte zuerst, ohne Wert ans Ende, gleich: nach Titel. */
function optional<T>(x: T | null, y: T | null, cmp: (x: T, y: T) => number, a: Work, b: Work): number {
  if (x !== null && y !== null) return cmp(x, y) || byTitle(a, b)
  if (x !== null) return -1
  if (y !== null) return 1
  return byTitle(a, b)
}

const text = (s: string): string | null => (s.trim() === '' ? null : s)
const desc = (x: number, y: number): number => y - x

function progressRank(w: Work, custom: readonly CustomKind[]): number {
  switch (w.status) {
    case 'fertig': return 3
    case 'dabei': return 1 + fraction(w, custom)
    case 'vorgemerkt': return 0
    default: return -1
  }
}

function fraction(w: Work, custom: readonly CustomKind[]): number {
  const p = shownProgress(w, custom)
  return p && p.total !== null && p.total > 0 ? Math.min(1, p.current / p.total) : 0
}

/** Natürliche Richtung (Titel, Autor, Status A–Z; Zuletzt, Jahr, Zahlen das Größte zuerst); `reverse` dreht alles um. */
export function sortWorks(works: readonly Work[], sort: LitSort,
  opts: { reverse?: boolean; zettel?: (w: Work) => number; custom?: readonly CustomKind[] } = {}): Work[] {
  const z = opts.zettel ?? (() => 0)
  const custom = opts.custom ?? []
  const year = (w: Work): number | null => (/^\d{1,4}/.test(w.year) ? Number(/^\d{1,4}/.exec(w.year)![0]) : null)
  const firstKeyword = (w: Work): string | null => [...w.keywords].sort(compareNames)[0] ?? null
  const list = [...works].sort((a, b) => {
    switch (sort) {
      case 'recent': return b.mtime - a.mtime || byTitle(a, b)
      case 'title': return byTitle(a, b)
      case 'creator': return optional(text(a.author), text(b.author), compareNames, a, b)
      case 'year': return optional(year(a), year(b), desc, a, b)
      case 'status': {
        const rank = (w: Work): number | null => (w.status === null ? null : STATUSES.indexOf(w.status))
        return optional(rank(a), rank(b), (x, y) => x - y, a, b)
      }
      case 'progress': return progressRank(b, custom) - progressRank(a, custom) || byTitle(a, b)
      case 'keywords': return optional(firstKeyword(a), firstKeyword(b), compareNames, a, b)
      case 'zettel': return z(b) - z(a) || byTitle(a, b)
      case 'rating': return optional(a.rating, b.rating, desc, a, b)
      case 'runs': return b.finished.length - a.finished.length || byTitle(a, b)
      case 'platform': return optional(text(a.platform), text(b.platform), compareNames, a, b)
    }
  })
  return opts.reverse ? list.reverse() : list
}

/** Arten in Reiter-Reihenfolge: feste ohne Gesetz, dann eigene (ohne Gesetzes-Arten, die filtert der Aufrufer über die Werke). */
export function kindOrder(custom: readonly CustomKind[]): string[] {
  return [...KIND_ORDER, ...custom.map((c) => c.id)]
}

const plural = (id: string, custom: readonly CustomKind[]): string => kindInfo(id, custom)?.plural ?? id

export function kindTabs(works: readonly Work[], custom: readonly CustomKind[], hidden: ReadonlySet<string> = new Set()):
  { id: string | null; label: string; count: number }[] {
  const tabs: { id: string | null; label: string; count: number }[] = [{ id: null, label: 'Alle', count: works.length }]
  for (const id of kindOrder(custom)) {
    if (hidden.has(id)) continue
    tabs.push({ id, label: plural(id, custom), count: works.filter((w) => w.kind === id).length })
  }
  return tabs
}

export interface Shelf { kind: string | null; label: string; works: Work[] }

export function kindShelves(works: readonly Work[], sort: LitSort, custom: readonly CustomKind[],
  zettel?: (w: Work) => number): Shelf[] {
  const list = sortWorks(works, sort, { custom, ...(zettel ? { zettel } : {}) })
  const out: Shelf[] = []
  for (const id of [...kindOrder(custom), null]) {
    const ws = list.filter((w) => w.kind === id)
    if (ws.length > 0) out.push({ kind: id, label: id === null ? 'Ohne Art' : plural(id, custom), works: ws })
  }
  return out
}

export function listGroups(works: readonly Work[], kind: string | null, sort: LitSort, custom: readonly CustomKind[]):
  { title: string | null; works: Work[] }[] {
  if (kind !== null) {
    const list = sortWorks(works, sort, { custom })
    return list.length === 0 ? [] : [{ title: null, works: list }]
  }
  return kindShelves(works, sort, custom).map((s) => ({ title: s.label, works: s.works }))
}

export const sourcesText = (n: number): string => `${n} ${n === 1 ? 'Quelle' : 'Quellen'}`

export function overviewLine(works: readonly Work[], zettelTotal: number): string {
  const active = works.filter((w) => w.status === 'dabei').length
  return `${sourcesText(works.length)} · ${active} gerade dabei · ${zettelTotal} Zettel daraus`
}

/** „6 Bücher · 4 auf der Leseliste · 1 am Lesen · 1 gelesen“ (Stufen ohne Werk fallen weg). */
export function kindLine(kind: string, works: readonly Work[], custom: readonly CustomKind[]): string {
  const info = kindInfo(kind, custom)
  const ws = works.filter((w) => w.kind === kind)
  const parts = [`${ws.length} ${ws.length === 1 ? info?.singular ?? kind : info?.plural ?? kind}`]
  for (const s of STATUSES) {
    const n = ws.filter((w) => w.status === s).length
    if (n === 0) continue
    const label = statusLabel(s, kind, custom)
    parts.push(`${n} ` + (s === 'vorgemerkt' ? `auf der ${label}` : label.charAt(0).toLowerCase() + label.slice(1)))
  }
  return parts.join(' · ')
}

export interface StatusChip { status: Status | null; label: string; count: number }

export function statusChips(kind: string, works: readonly Work[], selected: Status | null, custom: readonly CustomKind[]): StatusChip[] {
  const ws = works.filter((w) => w.kind === kind)
  const stages = statusChoices(kind, null, custom)
  const chips: StatusChip[] = [{ status: null, label: 'Alle', count: ws.length }]
  for (const s of STATUSES) {
    const n = ws.filter((w) => w.status === s).length
    if (stages.includes(s) || n > 0 || s === selected) chips.push({ status: s, label: statusLabel(s, kind, custom), count: n })
  }
  return chips
}

function short(unit: Unit | null, current: number, total: number | null): string {
  const tail = total === null ? '' : `/${total}`
  switch (unit) {
    case 'seiten': return `S. ${current}`
    case 'folgen': return `Folge ${current}`
    case 'minuten': return `${current} Min.`
    case 'kapitel': return `Kap. ${current}${tail}`
    case 'staffeln': return `St. ${current}${tail}`
    case 'paragraphen': return `§ ${current}${tail}`
    default: return `${current}`
  }
}

/** Liste: „Kap. 4/12“, „St. 2/5“, „S. 96“; fertig „fertig“; sonst „–“; Filme ''. */
export function progressText(w: Work, custom: readonly CustomKind[]): string {
  const info = w.kind === null ? null : kindInfo(w.kind, custom)
  if (info && !info.tracksProgress) return ''
  if (w.status === 'fertig') return 'fertig'
  const p = shownProgress(w, custom)
  if (w.status !== 'dabei' || p === null) return '–'
  return short(progressUnit(w, custom), p.current, p.total)
}

/** Werkseite: „Kapitel 4 von 12“; ohne Zahlen „Kapitel eintragen“ bzw. „Fortschritt eintragen“. */
export function progressLong(w: Work, custom: readonly CustomKind[]): string {
  const unit = progressUnit(w, custom)
  const p = shownProgress(w, custom)
  if (p === null) return unit === 'kapitel' ? 'Kapitel eintragen' : 'Fortschritt eintragen'
  const tail = p.total === null ? '' : ` von ${p.total}`
  if (unit === 'minuten') return `${p.current}${tail} Min.`
  if (unit === 'paragraphen') return `§ ${p.current}${tail}`
  return unit === null ? `${p.current}${tail}` : `${UNIT_SINGLE[unit]} ${p.current}${tail}`
}

/** Balken: fertig voll, dabei nach Anteil, sonst leer. */
export function progressFraction(w: Work, custom: readonly CustomKind[]): number {
  if (w.status === 'fertig') return 1
  return w.status === 'dabei' ? fraction(w, custom) : 0
}

export const runsText = (w: Work): string => (w.finished.length === 0 ? '–' : `${w.finished.length}×`)

export function dayLabel(day: string): string {
  if (!isDay(day)) return day
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return dateShort(new Date(y, m - 1, d).getTime())
}

/** Letztes Enddatum („14. Okt. 2026“), nur wenn fertig. */
export function finishedText(w: Work): string | null {
  const last = w.finished[w.finished.length - 1]
  return w.status === 'fertig' && last !== undefined ? dayLabel(last) : null
}

const PALETTE = [0x2F4858, 0x8C3B2E, 0x1F2A44, 0x9A7B1F, 0x2E6F6A, 0x3E5C76, 0x3A3A3D, 0x7B4B94, 0xB5562E, 0x4F6B3A, 0x6B4E3D, 0x5B6C8F]

/** Farbe eines Covers ohne Bild (FNV-1a über den Titel, NFC, klein). */
export function placeholderColor(title: string): string {
  let h = 0xcbf29ce484222325n
  for (const b of new TextEncoder().encode(title.normalize('NFC').toLowerCase())) {
    h ^= BigInt(b)
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn
  }
  const c = PALETTE[Number(h % BigInt(PALETTE.length))] ?? 0x3A3A3D
  return '#' + c.toString(16).padStart(6, '0')
}

export type TableColumn = 'creator' | 'progress' | 'rating' | 'runs' | 'platform' | 'keywords' | 'zettel'
const COL_WIDTH: Record<TableColumn, number> = { creator: 120, progress: 140, rating: 96, runs: 100, platform: 104, keywords: 150, zettel: 50 }
const TABLE = { cover: 36, status: 110, gap: 12, padding: 16, titleMin: 140 }

/** Sichtbare Spalten neben Cover, Titel und Status; bei Platzmangel fallen Stichworte, Zettel, Durchgänge, Plattform, Autor. */
export function tableColumns(kind: string, width: number, custom: readonly CustomKind[]): Set<TableColumn> {
  const info = kindInfo(kind, custom)
  const cols = new Set<TableColumn>(Object.keys(COL_WIDTH) as TableColumn[])
  if (info && !info.tracksProgress) cols.delete('progress')
  if (!info || info.platforms.length === 0) cols.delete('platform')
  const room = (): number => {
    const fixed = TABLE.cover + TABLE.status + [...cols].reduce((s, c) => s + COL_WIDTH[c], 0)
    return width - 2 * TABLE.padding - fixed - (cols.size + 2) * TABLE.gap
  }
  for (const drop of ['keywords', 'zettel', 'runs', 'platform', 'creator'] as const) {
    if (room() < TABLE.titleMin) cols.delete(drop)
  }
  return cols
}
