// Ein Werk aus dem Frontmatter lesen (Notilla: Work.from, Literature.isWork, WorkProgress).
import { keywordsOf } from '../keywords.ts'
import {
  isLawKind, kindInfo, parseStatus, parseUnit, resolveKind, unitKey, type CustomKind, type Status, type Unit,
} from './kinds.ts'

export interface Progress { current: number; total: number | null }

export interface Work {
  path: string
  title: string
  /** Feste Art (`buch`) oder Kennung einer eigenen Art; null ohne Art. */
  kind: string | null
  status: Status | null
  author: string
  year: string
  subtitle: string
  platform: string
  link: string
  buy: string
  rating: number | null
  /** `beendet`: Daten der Durchgänge, aufsteigend. */
  finished: string[]
  progress: Progress | null
  chapters: Progress | null
  seasons: Progress | null
  unitChoice: Unit | null
  /** Dateiname des Covers ('' ohne). */
  cover: string
  keywords: string[]
  recommended: string
  started: string
  mtime: number
}

const nfc = (s: string): string => s.normalize('NFC')

/** Frontmatter mit kleingeschriebenen Schlüsseln (NFC); bei Doppeln zählt der erste. */
function lowerKeys(fm: Record<string, unknown> | undefined): Map<string, unknown> {
  const m = new Map<string, unknown>()
  if (!fm) return m
  for (const [k, v] of Object.entries(fm)) {
    const key = nfc(k).toLowerCase()
    if (!m.has(key)) m.set(key, v)
  }
  return m
}

function scalar(v: unknown): string {
  // Auch Listen in Listen: YAML liest [[x]] ohne Anführungszeichen als [["x"]]
  let x: unknown = v
  while (Array.isArray(x)) x = x[0]
  if (typeof x === 'string') return x.trim()
  if (typeof x === 'number' && Number.isFinite(x)) return String(x)
  return ''
}

function hasValue(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(hasValue)
  return scalar(v) !== ''
}

function folderOf(path: string): string {
  const i = path.lastIndexOf('/')
  return i < 0 ? '' : path.slice(0, i)
}

function titleOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return name.toLowerCase().endsWith('.md') ? name.slice(0, -3) : name
}

/** Ein Werk ist eine `.md` direkt im Literatur-Ordner mit `art` (Oscar, 10.12.); Zettel mit `quelle` nur mit bekannter Art; nie ein Gesetz. */
export function isWorkFile(path: string, folder: string, fm: Record<string, unknown> | undefined,
  custom: readonly CustomKind[]): boolean {
  const p = nfc(path)
  if (!p.toLowerCase().endsWith('.md')) return false
  if (folderOf(p) !== nfc(folder).replace(/^\/+|\/+$/g, '')) return false
  const props = lowerKeys(fm)
  const kind = resolveKind(scalar(props.get('art')), custom)
  if (kind !== null) return !isLawKind(kind, custom)
  if (hasValue(props.get('quelle'))) return false
  return hasValue(props.get('art'))
}

/** `142/230`, `142 / 230`, `142 von 230` oder `142`. */
export function parseProgress(raw: unknown): Progress | null {
  const s = scalar(raw).toLowerCase().replace(/von/g, '/')
  if (s === '') return null
  const parts = s.split('/').map((x) => x.trim())
  if (parts.length > 2) return null
  const int = (x: string): number | null => (/^\d+$/.test(x) ? Number(x) : null)
  const current = int(parts[0] ?? '')
  if (current === null) return null
  if (parts.length === 1 || parts[1] === '') return { current, total: null }
  const total = int(parts[1] ?? '')
  return total === null ? null : { current, total }
}

export const isDay = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s)

/** `beendet`: Daten aufsteigend, Nicht-Daten davor in ihrer Reihenfolge, ohne Doppel. */
export function parseFinishes(raw: unknown): string[] {
  const list = (Array.isArray(raw) ? raw : [raw]).map(scalar).filter((s) => s !== '')
  const unique = [...new Set(list)]
  return [...unique.filter((s) => !isDay(s)), ...unique.filter(isDay).sort()]
}

/** `![[x.jpg]]`, `[[Ordner/x.jpg|a]]`, Pfad → Linkziel (mit Ordner, wenn einer dasteht). */
export function coverName(raw: string): string {
  let v = raw.trim()
  if (v.startsWith('!')) v = v.slice(1)
  if (v.startsWith('[[') && v.endsWith(']]')) v = v.slice(2, -2)
  v = (v.split('|')[0] ?? '').split('#')[0] ?? ''
  return v.trim()
}

function rating(raw: unknown): number | null {
  const s = scalar(raw)
  if (!/^\d$/.test(s)) return null
  const n = Number(s)
  return n >= 1 && n <= 5 ? n : null
}

export function readWork(path: string, fm: Record<string, unknown> | undefined, mtime: number,
  custom: readonly CustomKind[]): Work {
  const p = nfc(path)
  const props = lowerKeys(fm)
  const get = (k: string): string => scalar(props.get(k))
  const cover = get('cover')
  return {
    path: p,
    title: titleOf(p),
    kind: resolveKind(get('art'), custom),
    status: parseStatus(get('status')),
    author: get('autor'),
    year: get('jahr'),
    subtitle: get('untertitel'),
    platform: get('plattform'),
    link: get('link'),
    buy: get('kaufen'),
    rating: rating(props.get('bewertung')),
    finished: parseFinishes(props.get('beendet') ?? null),
    progress: parseProgress(props.get('fortschritt')),
    chapters: parseProgress(props.get('kapitel')),
    seasons: parseProgress(props.get('staffel')),
    unitChoice: parseUnit(get('einheit')),
    cover: cover === '' ? '' : coverName(cover),
    keywords: keywordsOf(fm),
    recommended: get('empfohlen'),
    started: get('begonnen'),
    mtime,
  }
}

/** Einheit des Fortschritts (Notilla Work.progressUnit); null bei Filmen und ohne Art und Zahlen. */
export function progressUnit(w: Work, custom: readonly CustomKind[]): Unit | null {
  const info = w.kind === null ? null : kindInfo(w.kind, custom)
  if (info && !info.tracksProgress) return null
  if (w.unitChoice !== null) return w.unitChoice
  const preferred = info?.custom ? info.units[0] ?? null : null
  if (w.chapters !== null && preferred !== 'staffeln') return 'kapitel'
  if (w.seasons !== null && preferred !== 'kapitel') return 'staffeln'
  if (w.progress !== null) {
    if (preferred !== null && unitKey(preferred) === 'fortschritt') return preferred
    return info ? oldUnit(info.base) : null
  }
  return preferred ?? info?.units[0] ?? null
}

function oldUnit(base: string): Unit {
  switch (base) {
    case 'buch': case 'artikel': case 'dokument': return 'seiten'
    case 'serie': case 'podcast': return 'folgen'
    case 'gesetz': return 'paragraphen'
    default: return 'minuten'
  }
}

export function progressIn(w: Work, unit: Unit | null): Progress | null {
  if (unit === 'kapitel') return w.chapters
  if (unit === 'staffeln') return w.seasons
  return w.progress
}

export function shownProgress(w: Work, custom: readonly CustomKind[]): Progress | null {
  const info = w.kind === null ? null : kindInfo(w.kind, custom)
  if (info && !info.tracksProgress) return null
  return progressIn(w, progressUnit(w, custom))
}

export function progressKey(w: Work, custom: readonly CustomKind[]): 'kapitel' | 'staffel' | 'fortschritt' {
  return unitKey(progressUnit(w, custom) ?? 'seiten')
}

export function progressValue(p: Progress): string {
  return p.total === null ? String(p.current) : `${p.current}/${p.total}`
}
