// Auszüge für die Trefferliste: reiner Text ohne Markdown, die Fundstelle markiert (wie NoteIndex.textExcerpt).
import { inline, stripFrontmatter } from '../keyword-page.ts'
import { fold, tokenize } from './text.ts'

/** Markierung aus dem privaten Unicode-Bereich, kommt in Notizen nicht vor (wie Notilla). */
export const MARK_OPEN = ''
export const MARK_CLOSE = ''
const BEFORE = 60
const AFTER = 160

/** Notiztext ohne Frontmatter und Markdown-Zeichen, NFC, Leerraum zu je einem Leerzeichen. */
export function plainText(doc: string): string {
  const out: string[] = []
  for (const raw of stripFrontmatter(doc.normalize('NFC')).split(/\r?\n/)) {
    const line = raw.trim()
    if (line === '' || /^(```+|~~~+)/.test(line) || /^(---+|\*\*\*+|___+)$/.test(line) || /^\|[\s:|-]+\|?$/.test(line)) continue
    let text = line.replace(/^#{1,6}\s+/, '').replace(/^(>\s?)+/, '').replace(/^\[![^\]]+\][+-]?\s*/, '')
      .replace(/^([-*+]|\d+[.)])\s+(\[.\]\s+)?/, '')
    if (line.startsWith('|')) text = text.replace(/\|/g, ' ')
    text = inline(text)
    if (text !== '') out.push(text)
  }
  return out.join(' ')
}

/** Wie `fold`, aber Zeichen für Zeichen mit gleicher Länge, damit Stellen im gefalteten Text auch im Original gelten. */
export function foldSame(s: string): string {
  // Schneller Weg (fast immer): Zeichen für Zeichen gleich lang, dann ist das Ganze gefaltet richtig
  const whole = fold(s)
  if (whole.length === s.length) return whole
  const out: string[] = []
  for (const ch of s) {
    const f = fold(ch)
    if (f.length === ch.length) out.push(f)
    else {
      const low = ch.toLowerCase()
      out.push(low.length === ch.length ? low : ch)
    }
  }
  return out.join('')
}

function cut(plain: string, from: number, to: number, marks: [number, number][]): string {
  let start = Math.max(0, from - BEFORE)
  let end = Math.min(plain.length, to + AFTER)
  if (start > 0) {
    const sp = plain.indexOf(' ', start)
    if (sp !== -1 && sp < from) start = sp + 1
  }
  if (end < plain.length) {
    const sp = plain.lastIndexOf(' ', end)
    if (sp > to) end = sp
  }
  let s = ''
  let pos = start
  for (const [a, b] of marks) {
    if (a < start || b > end) continue
    s += plain.slice(pos, a) + MARK_OPEN + plain.slice(a, b) + MARK_CLOSE
    pos = b
  }
  s += plain.slice(pos, end)
  return (start > 0 ? '…' : '') + s + (end < plain.length ? '…' : '')
}

function head(plain: string): string {
  if (plain.length <= AFTER) return plain
  const sp = plain.lastIndexOf(' ', AFTER)
  return plain.slice(0, sp > 0 ? sp : AFTER) + '…'
}

export type Excerpt = { excerpt: string; match?: string }

/** Auszug um das erste Wort aus `words` (gefaltete Wörter); alle Vorkommen im Auszug markiert. */
export function wordExcerpt(plain: string, words: ReadonlySet<string>): Excerpt {
  const marks: [number, number][] = []
  for (const m of plain.matchAll(/[\p{L}\p{N}]+/gu)) {
    if (words.has(fold(m[0]))) marks.push([m.index, m.index + m[0].length])
  }
  const first = marks[0]
  if (!first) return { excerpt: head(plain) }
  return { excerpt: cut(plain, first[0], first[1], marks), match: plain.slice(first[0], first[1]) }
}

/** „Im Text“: genau diese Zeichenfolge (gefaltet, Leerraum einfach) im reinen Text; null ohne Fundstelle. */
export function textExcerpt(plain: string, query: string): Excerpt | null {
  const q = foldSame(query.normalize('NFC').trim().split(/\s+/u).join(' '))
  if (q === '') return null
  const at = foldSame(plain).indexOf(q)
  if (at === -1) return null
  return { excerpt: cut(plain, at, at + q.length, [[at, at + q.length]]), match: plain.slice(at, at + q.length) }
}

export interface PhraseMatcher {
  /** Erste Fundstelle (Anfang, Länge) oder null. */
  find(text: string): { index: number; length: number } | null
  test(text: string): boolean
}

const WORD_CHAR = /[\p{L}\p{N}]/u

/** Genaue Wortfolge der Eingabe (für Text aus `foldSame`): Wörter in dieser Reihenfolge, dazwischen nur Leerraum oder
 * Satzzeichen, Anfang am Wortanfang, das letzte Wort darf noch unvollständig sein. null ohne Wörter.
 * Ohne Lookbehind im Ausdruck (der machte die Suche über alle Texte zwanzigmal langsamer); der Wortanfang wird je
 * Fundstelle geprüft. */
export function phraseMatcher(query: string): PhraseMatcher | null {
  const words = tokenize(query)
  if (words.length === 0) return null
  const esc = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const re = new RegExp(esc.join('[^\\p{L}\\p{N}]+'), 'gu')
  const find = (text: string) => {
    re.lastIndex = 0
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m.index === 0 || !WORD_CHAR.test(text[m.index - 1] ?? '')) return { index: m.index, length: m[0].length }
      re.lastIndex = m.index + 1
    }
    return null
  }
  return { find, test: (text) => find(text) !== null }
}

/** Auszug um die genaue Wortfolge, der ganze Satz markiert; null ohne Fundstelle. */
export function phraseExcerpt(plain: string, query: string): Excerpt | null {
  const re = phraseMatcher(query)
  if (!re) return null
  const m = re.find(foldSame(plain))
  if (!m) return null
  const end = m.index + m.length
  return { excerpt: cut(plain, m.index, end, [[m.index, end]]), match: plain.slice(m.index, end) }
}
