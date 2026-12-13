// Aus Notillas Editor übernommen (editor/src/frontmatter.ts, nur frontmatterRange, Stand 10.12.2026).

/** Frontmatter am Dokumentanfang. `to` ist der Beginn des Textes danach, `hideTo` das Ende der schließenden Zeile. */
export function frontmatterRange(doc: string): { from: number; to: number; hideTo: number } | null {
  if (!doc.startsWith('---\n') && !doc.startsWith('---\r\n')) return null
  const re = /\r?\n---[ \t]*(\r?\n|$)/g
  re.lastIndex = 3
  const m = re.exec(doc)
  if (!m) return null
  const to = m.index + m[0].length
  return { from: 0, to, hideTo: to - (m[1] ?? '').length }
}
