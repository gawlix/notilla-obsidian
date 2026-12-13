// Canvas-Seite ohne Obsidian: welche Dateien, Suche, Name für ein neues Canvas (Notilla: CanvasArea).
import { isExcluded } from './data.ts'

export interface CanvasRow {
  path: string
  /** Dateiname ohne `.canvas`. */
  name: string
  /** Ordner, '' = oberste Ebene. */
  folder: string
  mtime: number
}

export interface CanvasFileLike {
  path: string
  extension: string
  mtime: number
}

export const EMPTY_CANVAS = '{"nodes":[],"edges":[]}'

/** Alle Canvas ohne `.obsidian/` und ausgeschlossene Ordner, neueste zuerst. */
export function canvasRows(files: readonly CanvasFileLike[], exclude: readonly string[]): CanvasRow[] {
  return files
    .filter((f) => f.extension === 'canvas' && !f.path.startsWith('.obsidian/') && !isExcluded(f.path, exclude))
    .map((f) => {
      const slash = f.path.lastIndexOf('/')
      const file = slash >= 0 ? f.path.slice(slash + 1) : f.path
      return { path: f.path, name: file.replace(/\.canvas$/, ''), folder: slash >= 0 ? f.path.slice(0, slash) : '', mtime: f.mtime }
    })
    .sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name, 'de'))
}

const fold = (s: string) => s.normalize('NFC').toLowerCase()

export function filterCanvases(rows: readonly CanvasRow[], query: string): CanvasRow[] {
  const q = fold(query.trim())
  if (q === '') return [...rows]
  return rows.filter((r) => fold(r.name).includes(q) || fold(r.folder).includes(q))
}

/** „Unbenannt.canvas“, sonst „Unbenannt 1.canvas“, „Unbenannt 2.canvas“ … im Ordner. */
export function newCanvasPath(folder: string, taken: ReadonlySet<string>): string {
  const dir = folder === '' ? '' : `${folder}/`
  for (let i = 0; ; i++) {
    const path = `${dir}Unbenannt${i === 0 ? '' : ` ${i}`}.canvas`
    if (!taken.has(path)) return path
  }
}
