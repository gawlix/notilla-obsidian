// Notiz-Info und Aufgaben (Notilla: NoteInfoTool, NoteTasksTool).
import type { Change } from './write.ts'

function body(doc: string): string {
  if (!doc.startsWith('---')) return doc
  const m = /^---\r?\n[\s\S]*?\r?\n(---|\.\.\.)[ \t]*(\r?\n|$)/.exec(doc)
  return m ? doc.slice(m[0].length) : doc
}

export function noteStats(doc: string): { words: number; chars: number; minutes: number | null } {
  const text = body(doc).replace(/^(\s*)([-*+]|\d+[.)])\s+\[.\]\s+/gm, '$1').trim()
  const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-_]*/gu) ?? []).length
  return { words, chars: text.length, minutes: words ? Math.ceil(words / 200) : null }
}

/** Fälligkeit im Tasks-Format „📅 2026-12-24“ als ISO-Datum. */
export function dueOf(line: string): string | null {
  return /📅\s*(\d{4}-\d{2}-\d{2})/u.exec(line)?.[1] ?? null
}

/** Offene Aufgabe in Zeile `line` abhaken; null, wenn sie dort nicht mehr offen steht. Mit `expected` (der Zeilentext
 * beim Zeichnen): steht dort ein anderer Text, gilt die nächstgelegene Zeile mit genau diesem Text, sonst null. */
export function toggleTaskChange(doc: string, line: number, expected?: string): Change | null {
  const lines = doc.split('\n')
  let target = line
  if (expected !== undefined && lines[line] !== expected) {
    target = -1
    for (let d = 1; d < lines.length && target === -1; d++) {
      if (lines[line - d] === expected) target = line - d
      else if (lines[line + d] === expected) target = line + d
    }
    if (target === -1) return null
  }
  const text = lines[target]
  if (text === undefined) return null
  let start = 0
  for (let i = 0; i < target; i++) start += (lines[i]?.length ?? 0) + 1
  const m = /^(\s*(?:[-*+]|\d+[.)])\s+\[) \]/.exec(text)
  if (!m) return null
  const at = start + (m[1]?.length ?? 0)
  return { from: at, to: at + 1, insert: 'x' }
}
