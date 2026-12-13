// Coverlink laden (wie Notillas CoverFetcher.swift): direkte Bilder, YouTube (maxres, sonst hq), Vimeo (oEmbed), jede
// Webseite (og:image …) und PDFs (Seite 1). Das Bild wird verkleinert (höchstens 1600 px) und als JPG zurückgegeben,
// bei Transparenz als PNG. Nur http/https ins Internet; Zeitlimit je Anfrage; Größenlimit je Art.
// Grenzen: requestUrl folgt Weiterleitungen selbst (das Ziel lässt sich nicht noch einmal prüfen), lädt die Antwort
// ganz, bevor die Größe geprüft werden kann, und lässt sich nicht abbrechen. Namen, die erst per DNS auf eine lokale
// Adresse zeigen, erkennt die Prüfung nicht. Gelesen werden nur Bilder, der Rest wird verworfen.
import { loadPdfJs, requestUrl } from 'obsidian'
import {
  fitSize, imageSize, imageUrlInHtml, MAX_DECODE_PIXELS, isAllowed, kindOf, MAX_HTML_BYTES, MAX_IMAGE_BYTES, MAX_PDF_BYTES, MAX_PIXELS, normalizeLink, oembedUrl,
  parseOEmbed, videoOf, YOUTUBE_MIN_WIDTH, youtubeThumbnails, type Kind, type OEmbed,
} from '../core/literature/cover-link.ts'

export interface CoverImage { data: ArrayBuffer; ext: 'jpg' | 'png'; width: number; height: number }
export type CoverSource = 'image' | 'youtube' | 'vimeo' | 'page' | 'pdf'
export interface CoverResult { image: CoverImage; source: CoverSource; title?: string; author?: string }

/** Fehler mit Text für die Oberfläche (Wortlaut wie in Notilla). */
export class CoverError extends Error {}

const ERR = {
  invalid: 'Das ist kein Link. Füg eine Adresse mit http oder https ein.',
  forbidden: 'Dieser Link geht nicht: nur Adressen aus dem Internet (http oder https), keine lokalen.',
  noImage: 'Unter diesem Link wurde kein Bild gefunden.',
  offline: 'Der Link ließ sich nicht laden. Bist du online?',
  timeout: 'Der Link hat nicht rechtzeitig geantwortet.',
  tooLarge: (mb: number) => `Die Datei ist größer als ${mb} MB.`,
} as const

const TIMEOUT_MS = 15_000
const PDF_TIMEOUT_MS = 90_000

export function coverCaption(r: CoverResult): string {
  const what = { image: 'Bild', youtube: 'YouTube-Vorschaubild', vimeo: 'Vimeo-Vorschaubild', page: 'Bild der Seite', pdf: 'Seite 1 der PDF' }[r.source]
  return `${what} · ${r.image.width} × ${r.image.height}`
}

interface Loaded { data: ArrayBuffer; kind: Kind; mime: string; url: URL }

function header(headers: Record<string, string>, name: string): string | null {
  const k = Object.keys(headers).find((h) => h.toLowerCase() === name)
  return k === undefined ? null : headers[k] ?? null
}

async function load(url: URL, timeoutMs = TIMEOUT_MS): Promise<Loaded> {
  if (!isAllowed(url)) throw new CoverError(ERR.forbidden)
  let timer = 0
  const timeout = new Promise<never>((_, reject) => { timer = window.setTimeout(() => reject(new CoverError(ERR.timeout)), timeoutMs) })
  try {
    const res = await Promise.race([
      requestUrl({ url: url.href, method: 'GET', throw: false, headers: { Accept: 'image/*, text/html;q=0.9, application/pdf;q=0.8, */*;q=0.5' } }),
      timeout,
    ])
    if (res.status >= 400) throw new CoverError(ERR.noImage)
    const data = res.arrayBuffer
    const mime = header(res.headers, 'content-type') ?? ''
    const kind = kindOf(mime, new Uint8Array(data.slice(0, 64)))
    const limit = kind.kind === 'pdf' ? MAX_PDF_BYTES : kind.kind === 'html' ? Infinity : MAX_IMAGE_BYTES
    if (data.byteLength > limit) throw new CoverError(ERR.tooLarge(Math.round(limit / 1024 / 1024)))
    return { data: kind.kind === 'html' ? data.slice(0, MAX_HTML_BYTES) : data, kind, mime, url }
  } catch (e) {
    if (e instanceof CoverError) throw e
    throw new CoverError(ERR.offline, { cause: e })
  } finally {
    window.clearTimeout(timer)
  }
}

/** Lädt einen Link und liefert das fertig verkleinerte Bild. */
export async function fetchCover(raw: string): Promise<CoverResult> {
  const url = normalizeLink(raw)
  if (url === null) throw new CoverError(ERR.invalid)
  if (!isAllowed(url)) throw new CoverError(ERR.forbidden)
  const video = videoOf(url)
  if (video?.provider === 'youtube') return youtube(video.id, url)
  if (video?.provider === 'vimeo') {
    const r = await vimeo(url).catch(() => null)
    if (r !== null) return r
  }
  return page(url)
}

async function oembed(url: URL): Promise<OEmbed | null> {
  const o = oembedUrl(url)
  if (o === null) return null
  try {
    const loaded = await load(new URL(o))
    return parseOEmbed(new TextDecoder().decode(loaded.data))
  } catch {
    return null
  }
}

function withInfo(r: CoverResult, o: OEmbed | null): CoverResult {
  const out = { ...r }
  if (o?.title !== undefined) out.title = o.title
  if (o?.author !== undefined) out.author = o.author
  return out
}

async function youtube(id: string, url: URL): Promise<CoverResult> {
  const info = oembed(url)
  const thumbs = youtubeThumbnails(id)
  for (let i = 0; i < thumbs.length; i++) {
    try {
      const loaded = await load(new URL(thumbs[i]!))
      if (loaded.kind.kind !== 'image') continue
      const img = await processImage(loaded.data, loaded.mime)
      // maxres fehlt oder ist nur der kleine Platzhalter: hq versuchen
      if (i < thumbs.length - 1 && img.width < YOUTUBE_MIN_WIDTH) continue
      return withInfo({ image: img, source: 'youtube' }, await info)
    } catch { /* nächstes Vorschaubild */ }
  }
  throw new CoverError(ERR.noImage)
}

async function vimeo(url: URL): Promise<CoverResult> {
  const o = await oembed(url)
  const thumb = o?.thumbnail === undefined ? null : normalizeLink(o.thumbnail)
  if (thumb === null || !isAllowed(thumb)) throw new CoverError(ERR.noImage)
  const loaded = await load(thumb)
  if (loaded.kind.kind !== 'image') throw new CoverError(ERR.noImage)
  return withInfo({ image: await processImage(loaded.data, loaded.mime), source: 'vimeo' }, o)
}

async function page(url: URL): Promise<CoverResult> {
  // PDFs dürfen länger laden; die Art steht erst nach dem Laden fest, daher das längere Limit für alle Seiten
  const loaded = await load(url, PDF_TIMEOUT_MS)
  switch (loaded.kind.kind) {
    case 'image': return { image: await processImage(loaded.data, loaded.mime), source: 'image' }
    case 'pdf': return { image: await renderPdf(loaded.data), source: 'pdf' }
    case 'html': {
      const html = new TextDecoder().decode(loaded.data)
      const found = imageUrlInHtml(html, loaded.url)
      const img = found === null ? null : normalizeLink(found)
      if (img === null || !isAllowed(img)) throw new CoverError(ERR.noImage)
      const second = await load(img)
      if (second.kind.kind !== 'image') throw new CoverError(ERR.noImage)
      return { image: await processImage(second.data, second.mime), source: 'page' }
    }
    default: throw new CoverError(ERR.noImage)
  }
}

// ---------- Bild verkleinern ----------

async function decode(data: ArrayBuffer, mime: string): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  const blob = new Blob([data], { type: mime.split(';')[0] || 'application/octet-stream' })
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob)
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
    } catch { /* zweiter Weg über <img> */ }
  }
  const src = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(src) }
  } catch (e) {
    URL.revokeObjectURL(src)
    throw new CoverError(ERR.noImage, { cause: e })
  }
}

function hasAlpha(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const px = ctx.getImageData(0, 0, w, h).data
  for (let i = 3; i < px.length; i += 16) if (px[i]! < 250) return true
  return false
}

async function encode(canvas: HTMLCanvasElement, png: boolean): Promise<ArrayBuffer> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, png ? 'image/png' : 'image/jpeg', 0.88))
  if (blob === null) throw new CoverError(ERR.noImage)
  return blob.arrayBuffer()
}

async function processImage(data: ArrayBuffer, mime: string): Promise<CoverImage> {
  const head = imageSize(new Uint8Array(data.slice(0, 64 * 1024)))
  if (head !== null && head.width * head.height > MAX_DECODE_PIXELS) throw new CoverError(ERR.noImage)
  const img = await decode(data, mime)
  try {
    if (img.width <= 0 || img.height <= 0) throw new CoverError(ERR.noImage)
    const size = fitSize(img.width, img.height, MAX_PIXELS)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new CoverError(ERR.noImage)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img.source, 0, 0, size.width, size.height)
    const png = hasAlpha(ctx, size.width, size.height)
    const out = await encode(canvas, png)
    canvas.width = 0
    canvas.height = 0
    return { data: out, ext: png ? 'png' : 'jpg', ...size }
  } finally {
    img.close()
  }
}

/** Seite 1 einer PDF als Bild (Obsidians eingebautes pdf.js), weißer Hintergrund. */
async function renderPdf(data: ArrayBuffer): Promise<CoverImage> {
  try {
    const pdfjs = await loadPdfJs() as {
      getDocument: (src: { data: Uint8Array; isEvalSupported: boolean; disableFontFace: boolean; stopAtErrors: boolean }) => { promise: Promise<{ getPage: (n: number) => Promise<PdfPage>; destroy?: () => Promise<void> }> }
    }
    // Fremde PDF: kein eval in pdf.js (CVE-2024-4367), keine eigenen Schriften, bei Fehlern aufhören
    const doc = await withTimeout(pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, disableFontFace: true, stopAtErrors: true }).promise)
    try {
      const pageOne = await withTimeout(doc.getPage(1))
      const base = pageOne.getViewport({ scale: 1 })
      if (!(base.width > 0 && base.height > 0)) throw new CoverError(ERR.noImage)
      const scale = Math.min(4, MAX_PIXELS / Math.max(base.width, base.height))
      const vp = pageOne.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(vp.width)
      canvas.height = Math.round(vp.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new CoverError(ERR.noImage)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await withTimeout(pageOne.render({ canvasContext: ctx, viewport: vp }).promise)
      const size = { width: canvas.width, height: canvas.height }
      const out = await encode(canvas, false)
      canvas.width = 0
      canvas.height = 0
      return { data: out, ext: 'jpg', ...size }
    } finally {
      await doc.destroy?.()
    }
  } catch (e) {
    if (e instanceof CoverError) throw e
    throw new CoverError(ERR.noImage, { cause: e })
  }
}

/** pdf.js hat kein eigenes Zeitlimit: eine kaputte PDF soll das Fenster nicht ewig auf „Lädt …“ lassen. */
function withTimeout<T>(p: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
  let timer = 0
  const t = new Promise<never>((_, reject) => { timer = window.setTimeout(() => reject(new CoverError(ERR.timeout)), ms) })
  return Promise.race([p, t]).finally(() => window.clearTimeout(timer))
}

interface PdfViewport { width: number; height: number }
interface PdfPage {
  getViewport: (o: { scale: number }) => PdfViewport
  render: (o: { canvasContext: CanvasRenderingContext2D; viewport: PdfViewport }) => { promise: Promise<void> }
}
