// Aus Notillas Editor übernommen (editor/src/props.ts, Stand 10.12.2026), damit das Plugin für sich allein baut.
// Notilla wird nicht weiterentwickelt; Änderungen nur noch hier.
import { frontmatterRange } from './frontmatter.ts'

/**
 * Angaben im YAML-Frontmatter lesen und schreiben. Die Eigenschaften-Ansicht ist weg (Oscar, 10.10.); gebraucht wird das
 * noch für Schlagwörter (`schlagwörter`) und Tags aus dem Notizkopf, den Druck und die Typen der Ansichten. Gleiche Regeln wie
 * PropertyParser/PropertyWriter in Swift: alle anderen Zeilen bleiben byte-gleich, Schlüssel ohne Rücksicht auf
 * Groß/klein, Listen auch ohne Einrückung, Werte mit Sonderzeichen in Anführungszeichen.
 */
export interface Prop {
  key: string
  values: string[]
  /** Als Liste geschrieben ([a] oder Blockliste). */
  list: boolean
  /** Verschachtelte Angaben darunter (`ort:` mit `  stadt: …`): nur lesen, sonst gingen sie beim Speichern verloren. */
  nested?: boolean
  /** Stelle im Text: Schlüsselzeile bis Ende der letzten zugehörigen Zeile (ohne Zeilenumbruch). */
  from: number
  to: number
}

export type PropType =
  | 'text' | 'number' | 'select' | 'multiselect' | 'status' | 'date' | 'datetime' | 'checkbox' | 'url' | 'email' | 'phone'
  | 'files' | 'relation' | 'created' | 'modified' | 'tags' | 'formula' | 'button' | 'zid'

interface Line { text: string; from: number; to: number }

/** Inhaltszeilen des Frontmatters mit Stellen; null ohne Frontmatter. */
function fmLines(doc: string): { lines: Line[]; contentFrom: number; closeFrom: number; end: number } | null {
  const r = frontmatterRange(doc)
  if (!r) return null
  const contentFrom = doc.indexOf('\n') + 1
  const closeFrom = doc.lastIndexOf('\n', r.hideTo - 1) + 1
  const lines: Line[] = []
  let pos = contentFrom
  while (pos < closeFrom) {
    let nl = doc.indexOf('\n', pos)
    if (nl < 0 || nl > closeFrom) nl = closeFrom
    const raw = doc.slice(pos, nl)
    lines.push({ text: raw.replace(/\r$/, ''), from: pos, to: pos + raw.replace(/\r$/, '').length })
    pos = nl + 1
  }
  return { lines, contentFrom, closeFrom, end: r.to }
}

const ITEM_RE = /^[ \t]*-([ \t]+|$)/
/** Kopf eines mehrzeiligen YAML-Werts: `|`, `>`, mit Zusätzen wie `|-`, `>+2`, dahinter höchstens ein Kommentar. */
const BLOCK_SCALAR_RE = /^[|>][-+0-9]*(\s+#.*)?$/

export function parseProps(doc: string): Prop[] {
  const fm = fmLines(doc)
  if (!fm) return []
  const out: Prop[] = []
  const { lines } = fm
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].text
    const first = l[0]
    if (!first || first === ' ' || first === '\t' || first === '#' || first === '-') continue
    const colon = l.indexOf(':')
    if (colon < 0) continue
    const key = l.slice(0, colon).trim()
    if (!key) continue
    let rest = l.slice(colon + 1).trim()
    let values: string[] = []
    let list = false, nested = false
    // W4 (Review 10.10.): Kommentar hinter dem Wert (`tags: [a, b] # c`): lesen ohne Kommentar, aber nur lesbar, sonst
    // verschwände er beim Schreiben
    if (!BLOCK_SCALAR_RE.test(rest)) {
      const c = splitComment(rest)
      if (c.had) { rest = c.value; nested = true }
    }
    let last = i
    // Review 06.10.: eingerückte Folgezeilen (auch nach Leerzeilen) gehören zum Wert, wie blockEnd in Swift:
    // Fließ-Liste über mehrere Zeilen, mehrzeiliger Text. Sonst nahmen Verschieben und Löschen nur die erste Zeile mit.
    const more: string[] = []
    if (rest !== '' && !BLOCK_SCALAR_RE.test(rest)) {
      while (last + 1 < lines.length) {
        let j = last + 1
        while (j < lines.length && lines[j].text.trim() === '') j++
        if (j >= lines.length || !/^[ \t]/.test(lines[j].text)) break
        for (let k = last + 1; k <= j; k++) if (lines[k].text.trim()) more.push(lines[k].text.trim())
        last = j
      }
    }
    const joined = [rest, ...more].join(' ')
    if (joined.startsWith('[') && joined.endsWith(']')) {
      list = true
      values = splitList(joined.slice(1, -1)).map(unquote).filter((v) => v !== '')
    } else if (more.length) {
      // Mehrzeiliger Text: nur lesend (Überschreiben machte ihn flach)
      nested = true
      values = [unquote(joined)]
    } else if (BLOCK_SCALAR_RE.test(rest)) {
      // Bugsuche 06.10.: mehrzeiliger Wert (`|`, `>`): alle eingerückten Zeilen gehören dazu, Leerzeilen dazwischen auch.
      // Nur lesend wie verschachtelte Angaben, sonst bliebe beim Überschreiben der Rest stehen (ungültiges YAML).
      nested = true
      while (last + 1 < lines.length) {
        let j = last + 1
        while (j < lines.length && lines[j].text.trim() === '') j++
        if (j >= lines.length || !/^[ \t]/.test(lines[j].text)) break
        for (let k = last + 1; k <= j; k++) if (lines[k].text.trim()) values.push(lines[k].text.trim())
        last = j
      }
    } else if (rest === '' && !nested) {
      while (last + 1 < lines.length) {
        const t = lines[last + 1].text
        if (ITEM_RE.test(t) || /^[ \t]/.test(t)) {
          last++
          const m = ITEM_RE.exec(t)
          if (m) {
            list = true
            const v = unquote(splitComment(t.slice(m[0].length)).value)
            if (splitComment(t.slice(m[0].length)).had) nested = true
            if (v !== '') values.push(v)
          } else if (/^[ \t]*#/.test(t)) {
            // Eingerückter Kommentar in der Liste (W4): gehört dazu, nur lesbar
            nested = true
          } else if (t.trim()) {
            // Eingerückte Zeile ohne „-“: verschachtelte Angabe (Bugliste 20.6), als Text zeigen
            nested = true
            values.push(t.trim())
          }
          continue
        }
        // W4: Kommentarzeile zwischen Listenpunkten (`- a` / `# c` / `- b`): gehört dazu, wenn danach noch ein Punkt kommt
        if (t.startsWith('#')) {
          let j = last + 1
          while (j < lines.length && (lines[j].text.startsWith('#') || lines[j].text.trim() === '')) j++
          if (j < lines.length && ITEM_RE.test(lines[j].text)) { last = j - 1; nested = true; continue }
        }
        break
      }
    } else {
      values = rest === '' ? [] : [unquote(rest)]
    }
    out.push({ key, values, list, ...(nested ? { nested } : {}), from: lines[i].from, to: lines[last].to })
    i = last
  }
  // W4: doppelte Schlüssel (Groß/klein egal) sind nur lesbar; Swift las den letzten, der Editor schrieb den ersten
  const count = new Map<string, number>()
  for (const p of out) count.set(p.key.toLowerCase(), (count.get(p.key.toLowerCase()) ?? 0) + 1)
  for (const p of out) if ((count.get(p.key.toLowerCase()) ?? 0) > 1) p.nested = true
  return out
}

/** Kommentar am Ende eines Werts (` # …` außerhalb von Anführungszeichen) abtrennen. */
function splitComment(s: string): { value: string; had: boolean } {
  let quote = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quote) { if (ch === quote) quote = ''; continue }
    if (ch === '"' || ch === "'") { quote = ch; continue }
    if (ch === '#' && (i === 0 || s[i - 1] === ' ' || s[i - 1] === '\t')) return { value: s.slice(0, i).trimEnd(), had: true }
  }
  return { value: s, had: false }
}

/** Inhalt von `[a, "b, c"]` an Kommas außerhalb von Anführungszeichen trennen. */
function splitList(s: string): string[] {
  const out: string[] = []
  let cur = '', quote = '', escaped = false
  for (const ch of s) {
    if (escaped) { cur += ch; escaped = false; continue }
    if (quote === '"' && ch === '\\') { cur += ch; escaped = true; continue }
    if (quote) { if (ch === quote) quote = ''; cur += ch; continue }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue }
    if (ch === ',') { out.push(cur); cur = ''; continue }
    cur += ch
  }
  out.push(cur)
  return out
}

/** Anführungszeichen weg; in "…" gelten \" und \\, in '…' steht '' für '. */
function unquote(s: string): string {
  const v = s.trim()
  if (v.length < 2) return v
  const f = v[0], l = v[v.length - 1]
  if (f !== l || (f !== '"' && f !== "'")) return v
  const inner = v.slice(1, -1)
  if (f === "'") return inner.replace(/''/g, "'")
  let out = '', esc = false
  for (const ch of inner) {
    if (esc) { out += ch === 'n' ? '\n' : ch === 't' ? '\t' : ch; esc = false } else if (ch === '\\') esc = true
    else out += ch
  }
  return out
}

/** Einfache Zahl, die als Zahl stehen bleiben soll (Typ Nummer): 42, -3, 0.5; keine führende Null wie 01234. */
const PLAIN_NUMBER_RE = /^-?(0|[1-9]\d*)(\.\d+)?$/
/**
 * Bugsuche 06.10.: Werte, die YAML nicht als Text liest (Obsidian ändert sonst den Typ): Zahlen mit führender Null oder
 * „+“, 1e5, .5, 0x1F, .inf, true/false/null/yes/no/on/off/~. Gleiche Regel wie PropertyWriter.format in Swift.
 */
function yamlWouldRetype(v: string): boolean {
  if (/^(true|false|null|~|yes|no|on|off|y|n)$/i.test(v)) return true
  if (PLAIN_NUMBER_RE.test(v)) return false
  if (/^[-+]?\d*\.?\d*([eE][-+]?\d+)?$/.test(v) && /\d/.test(v)) return true
  if (/^[-+]?\.(inf|nan)$/i.test(v) || /^0[xo][0-9a-f]+$/i.test(v)) return true
  return false
}

export function formatValue(v: string): string {
  if (v === '' || /[:#,[\]{}"'&*!|>%@`]/.test(v) || v !== v.trim() || (v.startsWith('-') && !PLAIN_NUMBER_RE.test(v))
    || v.startsWith('?') || yamlWouldRetype(v)) {
    return '"' + v.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'
  }
  return v
}

function propLine(key: string, values: string[], list: boolean, eol = '\n'): string {
  if (!list && values.length === 0) return `${key}:`
  if (!list && values.length === 1) return `${key}: ${formatValue(values[0])}`
  // Listen wie Obsidian: jeder Wert in eigener Zeile; leere Liste als []
  if (values.length === 0) return `${key}: []`
  return `${key}:${eol}` + values.map((v) => `  - ${formatValue(v)}`).join(eol)
}

export interface Change { from: number; to: number; insert: string }

/** Eine Eigenschaft setzen (`values`) oder entfernen (null). `list`: als Liste schreiben, auch bei einem Wert. */
export function setPropChange(doc: string, key: string, values: string[] | null, opts: { list?: boolean } = {}): Change {
  if (isKeywordKey(key)) return setKeywordsChange(doc, values)
  const list = opts.list ?? false
  const fm = fmLines(doc)
  // Zeilenende der Datei behalten (CRLF aus Windows/Obsidian, Review 10.10.)
  const eol = doc.slice(0, fm ? fm.end : Math.min(doc.length, 2000)).includes('\r\n') ? '\r\n' : '\n'
  if (!fm) return values ? { from: 0, to: 0, insert: `---${eol}${propLine(key, values, list, eol)}${eol}---${eol}` } : { from: 0, to: 0, insert: '' }
  const props = parseProps(doc)
  const found = props.find((p) => p.key.toLowerCase() === key.toLowerCase())
  if (!found) {
    return values ? { from: fm.closeFrom, to: fm.closeFrom, insert: propLine(key, values, list, eol) + eol } : { from: 0, to: 0, insert: '' }
  }
  // Bugsuche 06.10.: Verschachteltes und Mehrzeiliges nur lesen, nie flach überschreiben (Entfernen geht)
  if (values && found.nested) return { from: 0, to: 0, insert: '' }
  if (values) return { from: found.from, to: found.to, insert: propLine(found.key, values, list, eol) }
  // Entfernen; bleibt sonst nichts im Kopf, verschwindet er ganz
  const lineEnd = Math.min(found.to + (doc[found.to] === '\r' ? 2 : 1), fm.closeFrom)
  const rest = doc.slice(fm.contentFrom, found.from) + doc.slice(lineEnd, fm.closeFrom)
  if (rest.trim() === '') return { from: 0, to: fm.end, insert: '' }
  return { from: found.from, to: lineEnd, insert: '' }
}


/** Schlagwörter 18.10.: Schlüssel `schlagwörter` (NFC), neu (Obsidian-Plugin 09.12.) `stichworte`; Groß/klein und Unicode-Form egal (wie KeywordProperty). */
export const KEYWORD_KEY = 'schlagwörter'
const keyFold = (k: string) => k.trim().replace(/^(["'])(.*)\1$/, '$2').normalize('NFC').toLowerCase()
export function isKeywordKey(k: string): boolean {
  const f = keyFold(k)
  return f === KEYWORD_KEY || f === 'stichworte' // `maps` zählt im Plugin nicht mehr (Oscar, 10.12.)
}

/**
 * Schlagwörter setzen: alle Schlagwort-Schlüssel (auch NFD) fallen weg, an der Stelle des ersten steht
 * `schlagwörter` als Liste. Leer oder null: nur entfernen, nie `[]` schreiben. Eine Änderung (⌘Z holt alles zurück).
 */
export function setKeywordsChange(doc: string, values: string[] | null, key: string = KEYWORD_KEY): Change {
  const none = { from: 0, to: 0, insert: '' }
  const fm = fmLines(doc)
  const eol = doc.slice(0, fm ? fm.end : Math.min(doc.length, 2000)).includes('\r\n') ? '\r\n' : '\n'
  const want = values && values.length ? values : null
  if (!fm) return want ? { from: 0, to: 0, insert: `---${eol}${propLine(key, want, true, eol)}${eol}---${eol}` } : none
  const found = parseProps(doc).filter((p) => isKeywordKey(p.key))
  if (!found.length) return want ? { from: fm.closeFrom, to: fm.closeFrom, insert: propLine(key, want, true, eol) + eol } : none
  // Von Hand Gepflegtes nur lesen, nie flach überschreiben (Entfernen geht)
  if (want && found.some((p) => p.nested)) return none
  const lineEnd = (p: Prop) => Math.min(p.to + (doc[p.to] === '\r' ? 2 : 1), fm.closeFrom)
  const from = found[0].from, to = lineEnd(found[found.length - 1])
  let insert = want ? propLine(key, want, true, eol) + eol : ''
  for (let i = 0; i < found.length - 1; i++) insert += doc.slice(lineEnd(found[i]), found[i + 1].from)
  const rest = doc.slice(fm.contentFrom, from) + insert + doc.slice(to, fm.closeFrom)
  if (rest.trim() === '') return { from: 0, to: fm.end, insert: '' }
  return { from, to, insert }
}
