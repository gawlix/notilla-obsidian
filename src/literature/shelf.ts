// Cover, Regal und Raster: gemeinsam für die Literatur-Seite und die Bases-Ansicht „Regal“ (Notilla: WorkCoverView,
// LiteratureView.shelf, LiteratureKindPage.grid).
import { setIcon, type App } from 'obsidian'
import { kindInfo, statusLabel, type CustomKind } from '../core/literature/kinds.ts'
import { placeholderColor } from '../core/literature/page.ts'
import type { Work } from '../core/literature/work.ts'

export const SHELF_COVER = 104
const STATUS_ICON = { vorgemerkt: 'list', dabei: 'bookmark', fertig: 'check' } as const

export interface CoverOptions { badge?: boolean; rating?: boolean }

/** Breite eines Covers in Regal und Raster: Videos sind quer und 2,2-mal so breit. */
export function coverWidth(w: Work, base: number, custom: readonly CustomKind[]): number {
  const info = w.kind === null ? null : kindInfo(w.kind, custom)
  return info?.base === 'video' && base >= 70 && base <= 160 ? Math.round(base * 2.2) : base
}

export function coverAspect(w: Work, custom: readonly CustomKind[]): number {
  return (w.kind === null ? null : kindInfo(w.kind, custom))?.aspect ?? 1.5
}

/** Bild der Datei aus `cover` (über Obsidians Link-Auflösung); null ohne oder wenn es die Datei nicht gibt. */
export function coverSrc(app: App, w: Work): string | null {
  if (w.cover === '') return null
  const file = app.metadataCache.getFirstLinkpathDest(w.cover, w.path)
  return file ? app.vault.getResourcePath(file) : null
}

export function renderCover(parent: HTMLElement, app: App, w: Work, width: number, custom: readonly CustomKind[],
  opts: CoverOptions = {}): HTMLElement {
  const height = Math.round(width * coverAspect(w, custom))
  const box = parent.createDiv({ cls: 'notilla-cover' })
  box.style.width = `${width}px`
  box.style.height = `${height}px`
  box.toggleClass('is-small', width < 100)
  const src = coverSrc(app, w)
  if (src !== null) {
    const img = box.createEl('img', { attr: { src, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' } })
    img.addEventListener('error', () => { img.remove(); placeholder(box, w, width) }, { once: true })
  } else {
    placeholder(box, w, width)
  }
  if (opts.badge && w.status !== null) {
    const badge = box.createDiv({ cls: `notilla-cover-badge is-${w.status}` })
    setIcon(badge, STATUS_ICON[w.status])
    badge.setAttr('aria-label', statusLabel(w.status, w.kind, custom))
  }
  if (opts.rating && w.rating !== null) {
    const pill = box.createDiv({ cls: 'notilla-cover-rating', attr: { 'aria-label': `${w.rating} von 5 Sternen` } })
    pill.createSpan({ cls: 'notilla-star', text: '★' })
    pill.appendText(` ${w.rating}`)
  }
  return box
}

function placeholder(box: HTMLElement, w: Work, width: number): void {
  box.addClass('is-placeholder')
  box.style.backgroundColor = placeholderColor(w.title)
  const text = box.createDiv({ cls: 'notilla-cover-text' })
  text.toggleClass('is-large', width >= 120)
  text.createDiv({ cls: 'notilla-cover-title', text: w.title })
  if (w.subtitle !== '') text.createDiv({ cls: 'notilla-cover-subtitle', text: w.subtitle })
}

/** Status unter dem Cover; ohne Art „Art wählen“. */
export function renderStatusText(parent: HTMLElement, w: Work, custom: readonly CustomKind[]): void {
  if (w.kind === null) { parent.createDiv({ cls: 'notilla-shelf-status is-missing', text: 'Art wählen' }); return }
  if (w.status === null) return
  parent.createDiv({ cls: `notilla-shelf-status${w.status === 'dabei' ? ' is-active' : ''}`, text: statusLabel(w.status, w.kind, custom) })
}

export type OpenWork = (w: Work, ev: MouseEvent) => void

function item(parent: HTMLElement, app: App, w: Work, base: number, custom: readonly CustomKind[], onOpen: OpenWork): HTMLElement {
  const width = coverWidth(w, base, custom)
  const el = parent.createDiv({ cls: 'notilla-shelf-item', attr: { role: 'button', tabindex: '0', 'aria-label': w.title } })
  el.style.width = `${width}px`
  el.dataset['path'] = w.path
  renderCover(el, app, w, width, custom, { badge: true, rating: true })
  el.createDiv({ cls: 'notilla-shelf-title', text: w.title })
  renderStatusText(el, w, custom)
  el.addEventListener('click', (ev) => onOpen(w, ev))
  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onOpen(w, new MouseEvent('click', { metaKey: ev.metaKey, ctrlKey: ev.ctrlKey })) }
  })
  return el
}

/** Waagrecht scrollende Reihe (Übersicht). */
export function renderShelfRow(parent: HTMLElement, app: App, works: readonly Work[], custom: readonly CustomKind[], onOpen: OpenWork): HTMLElement {
  const row = parent.createDiv({ cls: 'notilla-shelf-row' })
  for (const w of works) item(row, app, w, SHELF_COVER, custom, onOpen)
  return row
}

/** Umbrechendes Raster (Seite je Art, Bases ohne Gruppen). */
export function renderGrid(parent: HTMLElement, app: App, works: readonly Work[], custom: readonly CustomKind[], onOpen: OpenWork): HTMLElement {
  const grid = parent.createDiv({ cls: 'notilla-shelf-grid' })
  for (const w of works) item(grid, app, w, SHELF_COVER, custom, onOpen)
  return grid
}
