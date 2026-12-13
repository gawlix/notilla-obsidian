// Stichwortliste (Kopf mit Zahl, Suche, Liste A–Z): im eigenen Widget und in der Notilla-Seitenleiste.
import { RenderGate } from '../core/render-gate.ts'
import { longPressMenu } from './menu-util.ts'
import { Keymap, Menu, setIcon } from 'obsidian'
import { colorFor } from '../core/data.ts'
import { groupEntries, PALETTE } from '../core/keywords.ts'
import { newFromQuery } from '../core/overview.ts'
import type NotillaPlugin from '../main.ts'
import { createKeyword } from '../services/keyword-ops.ts'
import { keywordMenu } from './keyword-menu.ts'
import { NewKeywordModal } from './new-keyword-modal.ts'
import { openKeywordPage, openOverview } from './open.ts'
import { openLiterature } from '../literature/open.ts'

export class KeywordList {
  private readonly plugin: NotillaPlugin
  private readonly rootEl: HTMLElement
  private query = ''
  private countEl!: HTMLElement
  private listEl!: HTMLElement
  private input!: HTMLInputElement
  private litEl: HTMLElement | null = null
  private litCountEl: HTMLElement | null = null
  private off: Array<() => void> = []
  private readonly gate = new RenderGate()

  constructor(plugin: NotillaPlugin, parent: HTMLElement, opts: { showLiterature: boolean; collapsible?: boolean; onRemove?: () => void }) {
    this.plugin = plugin
    const root = parent.createDiv({ cls: 'notilla-widget' })
    this.rootEl = root
    const headRow = opts.collapsible === true ? root.createDiv({ cls: 'notilla-widget-headrow' }) : root
    if (opts.collapsible === true) this.addCollapse(headRow)
    const head = headRow.createEl('button', { cls: 'notilla-widget-head', attr: { 'aria-label': 'Stichworte öffnen' } })
    head.createSpan({ cls: 'notilla-widget-title', text: 'STICHWORTE' })
    this.countEl = head.createSpan({ cls: 'notilla-widget-count' })
    if (opts.collapsible === true) {
      head.setAttr('aria-label', 'Stichworte ein- oder ausklappen')
      head.addEventListener('click', () => this.toggleFold())
    } else {
      head.addEventListener('click', (ev) => void openOverview(this.plugin, Keymap.isModEvent(ev) !== false))
    }
    longPressMenu(head)
    head.addEventListener('contextmenu', (ev) => {
      ev.preventDefault()
      const menu = new Menu()
      menu.addItem((i) => i.setTitle('Neues Stichwort').setIcon('plus').onClick(() => new NewKeywordModal(this.plugin).open()))
      menu.addItem((i) => i.setTitle('Stichworte öffnen').setIcon('tags').onClick(() => void openOverview(this.plugin, false)))
      const remove = opts.onRemove
      if (remove) {
        menu.addSeparator()
        menu.addItem((i) => i.setTitle('Aus der Seitenleiste entfernen').setIcon('eye-off').onClick(remove))
      }
      menu.showAtMouseEvent(ev)
    })

    if (opts.showLiterature) {
      this.litEl = root.createEl('button', { cls: 'notilla-widget-row notilla-widget-lit', attr: { 'aria-label': 'Literatur öffnen' } })
      setIcon(this.litEl.createSpan({ cls: 'notilla-widget-icon' }), 'library')
      this.litEl.createSpan({ cls: 'notilla-widget-name', text: 'Literatur' })
      this.litCountEl = this.litEl.createSpan({ cls: 'notilla-widget-n' })
      this.litEl.addEventListener('click', (ev) => void openLiterature(this.plugin, null, Keymap.isModEvent(ev) !== false))
      this.off.push(this.plugin.literature.onChange(() => this.renderLit()))
      this.renderLit()
    }

    const search = root.createDiv({ cls: 'notilla-widget-search' })
    setIcon(search.createSpan({ cls: 'notilla-widget-search-icon' }), 'search')
    this.input = search.createEl('input', { type: 'search', placeholder: 'Stichwort suchen', attr: { 'aria-label': 'Stichwort suchen' } })
    this.input.addEventListener('input', () => { this.query = this.input.value; this.render() })
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { this.input.value = ''; this.query = ''; this.render() }
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void this.submit() }
    })

    this.listEl = root.createDiv({ cls: 'notilla-widget-list' })
    this.off.push(this.plugin.index.onChange(() => this.render()))
    this.off.push(this.plugin.store.onChange(() => { this.render(); this.renderLit() }))
    // Nicht neu zeichnen, solange die Maus auf der Liste gedrückt ist (sonst geht der Klick verloren)
    const press = () => this.gate.press()
    const release = () => this.gate.release()
    this.listEl.addEventListener('pointerdown', press)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    this.off.push(() => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    })
    this.render()
  }

  /** Pfeil zum Ein- und Ausklappen; der Zustand bleibt in den Einstellungen gespeichert. */
  private addCollapse(row: HTMLElement): void {
    const btn = row.createEl('button', { cls: 'notilla-widget-fold' })
    const apply = () => {
      const folded = this.plugin.store.data.settings.keywordsCollapsed
      this.rootEl.toggleClass('is-collapsed', folded)
      btn.setAttr('aria-expanded', folded ? 'false' : 'true')
      btn.setAttr('aria-label', folded ? 'Stichworte ausklappen' : 'Stichworte einklappen')
      setIcon(btn, folded ? 'chevron-right' : 'chevron-down')
    }
    btn.addEventListener('click', () => this.toggleFold())
    this.off.push(this.plugin.store.onChange(apply))
    apply()
  }

  private toggleFold(): void {
    void this.plugin.store.update((d) => ({ ...d, settings: { ...d.settings, keywordsCollapsed: !d.settings.keywordsCollapsed } }))
  }

  destroy(): void {
    for (const f of this.off) f()
    this.off = []
    this.rootEl.remove()
  }

  /** Eingabetaste: vorhandenes Stichwort öffnen, sonst anlegen (wie die Stichwortseite). */
  private async submit(): Promise<void> {
    const q = this.query.trim()
    if (q === '') return
    const existing = this.plugin.index.entry(q)
    const name = existing ? existing.name : await createKeyword(this.plugin, q)
    if (name === null) return
    this.input.value = ''
    this.query = ''
    this.render()
    await openKeywordPage(this.plugin, name, false)
  }

  /** Eintrag „Literatur“ mit Zahl der Quellen (ohne Gesetze), nur wenn die Literatur an ist. */
  private renderLit(): void {
    if (!this.litEl || !this.litCountEl) return
    const on = this.plugin.store.data.settings.literature
    this.litEl.toggle(on)
    if (on) this.litCountEl.setText(String(this.plugin.literature.works().length))
  }

  private render(): void {
    this.gate.run(() => this.draw())
  }

  private draw(): void {
    if (!this.listEl) return
    const entries = this.plugin.index.entries()
    const groups = groupEntries(entries, this.query)
    const fresh = newFromQuery(this.query, entries)
    const data = this.plugin.store.data
    const key = JSON.stringify([fresh, groups.map((g) => [g.letter, g.entries.map((e) => [e.name, e.paths.length, colorFor(data, e.name)])])])
    if (!this.gate.changed(key)) return
    const scroll = this.listEl.scrollTop
    this.countEl.setText(String(entries.length))
    this.listEl.empty()
    if (fresh !== null) {
      const b = this.listEl.createEl('button', { cls: 'notilla-widget-row notilla-widget-create' })
      setIcon(b.createSpan({ cls: 'notilla-widget-icon' }), 'plus')
      b.createSpan({ cls: 'notilla-widget-name', text: `„${fresh}“ anlegen` })
      b.addEventListener('click', () => void this.submit())
    }
    if (entries.length === 0 && fresh === null) this.listEl.createDiv({ cls: 'notilla-widget-empty', text: 'Noch keine Stichworte.' })
    else if (groups.length === 0 && fresh === null) this.listEl.createDiv({ cls: 'notilla-widget-empty', text: 'Kein Stichwort gefunden.' })
    for (const g of groups) {
      this.listEl.createDiv({ cls: 'notilla-widget-letter', text: g.letter })
      for (const e of g.entries) {
        const row = this.listEl.createEl('button', { cls: 'notilla-widget-row' })
        const color = colorFor(this.plugin.store.data, e.name)
        const icon = row.createSpan({ cls: 'notilla-widget-icon' })
        if (color) icon.createSpan({ cls: 'notilla-dot', attr: { style: `background:${PALETTE[color]}` } })
        else setIcon(icon, 'tag')
        row.createSpan({ cls: 'notilla-widget-name', text: e.name })
        row.createSpan({ cls: 'notilla-widget-n', text: String(e.paths.length) })
        row.addEventListener('click', (ev) => void openKeywordPage(this.plugin, e.name, Keymap.isModEvent(ev) !== false))
        longPressMenu(row)
        row.addEventListener('contextmenu', (ev) => {
          ev.preventDefault()
          const menu = new Menu()
          keywordMenu(menu, this.plugin, e.name)
          menu.showAtMouseEvent(ev)
        })
      }
    }
    this.listEl.scrollTop = scroll
  }
}
