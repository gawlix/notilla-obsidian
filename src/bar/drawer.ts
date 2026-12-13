// Overlay, das von unten über den Text gleitet. Höhe am Griff ziehbar (drawerRatio), Esc/×/Kopf/Griff-Tippen schließt.
import { Menu, setIcon, type MarkdownView } from 'obsidian'
import { drawerHeight, ratioFor } from '../core/drawer-rules.ts'
import type NotillaPlugin from '../main.ts'
import { toolOf, type ToolContext } from './tools/registry.ts'

export interface DrawerHost {
  close(): void
  move(kind: string, to: 'left' | 'right'): void
  hide(kind: string): void
  updateBadges(): void
}

export class Drawer {
  readonly el: HTMLElement
  /** Rahmen über der Leiste: schneidet ab, damit das Overlay beim Gleiten hinter der Leiste verschwindet. */
  private readonly wrap: HTMLElement
  private readonly plugin: NotillaPlugin
  private readonly view: MarkdownView
  private readonly host: DrawerHost
  private readonly headIcon: HTMLElement
  private readonly headTitle: HTMLElement
  private readonly headCount: HTMLElement
  private readonly styleBtn: HTMLButtonElement
  private readonly bodyEl: HTMLElement
  private kind: string | null = null
  private cleanup: (() => void) | null = null
  private resize: ResizeObserver

  constructor(plugin: NotillaPlugin, view: MarkdownView, host: DrawerHost) {
    this.plugin = plugin
    this.view = view
    this.host = host
    this.wrap = createDiv({ cls: 'notilla-drawer-wrap' })
    view.contentEl.insertAdjacentElement('afterend', this.wrap)
    this.el = this.wrap.createDiv({ cls: 'notilla-drawer', attr: { role: 'region', 'aria-hidden': 'true' } })

    const grip = this.el.createDiv({ cls: 'notilla-drawer-grip', attr: { role: 'separator', 'aria-label': 'Höhe ändern', tabindex: '0' } })
    grip.createDiv({ cls: 'notilla-drawer-grip-bar' })
    this.dragHandling(grip)

    const head = this.el.createDiv({ cls: 'notilla-drawer-head' })
    const title = head.createDiv({ cls: 'notilla-drawer-title' })
    this.headIcon = title.createSpan({ cls: 'notilla-drawer-icon' })
    this.headTitle = title.createSpan({ cls: 'notilla-drawer-name' })
    this.headCount = title.createSpan({ cls: 'notilla-drawer-count' })
    title.addEventListener('click', () => this.host.close())
    const actions = head.createDiv({ cls: 'notilla-drawer-actions' })
    this.styleBtn = actions.createEl('button', { cls: 'clickable-icon notilla-drawer-style' })
    this.styleBtn.addEventListener('click', () => void this.toggleStyle())
    const more = actions.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Mehr' } })
    setIcon(more, 'more-horizontal')
    more.addEventListener('click', (ev) => {
      const kind = this.kind
      if (!kind) return
      const menu = new Menu()
      menu.addItem((i) => i.setTitle('Nach links').setIcon('arrow-left').onClick(() => this.host.move(kind, 'left')))
      menu.addItem((i) => i.setTitle('Nach rechts').setIcon('arrow-right').onClick(() => this.host.move(kind, 'right')))
      menu.addItem((i) => i.setTitle('Ausblenden').setIcon('eye-off').onClick(() => this.host.hide(kind)))
      menu.showAtMouseEvent(ev)
    })
    const close = actions.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Schließen' } })
    setIcon(close, 'x')
    close.addEventListener('click', () => this.host.close())

    this.bodyEl = this.el.createDiv({ cls: 'notilla-drawer-body' })
    this.resize = new ResizeObserver(() => this.applyHeight())
    this.resize.observe(view.contentEl)
  }

  get open(): string | null { return this.kind }

  private available(): number {
    return this.view.contentEl.clientHeight
  }

  private applyHeight(): void {
    this.setHeight(drawerHeight(this.plugin.store.data.drawerRatio, this.available()))
    this.wrap.style.bottom = `${this.barHeight()}px`
  }

  /** Platz über dem Overlay für den Schatten. */
  private setHeight(h: number): void {
    this.el.style.height = `${h}px`
    this.wrap.style.height = `${h + 24}px`
  }

  private barHeight(): number {
    const bar = this.wrap.parentElement?.querySelector<HTMLElement>(':scope > .notilla-bar')
    if (!bar) return 0
    const margin = parseFloat(getComputedStyle(bar).marginBottom) || 0
    return bar.offsetHeight + margin
  }

  private dragHandling(grip: HTMLElement): void {
    let startY = 0
    let startH = 0
    let moved = false
    const onMove = (e: PointerEvent) => {
      const dy = startY - e.clientY
      if (Math.abs(dy) > 3) moved = true
      if (!moved) return
      const avail = this.available()
      const h = Math.max(Math.min(startH + dy, avail - 24), Math.min(140, avail))
      this.setHeight(h)
    }
    const end = (e: PointerEvent) => {
      if (grip.hasPointerCapture(e.pointerId)) grip.releasePointerCapture(e.pointerId)
      grip.removeEventListener('pointermove', onMove)
      grip.removeEventListener('pointerup', onUp)
      grip.removeEventListener('pointercancel', onCancel)
      this.el.removeClass('is-dragging')
    }
    // Abgebrochen (z. B. iOS-Geste): Höhe nicht speichern, nicht schließen (Prüfung 10.12.)
    const onCancel = (e: PointerEvent) => { end(e); if (moved) this.setHeight(startH) }
    const onUp = (e: PointerEvent) => {
      end(e)
      if (!moved) { this.host.close(); return }
      const ratio = ratioFor(this.el.offsetHeight, this.available())
      void this.plugin.store.update((d) => ({ ...d, drawerRatio: ratio }))
    }
    grip.addEventListener('pointerdown', (e) => {
      startY = e.clientY
      startH = this.el.offsetHeight
      moved = false
      this.el.addClass('is-dragging')
      grip.setPointerCapture(e.pointerId)
      grip.addEventListener('pointermove', onMove)
      grip.addEventListener('pointerup', onUp)
      grip.addEventListener('pointercancel', onCancel)
    })
    grip.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      e.preventDefault()
      const step = e.key === 'ArrowUp' ? 0.05 : -0.05
      void this.plugin.store.update((d) => ({ ...d, drawerRatio: Math.min(0.8, Math.max(0.2, d.drawerRatio + step)) }))
    })
  }

  private context(): ToolContext | null {
    const file = this.view.file
    if (!file || !this.kind) return null
    return {
      plugin: this.plugin, file, view: this.view,
      style: this.plugin.store.data.toolStyles[this.kind] ?? this.plugin.store.data.settings.toolStyle,
      updateBadge: () => { this.host.updateBadges(); this.drawCount() },
      close: () => this.host.close(),
    }
  }

  show(kind: string): void {
    this.kind = kind
    this.applyHeight()
    this.render()
    this.el.addClass('is-open')
    this.wrap.addClass('is-open')
    this.el.setAttr('aria-hidden', 'false')
  }

  hide(): void {
    this.cleanup?.()
    this.cleanup = null
    this.kind = null
    this.el.removeClass('is-open')
    this.wrap.removeClass('is-open')
    this.el.setAttr('aria-hidden', 'true')
  }

  /** Inhalt neu zeichnen (Notizwechsel, neue Daten). */
  render(): void {
    if (!this.kind) return
    const tool = toolOf(this.kind)
    const ctx = this.context()
    this.cleanup?.()
    this.cleanup = null
    this.bodyEl.empty()
    if (!tool || !ctx) return
    setIcon(this.headIcon, tool.icon)
    this.headTitle.setText(tool.title)
    this.drawCount()
    this.styleBtn.toggleClass('is-hidden', tool.styles !== true)
    setIcon(this.styleBtn, ctx.style === 'tiles' ? 'list' : 'layout-grid')
    this.styleBtn.setAttr('aria-label', ctx.style === 'tiles' ? 'Als Liste' : 'Als Kacheln')
    this.bodyEl.toggleClass('is-fill', tool.fills === true)
    this.cleanup = tool.render(this.bodyEl, ctx)
  }

  private drawCount(): void {
    const tool = this.kind ? toolOf(this.kind) : undefined
    const ctx = this.context()
    const n = tool?.count && ctx ? tool.count(ctx) : null
    this.headCount.setText(n !== null && n !== undefined && n > 0 ? String(n) : '')
  }

  private async toggleStyle(): Promise<void> {
    const kind = this.kind
    if (!kind) return
    const now = this.plugin.store.data.toolStyles[kind] ?? this.plugin.store.data.settings.toolStyle
    await this.plugin.store.update((d) => ({ ...d, toolStyles: { ...d.toolStyles, [kind]: now === 'tiles' ? 'list' : 'tiles' } }))
    this.render()
  }

  heightChanged(): void {
    if (this.kind) this.applyHeight()
  }

  destroy(): void {
    this.hide()
    this.resize.disconnect()
    this.wrap.remove()
  }
}
