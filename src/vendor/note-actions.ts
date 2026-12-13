// Aus Notillas Editor übernommen (editor/src/note-actions.ts, nur setPropBlockChange, Stand 10.12.2026).
import { frontmatterRange } from './frontmatter.ts'
import { parseProps, type Change } from './props.ts'

/**
 * Block von `key` (Groß/klein egal) durch `block` ersetzen (null = entfernen). Nur, wenn dort noch `expected` steht
 * (null = Schlüssel fehlt); sonst null. Swift prüft vorher, dass der Wert nicht von Hand anders gepflegt ist.
 */
export function setPropBlockChange(doc: string, key: string, expected: string | null, block: string | null): Change | null {
  const r = frontmatterRange(doc)
  const eol = doc.slice(0, r ? r.to : Math.min(doc.length, 2000)).includes('\r\n') ? '\r\n' : '\n'
  const text = block === null ? null : block.split('\n').join(eol)
  if (!r) {
    // Beginnt mit --- ohne schließende Zeile im Ausschnitt (offen oder länger als die 50.000 Zeichen, die der Editor
    // hereinreicht): nichts tun, sonst entstünde ein zweites Frontmatter (Review 10.10.)
    if (doc === '---' || doc.startsWith('---\n') || doc.startsWith('---\r\n')) return null
    if (expected !== null) return null
    return text === null ? { from: 0, to: 0, insert: '' } : { from: 0, to: 0, insert: `---${eol}${text}${eol}---${eol}` }
  }
  const contentFrom = doc.indexOf('\n') + 1
  const closeFrom = doc.lastIndexOf('\n', r.hideTo - 1) + 1
  const found = parseProps(doc).filter((p) => p.key.toLowerCase() === key.toLowerCase())
  if (found.length > 1) return null
  const p = found[0]
  if (!p) {
    if (expected !== null) return null
    return text === null ? { from: 0, to: 0, insert: '' } : { from: closeFrom, to: closeFrom, insert: text + eol }
  }
  if (expected === null || doc.slice(p.from, p.to).replace(/\r/g, '') !== expected) return null
  if (text !== null) return { from: p.from, to: p.to, insert: text }
  // Entfernen mit Zeilenende; bleibt sonst nichts im Kopf, verschwindet er ganz
  const lineEnd = Math.min(p.to + (doc[p.to] === '\r' ? 2 : 1), closeFrom)
  const rest = doc.slice(contentFrom, p.from) + doc.slice(lineEnd, closeFrom)
  if (rest.trim() === '') return { from: 0, to: r.to, insert: '' }
  return { from: p.from, to: lineEnd, insert: '' }
}
