// „Könnte passen“: Stellen, an denen der Titel einer Notiz als ganzes Wort steht, ohne verlinkt zu sein.

export interface Mention { line: number; from: number; to: number; text: string; sentence: string }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Bereiche einer Zeile, in denen nichts gefunden werden darf: Links, Code, URLs. */
function masked(line: string): [number, number][] {
  const out: [number, number][] = []
  const re = /!?\[\[[^\]]*\]\]|`[^`]*`|!?\[[^\]]*\]\([^)]*\)|<https?:[^>]*>|\bhttps?:\/\/\S+/g
  for (const m of line.matchAll(re)) out.push([m.index, m.index + m[0].length])
  return out
}

function sentenceAround(line: string, from: number, to: number): string {
  let start = 0
  for (const m of line.slice(0, from).matchAll(/[.!?]\s+/g)) start = m.index + m[0].length
  const rest = /[.!?](\s|$)/.exec(line.slice(to))
  const end = rest ? to + rest.index + 1 : line.length
  return line.slice(start, end).replace(/^[\s>*+-]+/, '').trim()
}

export function findMentions(doc: string, titles: readonly string[]): Mention[] {
  const forms = [...new Set(titles.flatMap((t) => [t.normalize('NFC'), t.normalize('NFD')]).filter((t) => t.trim() !== ''))]
    .sort((a, b) => b.length - a.length)
  if (forms.length === 0) return []
  // Ohne Lookbehind (iOS < 16.4): das Zeichen davor wird mitgefangen
  const re = new RegExp(`(^|[^\\p{L}\\p{N}_\\p{M}])(${forms.map(escape).join('|')})(?![\\p{L}\\p{N}_\\p{M}])`, 'giu')
  const out: Mention[] = []
  const lines = doc.split('\n')
  let offset = 0
  let fence: string | null = null
  let inFront = lines[0]?.trimEnd() === '---'
  lines.forEach((raw, i) => {
    const lineStart = offset
    offset += raw.length + 1
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
    if (inFront) {
      if (i > 0 && (line.trimEnd() === '---' || line.trimEnd() === '...')) inFront = false
      return
    }
    const f = /^\s*(```+|~~~+)/.exec(line)
    if (fence !== null) { if (f && f[1]?.startsWith(fence)) fence = null; return }
    if (f) { fence = f[1] ?? '```'; return }
    const skip = masked(line)
    for (const m of line.matchAll(re)) {
      const text = m[2] ?? ''
      const a = m.index + (m[1]?.length ?? 0)
      const b = a + text.length
      if (skip.some(([x, y]) => a < y && b > x)) continue
      out.push({ line: i, from: lineStart + a, to: lineStart + b, text, sentence: sentenceAround(line, a, b) })
    }
  })
  return out
}

export function linkReplacement(found: string, title: string): string {
  return found === title ? `[[${title}]]` : `[[${title}|${found}]]`
}
