// Texte wie in Notilla (RelativeDate, KeywordOverview, AppModel.editedLabel).

const MONTHS_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.']
const MONTHS_LONG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

export function countLabel(notes: number, works = 0): string {
  const n = notes === 1 ? '1 Notiz' : `${notes} Notizen`
  if (works === 0) return n
  const w = works === 1 ? '1 Werk' : `${works} Werke`
  return notes === 0 ? w : `${n} · ${w}`
}

export function headCount(n: number): string {
  return n === 1 ? '1 Stichwort' : `${n} Stichworte`
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

function yesterdayOf(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
}

function dayText(d: Date, year: boolean): string {
  const s = `${d.getDate()}. ${MONTHS_SHORT[d.getMonth()]}`
  return year ? `${s} ${d.getFullYear()}` : s
}

/** „gerade eben“, „vor 5 Min.“, „vor 2 Std.“, „gestern“, „3. Okt.“, anderes Jahr „24. Dez. 2025“. */
export function relativeText(ms: number, now: Date): string {
  const date = new Date(ms)
  const secs = (now.getTime() - ms) / 1000
  if (sameDay(date, now)) {
    if (secs < 60) return 'gerade eben'
    if (secs < 3600) return `vor ${Math.floor(secs / 60)} Min.`
    return `vor ${Math.floor(secs / 3600)} Std.`
  }
  if (secs > 0 && sameDay(date, yesterdayOf(now))) return 'gestern'
  return dayText(date, date.getFullYear() !== now.getFullYear())
}

export function lastLabel(ms: number | null, now: Date): string {
  return ms === null ? '' : `zuletzt ${relativeText(ms, now)}`
}

function hm(d: Date): string {
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function editedLabel(ms: number, now: Date): string {
  const d = new Date(ms)
  if (sameDay(d, now)) return `Bearbeitet heute, ${hm(d)}`
  if (sameDay(d, yesterdayOf(now))) return `Bearbeitet gestern, ${hm(d)}`
  const s = `Bearbeitet am ${d.getDate()}. ${MONTHS_LONG[d.getMonth()]}`
  return d.getFullYear() === now.getFullYear() ? s : `${s} ${d.getFullYear()}`
}

/** „5. Okt. 2026“ */
export function dateShort(ms: number): string {
  return dayText(new Date(ms), true)
}

/** „1. März 2026, 08:07“ */
export function infoDate(ms: number): string {
  const d = new Date(ms)
  return `${dayText(d, true)}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Voller Zeitpunkt für Tooltips. */
export function fullDate(ms: number): string {
  const d = new Date(ms)
  return `${d.getDate()}. ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}, ${hm(d)} Uhr`
}
