// Aufgaben-Zeilen einer Notiz für den Bereich „Aufgaben“ der Suche.
import { inline } from '../keyword-page.ts'

export type NoteTask = { line: number; text: string; done: boolean }

const TASK = /^\s*(?:>\s*)*[-*+]\s+\[(.)\]\s+(.*)$/

export function taskLines(doc: string): NoteTask[] {
  const out: NoteTask[] = []
  let fence: string | null = null
  doc.split(/\r?\n/).forEach((raw, line) => {
    const f = /^\s*(```+|~~~+)/.exec(raw)
    if (fence !== null) { if (f && raw.trim().startsWith(fence)) fence = null; return }
    if (f) { fence = f[1] ?? '```'; return }
    const m = TASK.exec(raw)
    if (!m) return
    const text = inline(m[2] ?? '')
    if (text !== '') out.push({ line, text, done: (m[1] ?? ' ') !== ' ' })
  })
  return out
}
