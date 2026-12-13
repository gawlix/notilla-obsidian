// Was eine Kachel der Stichwortseite zeigt (Notilla: KeywordOverview).
import { isWork, keywordName, normalizeKey, type KeywordEntry } from './keywords.ts'

export interface RecentNote { path: string; title: string }
export interface TileInfo { notes: number; works: number; recent: RecentNote[]; last: number | null }

export function titleOf(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1)
  return base.toLowerCase().endsWith('.md') ? base.slice(0, -3) : base
}

export function tileInfo(entry: KeywordEntry, mtime: (path: string) => number): TileInfo {
  const works = entry.paths.filter(isWork)
  const notes = entry.paths.filter((p) => !isWork(p))
  const recent = [...notes].sort((a, b) => mtime(b) - mtime(a)).slice(0, 2).map((path) => ({ path, title: titleOf(path) }))
  const last = entry.paths.length === 0 ? null : Math.max(...entry.paths.map(mtime))
  return { notes: notes.length, works: works.length, recent, last }
}

/** Name, den die Suche als neues Stichwort anbieten darf; null, wenn leer oder schon vorhanden. */
export function newFromQuery(query: string, all: readonly KeywordEntry[]): string | null {
  const name = keywordName(query.trim())
  if (name === null || name.trim() === '') return null
  const id = normalizeKey(name)
  return all.some((e) => e.id === id) ? null : name.trim().normalize('NFC')
}
