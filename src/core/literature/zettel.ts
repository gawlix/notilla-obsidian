// Zettel zu einem Werk, Fundstellen, Zitate und „Dein Weg“ (Notilla: Literature.swift, LiteratureKinds.swift,
// WorkQuotes.swift, LiteraturePage.addZettel).
import { parseProps, setPropChange } from '../../vendor/props.ts'
import { applyChange } from '../write.ts'
import { kindInfo, type CustomKind, type Status } from './kinds.ts'

const nfcLower = (s: string): string => s.normalize('NFC').trim().toLowerCase()

/** Ziel aus `[[Name]]`, `[[Ordner/Name|Anzeige]]` oder `Name`. */
export function linkName(raw: string): string {
  let v = raw.trim()
  if (v.startsWith('[[') && v.endsWith(']]')) v = v.slice(2, -2)
  v = (v.split('|')[0] ?? '').split('#')[0] ?? ''
  return v.trim()
}

function lowerFm(fm: Record<string, unknown> | undefined, key: string): unknown {
  if (!fm) return undefined
  for (const [k, v] of Object.entries(fm)) if (nfcLower(k) === key) return v
  return undefined
}

/** Linkziele aus `quelle` (Text oder Liste). */
export function quelleTargets(fm: Record<string, unknown> | undefined): string[] {
  const v = lowerFm(fm, 'quelle')
  // `quelle: [[X]]` ohne Anführungszeichen liest YAML als [['X']]
  const list = Array.isArray(v) ? (v as unknown[]).flat(Infinity) : [v]
  return list.filter((x): x is string => typeof x === 'string').map(linkName).filter((x) => x !== '')
}

/** Zeigt ein `quelle`-Wert auf das Werk (Titel oder Pfad ohne .md)? */
export function refersTo(raw: string, workPath: string): boolean {
  let key = nfcLower(linkName(raw))
  if (key === '') return false
  if (key.endsWith('.md')) key = key.slice(0, -3)
  const path = nfcLower(workPath)
  const bare = path.endsWith('.md') ? path.slice(0, -3) : path
  const title = bare.slice(bare.lastIndexOf('/') + 1)
  return key === title || key === bare
}

const titleOf = (path: string): string => {
  const name = path.normalize('NFC').slice(path.lastIndexOf('/') + 1)
  return name.toLowerCase().endsWith('.md') ? name.slice(0, -3) : name
}

const LOOSE_PREFIX: Record<string, RegExp> = {
  'S.': /^(s\.?|seite)\s*/i,
  'Min.': /^(min\.?|minute)\s*/i,
  '§': /^§\s*/,
}

/** Fundstelle zum Speichern: festes Präfix davor (nicht doppelt); nur Präfix oder leer: ''. */
export function placeStored(input: string, prefix: string): string {
  let t = input.replace(/\n/g, ' ').trim()
  if (t === '') return ''
  const p = prefix.trim()
  if (p === '') return ['s.', 's', 'seite', 'min.', 'min', 'minute'].includes(t.toLowerCase()) ? '' : t
  const re = LOOSE_PREFIX[p]
  if (re) t = t.replace(re, '')
  else if (t.toLowerCase().startsWith(p.toLowerCase())) t = t.slice(p.length)
  t = t.trim()
  return t === '' ? '' : `${p} ${t}`
}

const PLACE_NUMBER = String.raw`\d+[a-z]?(?::\d{2}){0,2}(?:\s*[-–]\s*\d+)?(?:\s*ff?\.)?`

/** Schnellzeile „Neuer Zettel …“: Präfix + Zahl oder (bei Arten mit Präfix) nur eine Zahl vorn wird Fundstelle. */
export function quickZettel(input: string, prefix: string): { place: string; title: string } {
  const t = input.trim()
  const p = prefix.trim()
  if (p === '') return { place: '', title: t }
  const re = LOOSE_PREFIX[p]?.source.replace(/^\^/, '') ?? p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + String.raw`\s*`
  const m = new RegExp(`^(?:${re})?(?<num>${PLACE_NUMBER})(?=\\s|$)\\s*`, 'i').exec(t)
  const num = m?.groups?.['num']
  if (!m || num === undefined) return { place: '', title: t }
  return { place: placeStored(num, p), title: t.slice(m[0].length).trim() }
}

function set(doc: string, key: string, values: string[] | null, list = false): string {
  return applyChange(doc, setPropChange(doc, key, values, { list }))
}

/** Neuer Zettel: `quelle: "[[Werk]]"`, `fundstelle` falls da, Text darunter. `workTitle`: Linkziel des Werks. */
export function newZettelDoc(workTitle: string, place: string, text: string, today: string): string {
  let doc = `---\ndatum: ${today}\n---\n`
  doc = set(doc, 'quelle', [`[[${workTitle}]]`])
  if (place.trim() !== '') doc = set(doc, 'fundstelle', [place.trim()])
  const body = text.trim()
  return body === '' ? doc : doc + body + '\n'
}

/** „Verbindung lösen“: nur der `quelle`-Eintrag auf dieses Werk fällt weg. */
export function removeQuelleDoc(doc: string, workPath: string): string {
  const prop = parseProps(doc).find((p) => nfcLower(p.key) === 'quelle')
  if (!prop || !prop.values.some((v) => refersTo(v, workPath))) return doc
  const rest = prop.values.filter((v) => v.trim() !== '' && !refersTo(v, workPath))
  return set(doc, 'quelle', rest.length === 0 ? null : rest)
}

/** „Notiz verlinken“: Link auf das Werk zu `quelle` dazu (andere Quellen bleiben). `link`: Linkziel, eindeutig wie Obsidian es bildet. */
export function addQuelleDoc(doc: string, workPath: string, link: string = titleOf(workPath)): string {
  const prop = parseProps(doc).find((p) => nfcLower(p.key) === 'quelle')
  const old = (prop?.values ?? []).filter((v) => v.trim() !== '')
  if (old.some((v) => refersTo(v, workPath))) return doc
  return set(doc, 'quelle', [...old, `[[${link}]]`])
}

export function setFundstelleDoc(doc: string, place: string): string {
  return set(doc, 'fundstelle', place.trim() === '' ? null : [place.trim()])
}

function placeKey(s: string): number | null {
  const time = /\d+(:\d{1,2}){1,2}/.exec(s)
  if (time) return time[0].split(':').reduce((acc, x) => acc * 60 + Number(x), 0)
  const num = /\d+([.,]\d+)?/.exec(s)
  return num ? Number(num[0].replace(',', '.')) : null
}

export function fundstelleOrder(a: string, b: string): number {
  const x = placeKey(a)
  const y = placeKey(b)
  if (x !== null && y !== null && x !== y) return x - y
  if (x !== null && y === null) return -1
  if (x === null && y !== null) return 1
  return a.localeCompare(b, 'de', { numeric: true })
}

/** Kopf (Frontmatter samt Leerzeilen danach) und Text darunter; head + body ist immer der Inhalt. */
export function splitBody(content: string): { head: string; body: string } {
  const lines = content.split('\n')
  if (lines.length < 2 || lines[0]!.replace(/\r$/, '') !== '---') return { head: '', body: content }
  let close = -1
  for (let i = 1; i < lines.length; i++) {
    if (/^---[ \t\r]*$/.test(lines[i]!)) { close = i; break }
  }
  if (close < 0) return { head: '', body: content }
  if (close + 1 >= lines.length) return { head: content, body: '' }
  let start = close + 1
  while (start < lines.length - 1 && lines[start]!.trim() === '') start++
  return { head: lines.slice(0, start).join('\n') + '\n', body: lines.slice(start).join('\n') }
}

export interface Quote { text: string; page: string | null }

const QUOTE_TAIL = /\s*[([]?\s*(?:[—–-]\s*)?((?:S\.|Seite|Min\.|Kap\.|Kapitel|Folge|§)\s*\d+[a-z]?(?::\d{2}){0,2}(?:\s*[-–]\s*\d+)?(?:\s*ff?\.)?)\s*[)\]]?\s*$/i

function normalizePage(raw: string): string {
  let p = raw.trim()
  for (const [long, short] of [['Seite', 'S.'], ['Kapitel', 'Kap.']] as const) {
    if (p.toLowerCase().startsWith(long.toLowerCase())) p = short + p.slice(long.length)
  }
  return p.replace(/^(S\.|Min\.|Kap\.|§)\s*/i, '$1 ')
}

/** Zitat-Blöcke („> …“, keine Callouts) aus „Meine Notizen“, Seitenzahl am Ende. */
export function quotesOf(body: string): Quote[] {
  const blocks: string[][] = []
  let cur: string[] = []
  for (const line of body.split('\n')) {
    const t = line.trim()
    if (t.startsWith('>')) {
      cur.push(t.slice(1).replace(/^ /, '').trim())
    } else if (cur.length > 0) { blocks.push(cur); cur = [] }
  }
  if (cur.length > 0) blocks.push(cur)
  const out: Quote[] = []
  for (const block of blocks) {
    const first = block.find((l) => l !== '')
    if (first === undefined || first.startsWith('[!')) continue
    const ls = [...block]
    while (ls.length > 0 && ls[ls.length - 1] === '') ls.pop()
    while (ls.length > 0 && ls[0] === '') ls.shift()
    if (ls.length === 0) continue
    let page: string | null = null
    const last = ls[ls.length - 1]!
    const m = QUOTE_TAIL.exec(last)
    if (m && m[1] !== undefined) {
      const rest = last.slice(0, m.index).trim()
      if (rest !== '' || ls.length > 1) {
        page = normalizePage(m[1])
        if (rest === '') ls.pop()
        else ls[ls.length - 1] = rest
      }
    }
    const text = ls.join('\n').trim()
    if (text !== '') out.push({ text, page })
  }
  return out
}

export function wayVerb(kind: string | null, custom: readonly CustomKind[]): string {
  const base = kind === null ? null : kindInfo(kind, custom)?.base ?? null
  switch (base) {
    case 'film': case 'serie': case 'video': return 'Schauen'
    case 'hörbuch': case 'podcast': return 'Hören'
    default: return 'Lesen'
  }
}

export interface Way { steps: { title: string; value: string | null }[]; current: number | null }

/** „Dein Weg“: 1 Lesen, 2 Zitate sammeln, 3 Eigene Zettel schreiben, 4 Mit anderen Zetteln verbinden. */
export function wayOf(x: { status: Status | null; progress: string | null; verb: string; quotes: number; zettel: number; connected: number }): Way {
  const first = x.status === 'fertig' ? 'erledigt' : x.status === 'dabei' ? x.progress ?? 'dabei'
    : x.status === 'vorgemerkt' ? 'vorgemerkt' : x.progress
  const counts = [x.quotes, x.zettel, x.connected]
  const zero = counts.indexOf(0)
  const current = x.status === 'fertig' ? (zero < 0 ? null : zero + 1) : 0
  return {
    steps: [
      { title: x.verb, value: first },
      { title: 'Zitate sammeln', value: String(counts[0]) },
      { title: 'Eigene Zettel schreiben', value: String(counts[1]) },
      { title: 'Mit anderen Zetteln verbinden', value: String(counts[2]) },
    ],
    current,
  }
}

/** Ordner für neue Zettel: der eingestellte, sonst „Zettelkasten“ oben im Tresor, sonst einer, der auf „Zettelkasten“ endet, sonst fallback. */
export function zettelFolder(folders: readonly string[], literature: string, fallback: string, chosen = ''): string {
  if (chosen !== '') return chosen
  const lit = nfcLower(literature)
  const top = folders.filter((f) => !f.includes('/') && nfcLower(f) !== lit)
  const exact = top.find((f) => nfcLower(f) === 'zettelkasten')
  if (exact !== undefined) return exact
  const ending = [...top].sort().find((f) => nfcLower(f).endsWith('zettelkasten'))
  return ending ?? fallback
}
