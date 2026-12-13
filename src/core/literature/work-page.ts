// Rechenregeln der Werkseite (Notilla: WorkDetailView, WorkQuotes).
import { kindInfo, type CustomKind } from './kinds.ts'
import { dayLabel } from './page.ts'
import type { Work } from './work.ts'
import { fundstelleOrder } from './zettel.ts'

/** Zeichen, die in Dateinamen nicht gehen (alle Systeme, auf denen der Tresor liegt). */
const BAD_NAME = /[\\/:*?"<>|#^[\]]/g

export function cleanTitle(raw: string): string {
  return raw.replace(BAD_NAME, ' ').replace(/\s+/g, ' ').trim()
}

function pastVerb(w: Work, custom: readonly CustomKind[]): string {
  switch (w.kind === null ? null : kindInfo(w.kind, custom)?.base ?? null) {
    case 'film': case 'serie': case 'video': return 'gesehen'
    case 'hörbuch': case 'podcast': return 'gehört'
    default: return 'gelesen'
  }
}

/** Durchgänge im Kopf: „Gelesen am 14. Okt. 2026“ oder „2× gelesen“; ohne Durchgang null. */
export function runsLabel(w: Work, custom: readonly CustomKind[]): string | null {
  const n = w.finished.length
  const verb = pastVerb(w, custom)
  if (n === 0) return null
  if (n === 1) return `${verb.charAt(0).toUpperCase()}${verb.slice(1)} am ${dayLabel(w.finished[0] as string)}`
  return `${n}× ${verb}`
}

/** Cover im Kopf: 132 breit, quadratische 170, Videos (quer) 260. */
export function heroCoverWidth(w: Work, custom: readonly CustomKind[]): number {
  const info = w.kind === null ? null : kindInfo(w.kind, custom)
  if (info?.base === 'video') return 260
  return info?.aspect === 1 ? 170 : 132
}

/** Dateiname eines neuen Zettels (ohne .md); `taken` enthält belegte Namen klein geschrieben. */
export function zettelName(title: string, workTitle: string, taken: ReadonlySet<string>): string {
  const base = (cleanTitle(title) || `Zettel aus ${cleanTitle(workTitle)}`).normalize('NFC')
  const used = new Set([...taken].map((t) => t.normalize('NFC').toLowerCase()))
  if (!used.has(base.toLowerCase())) return base
  let i = 2
  while (used.has(`${base} ${i}`.toLowerCase())) i++
  return `${base} ${i}`
}

export interface ZettelItem { path: string; place: string; mtime: number }
export type ZettelSort = 'place' | 'date'

/** „nach Fundstelle“: mit Fundstelle aufsteigend, Rest („Ohne Fundstelle“) neueste zuerst. „nach Datum“: alle neueste zuerst. */
export function sortZettel<T extends ZettelItem>(items: readonly T[], sort: ZettelSort): { placed: T[]; rest: T[] } {
  const newest = (a: T, b: T): number => b.mtime - a.mtime
  if (sort === 'date') return { placed: [...items].sort(newest), rest: [] }
  return {
    placed: items.filter((x) => x.place !== '').sort((a, b) => fundstelleOrder(a.place, b.place) || newest(a, b)),
    rest: items.filter((x) => x.place === '').sort(newest),
  }
}
