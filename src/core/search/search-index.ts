// Wortverzeichnis für die globale Suche wie Notillas FTS5-Suche: Präfix je Wort, UND über alle Wörter, Zahlen ganz,
// Tippfehler-Ersatz nur für Wörter, die es so nicht gibt, Ranking BM25 mit Titel zehnfach.
import { significant, tokenize, Vocabulary } from './text.ts'

export type Hit = { path: string; score: number }

const K1 = 1.2
const B = 0.75
const TITLE_WEIGHT = 10

type Doc = { path: string; titleLen: number; bodyLen: number; terms: string[] }
/** Je Wort: Dokument → [Anzahl im Titel, Anzahl im Text]. */
type Postings = Map<number, [number, number]>

function counts(words: readonly string[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const w of words) m.set(w, (m.get(w) ?? 0) + 1)
  return m
}

export class SearchIndex {
  private docs = new Map<number, Doc>()
  private ids = new Map<string, number>()
  private postings = new Map<string, Postings>()
  private nextId = 0
  private titleTotal = 0
  private bodyTotal = 0
  private vocab: Vocabulary | null = null
  /** Neue Wörter seit dem letzten Aufbau des Vokabulars (beim Tippen kommen laufend welche dazu; nicht jedes Mal neu bauen). */
  private fresh = new Set<string>()
  private stale = 0
  /** Wie oft das Vokabular neu gebaut wurde (Test). */
  vocabRebuilds = 0
  /** Einstellungen: Tippfehler-Ersatz und Füllwort-Regel. */
  options: { fuzzy: boolean; stopwords: boolean } = { fuzzy: true, stopwords: true }

  get size(): number { return this.docs.size }

  has(path: string): boolean { return this.ids.has(path) }

  add(path: string, title: string, body: string): void {
    this.remove(path)
    const t = tokenize(title), b = tokenize(body)
    const id = this.nextId++
    const tc = counts(t), bc = counts(b)
    const terms = [...new Set([...tc.keys(), ...bc.keys()])]
    for (const term of terms) {
      let p = this.postings.get(term)
      if (!p) { p = new Map(); this.postings.set(term, p); if (this.vocab) this.fresh.add(term) }
      p.set(id, [tc.get(term) ?? 0, bc.get(term) ?? 0])
    }
    this.docs.set(id, { path, titleLen: t.length, bodyLen: b.length, terms })
    this.ids.set(path, id)
    this.titleTotal += t.length
    this.bodyTotal += b.length
  }

  remove(path: string): void {
    const id = this.ids.get(path)
    if (id === undefined) return
    const d = this.docs.get(id)!
    for (const term of d.terms) {
      const p = this.postings.get(term)
      if (!p) continue
      p.delete(id)
      if (p.size === 0) { this.postings.delete(term); this.fresh.delete(term); this.stale++ }
    }
    this.titleTotal -= d.titleLen
    this.bodyTotal -= d.bodyLen
    this.docs.delete(id)
    this.ids.delete(path)
  }

  private vocabulary(): Vocabulary {
    // Neu bauen erst, wenn sich viel angesammelt hat; bis dahin ergänzt `fresh` und `postings.has` filtert Entferntes
    if (!this.vocab || this.fresh.size > 2000 || this.stale > 5000) {
      this.vocab = new Vocabulary([...this.postings.keys()])
      this.fresh.clear()
      this.stale = 0
      this.vocabRebuilds++
    }
    return this.vocab
  }

  /** Wörter, die für einen Suchbegriff zählen. */
  private alternatives(term: string): string[] {
    if (/^\p{N}+$/u.test(term)) return this.postings.has(term) ? [term] : []
    const v = this.vocabulary()
    const out = v.startingWith(term).filter((w) => this.postings.has(w))
    for (const w of this.fresh) if (w.startsWith(term)) out.push(w)
    if (out.length === 0 && this.options.fuzzy && !/\p{N}/u.test(term)) out.push(...v.similar(term).filter((w) => this.postings.has(w)))
    return out
  }

  /** Alle Wörter der Notizen, die für diese Suche zählen (für die Markierung im Auszug). */
  matchedWords(query: string): Set<string> {
    const out = new Set<string>()
    for (const term of new Set(significant(tokenize(query), this.options.stopwords))) for (const w of this.alternatives(term)) out.add(w)
    return out
  }

  search(query: string, limit = 40): Hit[] {
    const terms = [...new Set(significant(tokenize(query), this.options.stopwords))]
    if (terms.length === 0 || this.docs.size === 0) return []
    const n = this.docs.size
    const avgT = Math.max(this.titleTotal / n, 1), avgB = Math.max(this.bodyTotal / n, 1)
    let total: Map<number, number> | null = null
    for (const term of terms) {
      const group = new Map<number, number>()
      for (const word of this.alternatives(term)) {
        const p = this.postings.get(word)
        if (!p) continue
        const idf = Math.max(Math.log((n - p.size + 0.5) / (p.size + 0.5)), 1e-6)
        for (const [id, [tt, tb]] of p) {
          if (total && !total.has(id)) continue
          const d = this.docs.get(id)!
          const ft = tt === 0 ? 0 : TITLE_WEIGHT * (tt * (K1 + 1)) / (tt + K1 * (1 - B + B * d.titleLen / avgT))
          const fb = tb === 0 ? 0 : (tb * (K1 + 1)) / (tb + K1 * (1 - B + B * d.bodyLen / avgB))
          group.set(id, (group.get(id) ?? 0) + idf * (ft + fb))
        }
      }
      if (total) for (const [id, s] of group) group.set(id, s + total.get(id)!)
      total = group
      if (total.size === 0) return []
    }
    return [...total!]
      .map(([id, score]) => ({ path: this.docs.get(id)!.path, score }))
      .sort((a, b) => b.score - a.score || (a.path < b.path ? -1 : 1))
      .slice(0, limit)
  }
}
