// Randnotiz wie in Notilla (Sources/SlipboxCore/Markdown/Randnotiz.swift): YAML-Block `randnotiz: |-` im Frontmatter.
import { setPropBlockChange } from '../vendor/note-actions.ts'
import { parseProps } from '../vendor/props.ts'
import type { Change } from './write.ts'

export const RANDNOTIZ_KEY = 'randnotiz'

const BLOCK_SCALAR_RE = /^[|>][-+0-9]*(\s+#.*)?$/

/** Zeilenenden als \n, ohne Leerraum am Ende. */
export function normalizedRandnotiz(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/\s+$/u, '')
}

export function showsDot(text: string): boolean {
  return text.trim() !== ''
}

export function randnotizBlock(text: string): string | null {
  const t = normalizedRandnotiz(text)
  if (!showsDot(t)) return null
  const lines = t.split('\n')
  let firstText = lines.findIndex((l) => l.trim() !== '')
  if (firstText < 0) firstText = 0
  const head = lines.slice(0, firstText + 1).some((l) => l.startsWith(' ') || l.startsWith('\t')) ? '|2-' : '|-'
  return [`${RANDNOTIZ_KEY}: ${head}`, ...lines.map((l) => (l === '' ? '' : '  ' + l))].join('\n')
}

function randnotizProps(doc: string) {
  return parseProps(doc).filter((p) => p.key.toLowerCase() === RANDNOTIZ_KEY)
}

/** Inhalt eines YAML-Blocks (`|`, `>`, mit Zusätzen). */
function scalar(head: string, body: string[]): string {
  const indicator = /^[^ \t#]*/.exec(head)?.[0] ?? ''
  const digit = /\d/.exec(indicator)?.[0]
  const spaces = (l: string) => /^ */.exec(l)?.[0].length ?? 0
  const firstText = body.find((l) => l.trim() !== '')
  const indent = digit !== undefined ? Number(digit) : firstText !== undefined ? spaces(firstText) : 0
  const lines = body.map((l) => (spaces(l) >= indent ? l.slice(indent) : l.trim() === '' ? '' : l.trim()))
  if (!indicator.startsWith('>')) return lines.join('\n')
  let out = ''
  let previousText = false
  for (const l of lines) {
    if (l.trim() === '') { out += '\n'; previousText = false } else { if (previousText) out += ' '; out += l; previousText = true }
  }
  return out
}

export function readRandnotiz(doc: string): string {
  const found = randnotizProps(doc)
  if (found.length !== 1) return ''
  const p = found[0]!
  const raw = doc.slice(p.from, p.to).replace(/\r/g, '').split('\n')
  const first = raw[0] ?? ''
  const rest = first.slice(first.indexOf(':') + 1).trim()
  if (BLOCK_SCALAR_RE.test(rest)) return normalizedRandnotiz(scalar(rest, raw.slice(1)))
  return normalizedRandnotiz(p.values.join('\n'))
}

/** Änderung für diese Randnotiz (leer: Schlüssel weg); null, wenn nicht sicher geschrieben werden kann. */
export function setRandnotizChange(doc: string, text: string): Change | null {
  const found = randnotizProps(doc)
  if (found.length > 1) return null
  const p = found[0]
  const expected = p ? doc.slice(p.from, p.to).replace(/\r/g, '') : null
  return setPropBlockChange(doc, RANDNOTIZ_KEY, expected, randnotizBlock(text))
}
