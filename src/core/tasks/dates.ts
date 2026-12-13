// Deutsche Datumswörter im Aufgabentext finden (für die Schnelleingabe): heute, Freitag, in 3 Tagen, 15.12., bis …

export interface DateHit { from: number; to: number; iso: string; kind: 'when' | 'due' }

const DAY_MS = 86_400_000
const WEEKDAYS = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag']
const MONTHS = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember']

const EXPR = [
  'übermorgen', 'heute', 'morgen',
  `(?:${WEEKDAYS.join('|')})`,
  'nächste\\s+woche',
  'in\\s+\\d{1,3}\\s+(?:tagen|tage|tag|wochen|woche)',
  `\\d{1,2}\\.\\s?(?:${MONTHS.join('|')})(?:\\s+\\d{4})?`,
  '\\d{1,2}\\.\\d{1,2}\\.(?:\\d{4})?',
].join('|')
// Ohne Lookbehind (iOS < 16.4): das Zeichen davor wird mitgefangen und beim Treffer abgezogen
const PATTERN = new RegExp(`(^|\\s)(bis\\s+)?(${EXPR})(?=$|[\\s,;:!?)]|\\.(?!\\d))`, 'giu')

function toUtc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}
function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

export function isoAdd(iso: string, days: number): string {
  return fromUtc(toUtc(iso) + days * DAY_MS)
}

/** Gültiges Datum oder null; ohne Jahr: dieses Jahr, wenn heute oder später, sonst nächstes. */
function dayMonth(day: number, month: number, year: number | null, today: string): string | null {
  const y0 = year ?? Number(today.slice(0, 4))
  const make = (y: number): string | null => {
    const ms = Date.UTC(y, month - 1, day)
    const d = new Date(ms)
    return d.getUTCFullYear() === y && d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? fromUtc(ms) : null
  }
  const iso = make(y0)
  if (iso === null || year !== null || iso >= today) return iso
  return make(y0 + 1)
}

function resolve(expr: string, today: string): string | null {
  const e = expr.toLocaleLowerCase('de').replace(/\s+/g, ' ')
  if (e === 'heute') return today
  if (e === 'morgen') return isoAdd(today, 1)
  if (e === 'übermorgen') return isoAdd(today, 2)
  const wd = WEEKDAYS.indexOf(e)
  const now = new Date(toUtc(today)).getUTCDay()
  if (wd >= 0) return isoAdd(today, ((wd - now + 7) % 7) || 7)
  if (e === 'nächste woche') return isoAdd(today, ((1 - now + 7) % 7) || 7)
  const rel = /^in (\d+) (tag|tage|tagen|woche|wochen)$/.exec(e)
  if (rel) return isoAdd(today, Number(rel[1]) * (rel[2]?.startsWith('woche') ? 7 : 1))
  const named = /^(\d{1,2})\. ?([a-zä]+)(?: (\d{4}))?$/.exec(e)
  if (named) return dayMonth(Number(named[1]), MONTHS.indexOf(named[2] ?? '') + 1, named[3] ? Number(named[3]) : null, today)
  const num = /^(\d{1,2})\.(\d{1,2})\.(\d{4})?$/.exec(e)
  if (num) return dayMonth(Number(num[1]), Number(num[2]), num[3] ? Number(num[3]) : null, today)
  return null
}

export function findDates(text: string, today: string): DateHit[] {
  const out: DateHit[] = []
  for (const m of text.matchAll(PATTERN)) {
    const iso = resolve(m[3] ?? '', today)
    if (iso === null) continue
    const from = (m.index ?? 0) + (m[1]?.length ?? 0)
    out.push({ from, to: (m.index ?? 0) + m[0].length, iso, kind: m[2] ? 'due' : 'when' })
  }
  return out
}
