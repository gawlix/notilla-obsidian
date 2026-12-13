// Zeile 2: Werkzeug-Reiter mit Zahl/Punkt, Kontextmenü, „+ Mehr“. Wird es eng: erst nur der offene Reiter mit Namen,
// dann nur Icons, dann waagerecht scrollbar.
import { Menu, setIcon } from 'obsidian'
import { longPressMenu } from '../views/menu-util.ts'
import { hiddenTools, moveTool, rowMode, type MoveTo } from '../core/drawer-rules.ts'
import type NotillaPlugin from '../main.ts'
import { toolOf, type ToolContext } from './tools/registry.ts'

export interface ToolsHost {
  openKind(): string | null
  toggle(kind: string): void
  context(kind: string): ToolContext | null
}

const ICON_ONLY = 40

export class ToolsRow {
  private readonly el: HTMLElement
  private readonly plugin: NotillaPlugin
  private readonly host: ToolsHost
  private buttons = new Map<string, HTMLButtonElement>()
  private resize: ResizeObserver
  private fullWidths = new Map<string, number>()
  private moreWidth = 0

  constructor(el: HTMLElement, plugin: NotillaPlugin, host: ToolsHost) {
    this.el = el
    this.plugin = plugin
    this.host = host
    this.el.setAttr('role', 'tablist')
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(this.el)
  }

  destroy(): void { this.resize.disconnect() }

  render(): void {
    this.el.empty()
    this.buttons.clear()
    const tools = this.plugin.store.data.tools
    const open = this.host.openKind()
    for (const kind of tools) {
      const tool = toolOf(kind)
      if (!tool) continue
      const b = this.el.createEl('button', { cls: 'notilla-tab-btn' + (open === kind ? ' is-active' : ''), attr: { role: 'tab', 'aria-selected': String(open === kind), 'aria-label': tool.title } })
      setIcon(b.createSpan({ cls: 'notilla-tab-icon' }), tool.icon)
      b.createSpan({ cls: 'notilla-tab-name', text: tool.title })
      b.createSpan({ cls: 'notilla-tab-badge' })
      b.addEventListener('click', () => this.host.toggle(kind))
      longPressMenu(b)
      b.addEventListener('contextmenu', (ev) => {
        ev.preventDefault()
        const menu = new Menu()
        const mv = (to: MoveTo) => void this.plugin.store.update((d) => ({ ...d, tools: moveTool(d.tools, kind, to) }))
        menu.addItem((i) => i.setTitle('Nach links').setIcon('arrow-left').onClick(() => mv('left')))
        menu.addItem((i) => i.setTitle('Nach rechts').setIcon('arrow-right').onClick(() => mv('right')))
        menu.addItem((i) => i.setTitle('An den Anfang').setIcon('arrow-left-to-line').onClick(() => mv('first')))
        menu.addItem((i) => i.setTitle('Ans Ende').setIcon('arrow-right-to-line').onClick(() => mv('last')))
        menu.addSeparator()
        menu.addItem((i) => i.setTitle('Ausblenden').setIcon('eye-off').onClick(() => this.hide(kind)))
        menu.showAtMouseEvent(ev)
      })
      this.buttons.set(kind, b)
    }
    const hidden = hiddenTools(tools)
    if (hidden.length) {
      const more = this.el.createEl('button', { cls: 'notilla-tab-btn notilla-tab-more', attr: { 'aria-label': 'Weitere Werkzeuge' } })
      setIcon(more.createSpan({ cls: 'notilla-tab-icon' }), 'plus')
      if (tools.includes('connections')) more.createSpan({ cls: 'notilla-tab-name', text: 'Mehr' })
      more.addEventListener('click', (ev) => {
        const menu = new Menu()
        for (const kind of hidden) {
          const t = toolOf(kind)
          if (!t) continue
          menu.addItem((i) => i.setTitle(t.title).setIcon(t.icon).onClick(async () => {
            await this.plugin.store.update((d) => ({ ...d, tools: d.tools.includes(kind) ? d.tools : [...d.tools, kind] }))
            if (this.host.openKind() !== kind) this.host.toggle(kind)
          }))
        }
        menu.showAtMouseEvent(ev)
      })
    }
    this.updateBadges()
    this.measure()
  }

  hide(kind: string): void {
    if (this.host.openKind() === kind) this.host.toggle(kind)
    void this.plugin.store.update((d) => ({ ...d, tools: d.tools.filter((t) => t !== kind) }))
  }

  updateBadges(): void {
    for (const [kind, b] of this.buttons) {
      const tool = toolOf(kind)
      const ctx = this.host.context(kind)
      const badge = b.querySelector<HTMLElement>('.notilla-tab-badge')
      if (!tool || !ctx || !badge) continue
      const n = tool.count ? tool.count(ctx) : null
      const dot = tool.hasDot ? tool.hasDot(ctx) : false
      badge.toggleClass('is-dot', dot)
      badge.setText(!dot && n !== null && n > 0 ? String(n) : '')
      badge.toggleClass('is-hidden', !dot && !(n !== null && n > 0))
    }
  }

  private measure(): void {
    this.el.removeClass('mode-activeOnly', 'mode-icons', 'mode-scroll')
    this.fullWidths.clear()
    for (const [kind, b] of this.buttons) this.fullWidths.set(kind, b.offsetWidth)
    const more = this.el.querySelector<HTMLElement>('.notilla-tab-more')
    this.moreWidth = more ? more.offsetWidth : 0
    this.fit()
  }

  private fit(): void {
    if (this.fullWidths.size === 0) return
    const gap = 4
    const n = this.fullWidths.size
    const full = [...this.fullWidths.values()].reduce((a, b) => a + b + gap, 0) + this.moreWidth + 24
    const icons = n * (ICON_ONLY + gap) + (this.moreWidth ? ICON_ONLY : 0) + 24
    const open = this.host.openKind()
    const activeExtra = open ? Math.max((this.fullWidths.get(open) ?? ICON_ONLY) - ICON_ONLY, 0) : 0
    const mode = rowMode(this.el.clientWidth, { full, activeOnly: icons + activeExtra, icons })
    this.el.removeClass('mode-activeOnly', 'mode-icons', 'mode-scroll')
    if (mode !== 'full') this.el.addClass(`mode-${mode}`)
  }
}
