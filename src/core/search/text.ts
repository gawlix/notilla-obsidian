// Falten, Wörter und Tippfehler wie Notilla (NoteIndex.tokenize, Fuzzy.swift). Ohne Obsidian, damit testbar.

const MARKS = /\p{M}+/gu
const SPLIT = /[^\p{L}\p{N}]+/u

/** NFC, ohne Akzente, klein. „ß“ bleibt „ß“ (wie der Index von Notilla). */
export function fold(s: string): string {
  return s.normalize('NFD').replace(MARKS, '').toLowerCase().normalize('NFC')
}

/** Wörter aus Buchstaben und Ziffern, gefaltet. */
export function tokenize(s: string): string[] {
  return fold(s).split(SPLIT).filter((w) => w !== '')
}

/** Gefaltet, Leerraum zu je einem Leerzeichen, ohne Rand (für „Im Text“). */
export function foldText(s: string): string {
  return fold(s).split(/\s+/u).filter((w) => w !== '').join(' ')
}

export function distance(a: string, b: string): number {
  const x = [...a], y = [...b]
  if (x.length === 0) return y.length
  if (y.length === 0) return x.length
  let prev = Array.from({ length: y.length + 1 }, (_, i) => i)
  for (let i = 1; i <= x.length; i++) {
    const cur = [i]
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[y.length]!
}

/** 0 Fehler unter 4 Zeichen, 1 ab 4, 2 ab 8. */
export function allowedErrors(n: number): number {
  return n >= 8 ? 2 : n >= 4 ? 1 : 0
}

/** Vokabular für Präfix- und Tippfehlersuche: nach Länge sortiert, Zeichen als Zahlen. */
export class Vocabulary {
  readonly words: string[]
  private readonly codes: number[][]
  private readonly byLength: number[]
  private readonly lengths: number[]
  private readonly sorted: string[]

  constructor(words: readonly string[]) {
    this.words = [...words]
    this.codes = this.words.map((w) => [...w].map((c) => c.codePointAt(0)!))
    this.byLength = this.codes.map((_, i) => i).sort((a, b) => this.codes[a]!.length - this.codes[b]!.length)
    this.lengths = this.byLength.map((i) => this.codes[i]!.length)
    this.sorted = [...this.words].sort()
  }

  get size(): number { return this.words.length }

  /** Alle Wörter, die mit `p` anfangen (Binärsuche im sortierten Vokabular). */
  startingWith(p: string): string[] {
    let lo = 0, hi = this.sorted.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.sorted[mid]! < p) lo = mid + 1
      else hi = mid
    }
    const out: string[] = []
    for (let i = lo; i < this.sorted.length && this.sorted[i]!.startsWith(p); i++) out.push(this.sorted[i]!)
    return out
  }

  hasWordStartingWith(p: string): boolean {
    if (p === '') return false
    let lo = 0, hi = this.sorted.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.sorted[mid]! < p) lo = mid + 1
      else hi = mid
    }
    return lo < this.sorted.length && this.sorted[lo]!.startsWith(p)
  }

  /** Wörter, deren Anfang höchstens `allowedErrors` vom Begriff entfernt ist; Wörter, die mit ihm anfangen, fehlen. */
  similar(term: string, limit = 8): string[] {
    const t = [...term].map((c) => c.codePointAt(0)!)
    const m = t.length
    const k = allowedErrors(m)
    if (k === 0) return []
    const lo = Math.max(1, m - k), hi = m + k
    let first = 0, end = this.lengths.length
    while (first < end) {
      const mid = (first + end) >> 1
      if (this.lengths[mid]! < lo) first = mid + 1
      else end = mid
    }
    const found: { word: string; dist: number }[] = []
    let prev = new Array<number>(m + 1).fill(0)
    let cur = new Array<number>(m + 1).fill(0)
    for (let n = first; n < this.byLength.length; n++) {
      const idx = this.byLength[n]!
      const w = this.codes[idx]!
      if (w.length >= m && t.every((c, i) => w[i] === c)) continue
      for (let i = 0; i <= m; i++) prev[i] = i
      let best = Infinity
      let j = 0
      for (const c of w) {
        j++
        if (j > hi) break
        cur[0] = j
        let colMin = j
        for (let i = 1; i <= m; i++) {
          const v = Math.min(prev[i]! + 1, cur[i - 1]! + 1, prev[i - 1]! + (t[i - 1] === c ? 0 : 1))
          cur[i] = v
          if (v < colMin) colMin = v
        }
        if (j >= lo && cur[m]! < best) best = cur[m]!
        const swap = prev; prev = cur; cur = swap
        if (colMin > k) break
      }
      if (best <= k) found.push({ word: this.words[idx]!, dist: best })
    }
    return found
      .sort((a, b) => a.dist - b.dist || a.word.length - b.word.length || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0))
      .slice(0, limit)
      .map((f) => f.word)
  }
}

/** Deutsche Füllwörter: zählen beim Suchen nicht mit, solange die Eingabe auch andere Wörter hat. */
export const STOPWORDS: ReadonlySet<string> = new Set(
  ('der die das den dem des ein eine einer eines einem einen und oder ist sind war waren bin bist sein seid wird werden '
    + 'wurde hat habe haben hatte zu zum zur im in am an auf aus bei mit von vom fur ich du er sie es wir ihr man mich '
    + 'mir dich dir sich nicht auch so wie was wer wo wenn dann als nur noch schon sehr mal ja nein doch aber denn dass '
    + 'da hier dort kann muss soll will diese dieser dieses diesen nach uber unter um bis ob').split(' '),
)

/** Suchwörter ohne Füllwörter; bestehen sie nur aus Füllwörtern, alle. */
export function significant(terms: readonly string[], enabled = true): string[] {
  if (!enabled) return [...terms]
  const rest = terms.filter((t) => !STOPWORDS.has(t))
  return rest.length > 0 ? rest : [...terms]
}
