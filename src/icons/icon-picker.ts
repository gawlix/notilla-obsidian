// „Icon ändern …“: Suche, Raster aller Lucide-Icons, Farbe; Klick auf ein Icon speichert und schließt.
import { getIconIds, Modal, setIcon, type App } from 'obsidian'
import type { IconChoice } from '../core/data.ts'
import { COLOR_NAMES, PALETTE, type ColorId } from '../core/keywords.ts'

const PAGE = 240
const plain = (id: string) => id.replace(/^lucide-/, '')

export class IconPickerModal extends Modal {
  private readonly current: IconChoice | null
  private readonly onPick: (choice: IconChoice | null) => void
  private color: ColorId | undefined
  private query = ''
  private gridEl!: HTMLElement
  private shown = 0
  private matches: string[] = []
  private sentinel: IntersectionObserver | null = null

  constructor(app: App, current: IconChoice | null, onPick: (choice: IconChoice | null) => void) {
    super(app)
    this.current = current
    this.onPick = onPick
    this.color = current?.color
  }

  override onOpen(): void {
    this.setTitle('Icon ändern')
    this.modalEl.addClass('notilla-icon-modal')
    const input = this.contentEl.createEl('input', { type: 'search', cls: 'notilla-icon-search', placeholder: 'Icon suchen, z. B. star, book, heart', attr: { 'aria-label': 'Icon suchen' } })
    input.addEventListener('input', () => { this.query = input.value.trim().toLowerCase(); this.fill() })
    window.setTimeout(() => input.focus(), 0)
    this.gridEl = this.contentEl.createDiv({ cls: 'notilla-icon-grid' })

    const colors = this.contentEl.createDiv({ cls: 'notilla-icon-colors' })
    const swatches: HTMLButtonElement[] = []
    const none = colors.createEl('button', { cls: 'notilla-icon-nocolor', text: 'Ohne Farbe' })
    const mark = () => {
      none.toggleClass('is-active', this.color === undefined)
      swatches.forEach((s) => s.toggleClass('is-active', s.dataset['color'] === this.color))
      this.gridEl.style.color = this.color ? PALETTE[this.color] : ''
    }
    none.addEventListener('click', () => { this.color = undefined; mark() })
    for (const c of Object.keys(PALETTE) as ColorId[]) {
      const s = colors.createEl('button', { cls: 'notilla-icon-swatch', attr: { 'aria-label': COLOR_NAMES[c], title: COLOR_NAMES[c], 'data-color': c, style: `background:${PALETTE[c]}` } })
      s.addEventListener('click', () => { this.color = c; mark() })
      swatches.push(s)
    }
    const reset = colors.createEl('button', { cls: 'notilla-icon-reset', text: 'Standard wiederherstellen' })
    reset.addEventListener('click', () => { this.onPick(null); this.close() })
    mark()
    this.fill()
  }

  private fill(): void {
    const all = getIconIds().map(plain).filter((id, i, a) => a.indexOf(id) === i).sort()
    this.matches = this.query === '' ? all : all.filter((id) => id.includes(this.query))
    const cur = this.current?.name
    if (cur && this.matches.includes(cur)) this.matches = [cur, ...this.matches.filter((m) => m !== cur)]
    this.gridEl.empty()
    this.shown = 0
    this.sentinel?.disconnect()
    if (this.matches.length === 0) { this.gridEl.createDiv({ cls: 'notilla-icon-none', text: 'Kein Icon gefunden.' }); return }
    this.more()
  }

  /** Nur so viele Icons zeichnen, wie sichtbar werden; beim Scrollen kommen weitere dazu. */
  private more(): void {
    this.gridEl.querySelector('.notilla-icon-more')?.remove()
    const next = this.matches.slice(this.shown, this.shown + PAGE)
    for (const id of next) {
      const b = this.gridEl.createEl('button', { cls: 'notilla-icon-cell' + (id === this.current?.name ? ' is-current' : ''), attr: { 'aria-label': id, title: id } })
      setIcon(b, id)
      b.addEventListener('click', () => {
        this.onPick(this.color ? { name: id, color: this.color } : { name: id })
        this.close()
      })
    }
    this.shown += next.length
    if (this.shown < this.matches.length) {
      const s = this.gridEl.createDiv({ cls: 'notilla-icon-more' })
      this.sentinel = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { this.sentinel?.disconnect(); this.more() } }, { root: this.gridEl })
      this.sentinel.observe(s)
    }
  }

  override onClose(): void {
    this.sentinel?.disconnect()
    this.contentEl.empty()
  }
}
