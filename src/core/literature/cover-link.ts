// Coverlink: Regeln ohne Netz, übertragen aus Notillas `SlipboxCore/Vault/CoverLink.swift` und `VideoLink.swift`.
// Was ein erlaubter Link ist, welche Art eine Antwort hat, YouTube/Vimeo, das Bild einer Webseite und der Dateiname.

/** Bilder bis 15 MB, PDFs bis 30 MB; von einer Webseite werden nur die ersten 512 KB gelesen. */
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024
export const MAX_PDF_BYTES = 30 * 1024 * 1024
export const MAX_HTML_BYTES = 512 * 1024
/** Längste Kante beim Speichern. */
export const MAX_PIXELS = 1600
/** Kleiner als diese Breite gilt ein maxres-Bild von YouTube als Platzhalter. */
export const YOUTUBE_MIN_WIDTH = 320

/** Aus dem Feld: Leerzeichen und spitze Klammern weg, ohne Schema kommt „https://“ davor. Nur http/https mit Host. */
export function normalizeLink(raw: string): URL | null {
  let s = raw.trim()
  if (s.startsWith('<') && s.endsWith('>')) s = s.slice(1, -1)
  if (s === '' || /\s/.test(s)) return null
  if (!s.includes('://')) {
    // „mailto:…“ oder „file:…“ bleiben, wie sie sind (und fallen durch); „seite.de:8080/…“ bekommt https
    const m = /^([a-z][a-z0-9+.-]*):(.*)$/i.exec(s)
    const looksLikeScheme = m !== null && !/^\d+(\/|$)/.test(m[2] ?? '')
    if (!looksLikeScheme) s = 'https://' + s
  }
  let url: URL
  try { url = new URL(s) } catch { return null }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.hostname === '') return null
  return url
}

/** Nur http/https ins Internet: kein localhost, keine privaten oder lokalen Netze. */
export function isAllowed(url: URL): boolean {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  return !isForbiddenHost(url.hostname)
}

/** Der URL-Parser schreibt Zahlen-Hosts schon einheitlich („0x7f.1“ wird „127.0.0.1“), IPv6 in eckigen Klammern. */
export function isForbiddenHost(raw: string): boolean {
  let host = raw.toLowerCase()
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1)
  host = host.replace(/\.+$/, '')
  if (host === '') return true
  if (host === 'localhost' || /\.(localhost|local|internal|home\.arpa|lan|intranet|corp|private)$|(^|\.)fritz\.box$/.test(host)) return true
  // Namen ohne Punkt (router, nas) gibt es nur im eigenen Netz
  if (!host.includes('.') && !host.includes(':')) return true
  const v4 = ipv4(host)
  if (v4 !== null) return isPrivate(v4)
  if (host.includes(':')) {
    const b = ipv6(host.split('%')[0] ?? host)
    if (b === null) return true
    if (b.every((x) => x === 0)) return true
    if (b.slice(0, 15).every((x) => x === 0) && b[15] === 1) return true
    if ((b[0]! & 0xfe) === 0xfc) return true
    if (b[0] === 0xfe && (b[1]! & 0xc0) === 0x80) return true
    if (b[0] === 0xff) return true
    const v4at = (i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0
    if (b.slice(0, 10).every((x) => x === 0) && ((b[10] === 0xff && b[11] === 0xff) || (b[10] === 0 && b[11] === 0))) return isPrivate(v4at(12))
    // NAT64 (64:ff9b::/96) und 6to4 (2002::/16) tragen eine IPv4-Adresse in sich
    if (b[0] === 0 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b && b.slice(4, 12).every((x) => x === 0)) return isPrivate(v4at(12))
    if (b[0] === 0x20 && b[1] === 0x02) return isPrivate(v4at(2))
  }
  return false
}

function ipv4(host: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (!m) return null
  const p = m.slice(1).map(Number)
  if (p.some((x) => x > 255)) return null
  return ((p[0]! << 24) | (p[1]! << 16) | (p[2]! << 8) | p[3]!) >>> 0
}

function ipv6(host: string): number[] | null {
  let h = host
  let tail: number[] = []
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(h)
  if (dotted) {
    const v = ipv4(dotted[1]!)
    if (v === null) return null
    tail = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]
    h = h.slice(0, -dotted[1]!.length) + '0:0'
  }
  const halves = h.split('::')
  if (halves.length > 2) return null
  const words = (s: string): number[] | null => {
    if (s === '') return []
    const out: number[] = []
    for (const w of s.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(w)) return null
      out.push(parseInt(w, 16))
    }
    return out
  }
  const a = words(halves[0] ?? '')
  const b = halves.length === 2 ? words(halves[1] ?? '') : []
  if (a === null || b === null) return null
  const fill = 8 - a.length - b.length
  if (fill < 0 || (halves.length === 1 && fill !== 0)) return null
  const all = [...a, ...new Array<number>(fill).fill(0), ...b]
  const bytes = all.flatMap((w) => [w >> 8, w & 255])
  if (tail.length === 4) bytes.splice(12, 4, ...tail)
  return bytes
}

function isPrivate(ip: number): boolean {
  const a = ip >>> 24
  const b = (ip >>> 16) & 255
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 169 && b === 254) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 192 && b === 0 && ((ip >>> 8) & 255) === 0) return true
  return a >= 224
}

export type Kind = { kind: 'image'; ext: string } | { kind: 'pdf' } | { kind: 'html' } | { kind: 'other' }

/** Art am Content-Type; fehlt er oder ist er allgemein, entscheiden die ersten Bytes. Die Endung zählt nicht. */
export function kindOf(contentType: string | null | undefined, head: Uint8Array): Kind {
  const mime = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
  switch (mime) {
    case 'image/png': case 'image/apng': return { kind: 'image', ext: 'png' }
    case 'image/jpeg': case 'image/jpg': case 'image/pjpeg': return { kind: 'image', ext: 'jpg' }
    case 'image/gif': return { kind: 'image', ext: 'gif' }
    case 'image/webp': return { kind: 'image', ext: 'webp' }
    case 'image/heic': case 'image/heif': return { kind: 'image', ext: 'heic' }
    case 'image/avif': return { kind: 'image', ext: 'avif' }
    case 'application/pdf': case 'application/x-pdf': return { kind: 'pdf' }
    case 'text/html': case 'application/xhtml+xml': return { kind: 'html' }
    case '': case 'application/octet-stream': case 'binary/octet-stream': case 'application/binary':
    case 'application/download': case 'application/force-download': case 'text/plain':
      return sniff(head)
    default: return { kind: 'other' }
  }
}

function sniff(b: Uint8Array): Kind {
  const starts = (p: readonly number[], o = 0): boolean => b.length >= o + p.length && p.every((x, i) => b[o + i] === x)
  const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0))
  if (starts([0x89, 0x50, 0x4e, 0x47])) return { kind: 'image', ext: 'png' }
  if (starts([0xff, 0xd8, 0xff])) return { kind: 'image', ext: 'jpg' }
  if (starts(ascii('GIF8'))) return { kind: 'image', ext: 'gif' }
  if (starts(ascii('RIFF')) && starts(ascii('WEBP'), 8)) return { kind: 'image', ext: 'webp' }
  if (starts(ascii('%PDF-'))) return { kind: 'pdf' }
  const text = new TextDecoder().decode(b.slice(0, 64)).trim().toLowerCase()
  if (/^<(!doctype html|html|head|meta)/.test(text)) return { kind: 'html' }
  return { kind: 'other' }
}

export interface Video { provider: 'youtube' | 'vimeo'; id: string }

/** YouTube (watch?v=, youtu.be, shorts, embed, live, m., nocookie) oder Vimeo. */
export function videoOf(url: URL): Video | null {
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, '')
  const parts = url.pathname.split('/').filter((p) => p !== '')
  const valid = (x: string | undefined): x is string => x !== undefined && /^[A-Za-z0-9_-]{6,}$/.test(x)
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const fromPath = parts.length >= 2 && ['shorts', 'embed', 'live'].includes(parts[0]!) ? parts[1] : undefined
    const id = url.searchParams.get('v') ?? fromPath
    return valid(id ?? undefined) ? { provider: 'youtube', id: id! } : null
  }
  if (host === 'youtu.be') return valid(parts[0]) ? { provider: 'youtube', id: parts[0]! } : null
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = [...parts].reverse().find((p) => /^\d{5,}$/.test(p))
    return id ? { provider: 'vimeo', id } : null
  }
  return null
}

/** Vorschaubilder in der Reihenfolge des Versuchs: maxres (1280 × 720), sonst hq (480 × 360). */
export function youtubeThumbnails(id: string): string[] {
  return ['maxresdefault', 'hqdefault'].map((s) => `https://img.youtube.com/vi/${id}/${s}.jpg`)
}

/** oEmbed-Adresse für YouTube oder Vimeo (ohne Schlüssel). */
export function oembedUrl(url: URL): string | null {
  const v = videoOf(url)
  if (!v) return null
  const base = v.provider === 'youtube' ? 'https://www.youtube.com/oembed' : 'https://vimeo.com/api/oembed.json'
  return `${base}?format=json&url=${encodeURIComponent(url.href)}`
}

export interface OEmbed { title?: string; author?: string; thumbnail?: string }

export function parseOEmbed(text: string): OEmbed | null {
  let obj: unknown
  try { obj = JSON.parse(text) } catch { return null }
  if (typeof obj !== 'object' || obj === null) return null
  const r = obj as Record<string, unknown>
  // Zeilenumbrüche und Steuerzeichen raus: der Text landet im Frontmatter (autor) oder im Dateinamen
  const str = (k: string): string | undefined => {
    const v = r[k]
    if (typeof v !== 'string') return undefined
    const t = v.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/gu, ' ').trim()
    return t === '' ? undefined : t
  }
  const out: OEmbed = {}
  const title = str('title'); if (title !== undefined) out.title = title
  const author = str('author_name'); if (author !== undefined) out.author = author
  const thumb = str('thumbnail_url'); if (thumb !== undefined) out.thumbnail = thumb
  return Object.keys(out).length === 0 ? null : out
}

interface Tag { name: string; attrs: Map<string, string> }

/** Tags mit Attributen bis `<body>`; Kommentare, Skripte und Stile werden übersprungen. */
function tags(html: string, names: ReadonlySet<string>): Tag[] {
  const out: Tag[] = []
  const s = html
  const n = s.length
  const lower = s.toLowerCase()
  let i = 0
  const space = (c: string | undefined): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r'
  while (i < n) {
    if (s[i] !== '<') { i++; continue }
    if (s.startsWith('<!--', i)) { const e = s.indexOf('-->', i + 4); i = e === -1 ? n : e + 3; continue }
    let j = i + 1
    while (j < n && /[A-Za-z0-9]/.test(s[j]!)) j++
    const name = lower.slice(i + 1, j)
    if (name === 'script' || name === 'style') { const e = lower.indexOf(`</${name}`, j); i = e === -1 ? n : e + 2 + name.length; continue }
    if (name === 'body') break
    const attrs = new Map<string, string>()
    while (j < n && s[j] !== '>') {
      while (j < n && (space(s[j]) || s[j] === '/')) j++
      const k0 = j
      while (j < n && s[j] !== '=' && s[j] !== '>' && !space(s[j]) && s[j] !== '/') j++
      const key = lower.slice(k0, j)
      while (j < n && space(s[j])) j++
      let value = ''
      if (s[j] === '=') {
        j++
        while (j < n && space(s[j])) j++
        const q = s[j]
        if (q === '"' || q === "'") {
          const e = s.indexOf(q, j + 1)
          value = s.slice(j + 1, e === -1 ? n : e)
          j = e === -1 ? n : e + 1
        } else {
          const v0 = j
          while (j < n && !space(s[j]) && s[j] !== '>') j++
          value = s.slice(v0, j)
        }
      }
      if (key !== '') { if (!attrs.has(key)) attrs.set(key, value) } else if (j < n && s[j] !== '>') j++
    }
    if (names.has(name)) out.push({ name, attrs })
    i = j + 1
  }
  return out
}

/** Häufige HTML-Entitäten in Attributwerten. */
export function decodeEntities(s: string): string {
  if (!s.includes('&')) return s
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (m, e: string) => {
    const k = e.toLowerCase()
    if (k === 'amp') return '&'
    if (k === 'quot') return '"'
    if (k === 'apos') return "'"
    if (k === 'lt') return '<'
    if (k === 'gt') return '>'
    if (k === 'nbsp') return ' '
    const code = k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)
    try { return String.fromCodePoint(code) } catch { return m }
  })
}

const PAGE_TAGS = new Set(['meta', 'link', 'base'])

/** Bild einer Seite: og:image, sonst twitter:image, sonst `<link rel="image_src">`; relativ aufgelöst, nur http/https. */
export function imageUrlInHtml(html: string, base: URL): string | null {
  let og: string | undefined
  let twitter: string | undefined
  let imageSrc: string | undefined
  let baseUrl = base
  for (const t of tags(html, PAGE_TAGS)) {
    const a = t.attrs
    if (t.name === 'base') {
      const h = a.get('href')
      if (h !== undefined) { try { baseUrl = new URL(decodeEntities(h), base) } catch { /* bleibt */ } }
    } else if (t.name === 'meta') {
      const key = (a.get('property') ?? a.get('name') ?? a.get('itemprop') ?? '').toLowerCase()
      const content = a.get('content')?.trim()
      if (!content) continue
      if (og === undefined && ['og:image', 'og:image:url', 'og:image:secure_url'].includes(key)) og = content
      if (twitter === undefined && ['twitter:image', 'twitter:image:src'].includes(key)) twitter = content
    } else if (t.name === 'link') {
      const rel = (a.get('rel') ?? '').toLowerCase().split(/\s+/)
      const h = a.get('href')?.trim()
      if (imageSrc === undefined && rel.includes('image_src') && h) imageSrc = h
    }
  }
  for (const raw of [og, twitter, imageSrc]) {
    if (raw === undefined) continue
    try {
      const u = new URL(decodeEntities(raw), baseUrl)
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href
    } catch { /* nächster */ }
  }
  return null
}

/** „Cover <Titel>.jpg“ ohne Zeichen, die in Dateinamen oder Links stören. */
export function coverFileName(title: string, ext: string): string {
  const clean = title.replace(/\p{Cf}/gu, '').replace(/[/\\:*?"<>|#^[\]\r\n\t]/g, ' ').replace(/\p{Cc}/gu, ' ').split(' ').filter((x) => x !== '').join(' ')
  const short = [...clean].slice(0, 60).join('').trim()
  return `${short === '' ? 'Cover' : `Cover ${short}`}.${ext}`
}

/** Größe nach dem Verkleinern auf höchstens `max` an der längsten Kante (nie vergrößern). */
export function fitSize(width: number, height: number, max = MAX_PIXELS): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Breite und Höhe aus dem Kopf von PNG, GIF, JPEG oder WebP, bevor das Bild entpackt wird; sonst null. */
export function imageSize(b: Uint8Array): { width: number; height: number } | null {
  const u16be = (i: number) => (b[i]! << 8) | b[i + 1]!
  const u16le = (i: number) => b[i]! | (b[i + 1]! << 8)
  const u32be = (i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { width: u32be(16), height: u32be(20) }
  if (b.length >= 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { width: u16le(6), height: u16le(8) }
  if (b.length >= 30 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') {
    const chunk = String.fromCharCode(...b.slice(12, 16))
    if (chunk === 'VP8X') return { width: 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16)), height: 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16)) }
    if (chunk === 'VP8 ') return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff }
    if (chunk === 'VP8L') {
      const bits = (b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24)) >>> 0
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
    }
    return null
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue }
      const marker = b[i + 1]!
      if (marker === 0xff) { i++; continue }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue }
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { width: u16be(i + 7), height: u16be(i + 5) }
      }
      i += 2 + u16be(i + 2)
    }
  }
  return null
}

/** Mehr Bildpunkte werden gar nicht erst entpackt (schützt den Speicher, vor allem am iPhone). */
export const MAX_DECODE_PIXELS = 50_000_000
