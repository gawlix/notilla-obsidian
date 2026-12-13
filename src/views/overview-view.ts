// Stichwortseite: Band, Suche, Gruppen A–Z mit Kacheln, Buchstabenleiste rechts (Notilla: KeywordOverview).
import { ItemView, Keymap, Menu, setIcon, type WorkspaceLeaf } from 'obsidian'
import { longPressMenu } from './menu-util.ts'
import { colorFor } from '../core/data.ts'
import { groupEntries, PALETTE, rail, type KeywordGroup } from '../core/keywords.ts'
import { countLabel, headCount, lastLabel } from '../core/labels.ts'
import { newFromQuery, tileInfo } from '../core/overview.ts'
import type NotillaPlugin from '../main.ts'
import { createKeyword } from '../services/keyword-ops.ts'
import { keywordMenu } from './keyword-menu.ts'
import { openKeywordPage, VIEW_OVERVIEW } from './open.ts'

export class OverviewView extends ItemView {
  private readonly plugin: NotillaPlugin
  private query = ''
  private countEl!: HTMLElement
  private bodyEl!: HTMLElement
  private railEl!: HTMLElement
  private searchInput!: HTMLInputElement
  private clearBtn!: HTMLButtonElement
  private createBtn!: HTMLButtonElement
  private createLabel!: HTMLElement
  private searchBox!: HTMLElement
  private groupEls = new Map<string, HTMLElement>()
  private resize: ResizeObserver | null = null

  constructor(leaf: WorkspaceLeaf, plugin: NotillaPlugin) {
    super(leaf)
    this.plugin = plugin
    // Ansicht, in der man navigiert: Obsidian führt dann den Verlauf für die Pfeile ← →
    this.navigation = true
  }

  getViewType(): string { return VIEW_OVERVIEW }
  getDisplayText(): string { return 'Stichworte' }
  override getIcon(): string { return 'tags' }

  override async onOpen(): Promise<void> {
    const root = this.contentEl
    root.empty()
    root.addClass('notilla-overview')

    const band = root.createDiv({ cls: 'notilla-band' })
    const inner = band.createDiv({ cls: 'notilla-band-inner' })
    const head = inner.createDiv({ cls: 'notilla-band-head' })
    head.createEl('h1', { text: 'Stichworte', cls: 'notilla-band-title' })
    this.countEl = head.createDiv({ cls: 'notilla-band-count' })

    const bar = root.createDiv({ cls: 'notilla-searchbar' })
    const search = bar.createDiv({ cls: 'notilla-search' })
    this.searchBox = search
    setIcon(search.createSpan({ cls: 'notilla-search-icon' }), 'search')
    this.searchInput = search.createEl('input', { type: 'search', placeholder: 'Stichwort suchen', attr: { 'aria-label': 'Stichwort suchen' } })
    this.clearBtn = search.createEl('button', { cls: 'notilla-search-clear clickable-icon', attr: { 'aria-label': 'Suche leeren' } })
    setIcon(this.clearBtn, 'x')
    this.createBtn = search.createEl('button', { cls: 'notilla-search-create is-hidden' })
    setIcon(this.createBtn.createSpan({ cls: 'notilla-search-create-icon' }), 'plus')
    this.createLabel = this.createBtn.createSpan({ cls: 'notilla-search-create-label' })
    this.createBtn.createSpan({ cls: 'notilla-search-create-key', text: '↩' })
    this.createBtn.addEventListener('click', () => void this.create(this.query))
    this.searchInput.addEventListener('input', () => { this.query = this.searchInput.value; this.renderGroups() })
    this.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.setQuery('')
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void this.submit() }
    })
    this.clearBtn.addEventListener('click', () => { this.setQuery(''); this.searchInput.focus() })

    const row = root.createDiv({ cls: 'notilla-overview-row' })
    this.bodyEl = row.createDiv({ cls: 'notilla-overview-body' })
    this.railEl = row.createDiv({ cls: 'notilla-rail', attr: { 'aria-label': 'Buchstaben' } })

    this.resize = new ResizeObserver(() => this.layout())
    this.resize.observe(root)
    this.register(this.plugin.index.onChange(() => this.renderGroups()))
    this.register(this.plugin.store.onChange(() => this.renderGroups()))
    this.layout()
    this.renderGroups()
  }

  override async onClose(): Promise<void> {
    this.resize?.disconnect()
    this.resize = null
  }

  /** Eingabetaste in der Suche: vorhandenes Stichwort öffnen, sonst neu anlegen. */
  private async submit(): Promise<void> {
    const q = this.query.trim()
    if (q === '') return
    const existing = this.plugin.index.entry(q)
    if (existing) { await openKeywordPage(this.plugin, existing.name, false); return }
    await this.create(q)
  }

  private async create(q: string): Promise<void> {
    const name = await createKeyword(this.plugin, q)
    if (name === null) return
    this.setQuery('')
    await openKeywordPage(this.plugin, name, false)
  }

  private setQuery(q: string): void {
    this.query = q
    this.searchInput.value = q
    this.renderGroups()
  }

  private layout(): void {
    const w = this.contentEl.clientWidth
    const cols = w >= 860 ? 3 : w >= 560 ? 2 : 1
    this.contentEl.style.setProperty('--notilla-cols', String(cols))
    this.contentEl.toggleClass('is-narrow', w < 640)
  }

  private renderGroups(): void {
    if (!this.bodyEl) return
    const scroll = this.contentEl.scrollTop
    const entries = this.plugin.index.entries()
    const all = groupEntries(entries, '')
    const shown = this.query.trim() === '' ? all : groupEntries(entries, this.query)
    this.countEl.setText(headCount(entries.length))
    this.clearBtn.toggleClass('is-hidden', this.query === '')

    this.bodyEl.empty()
    this.groupEls.clear()
    const fresh = newFromQuery(this.query, entries)
    this.createBtn.toggleClass('is-hidden', fresh === null)
    this.searchBox.toggleClass('has-create', fresh !== null)
    if (fresh !== null) {
      this.createLabel.setText('Neues Stichwort anlegen')
      this.createBtn.setAttr('aria-label', `„${fresh}“ als neues Stichwort anlegen`)
    }
    if (entries.length === 0 && fresh === null) {
      this.bodyEl.createDiv({ cls: 'notilla-empty', text: 'Noch keine Stichworte. In einer Notiz über „Stichwort hinzufügen“ eines vergeben, dann steht es hier.' })
    } else if (shown.length === 0 && fresh === null) {
      this.bodyEl.createDiv({ cls: 'notilla-empty', text: 'Kein Stichwort gefunden.' })
    }
    const now = new Date()
    for (const g of shown) this.renderGroup(g, now)
    this.renderRail(all, shown)
    this.contentEl.scrollTop = scroll
  }

  private renderGroup(g: KeywordGroup, now: Date): void {
    const section = this.bodyEl.createDiv({ cls: 'notilla-group' })
    this.groupEls.set(g.letter, section)
    const head = section.createDiv({ cls: 'notilla-group-head' })
    head.createSpan({ cls: 'notilla-group-letter', text: g.letter })
    head.createSpan({ cls: 'notilla-group-count', text: headCount(g.entries.length) })
    const grid = section.createDiv({ cls: 'notilla-tiles' })
    const mtime = (p: string) => this.plugin.index.mtime(p)

    for (const e of g.entries) {
      const info = tileInfo(e, mtime)
      const tile = grid.createEl('button', { cls: 'notilla-tile' })
      const top = tile.createDiv({ cls: 'notilla-tile-top' })
      const color = colorFor(this.plugin.store.data, e.name)
      if (color) top.createSpan({ cls: 'notilla-dot', attr: { style: `background:${PALETTE[color]}` } })
      top.createSpan({ cls: 'notilla-tile-name', text: e.name })
      top.createSpan({ cls: 'notilla-tile-count', text: countLabel(info.notes, info.works) })
      const list = tile.createDiv({ cls: 'notilla-tile-notes' })
      for (const r of info.recent) list.createDiv({ cls: 'notilla-tile-note', text: r.title })
      tile.createDiv({ cls: 'notilla-tile-last', text: lastLabel(info.last, now) })

      tile.addEventListener('click', (ev) => void openKeywordPage(this.plugin, e.name, Keymap.isModEvent(ev) !== false))
      longPressMenu(tile)
      tile.addEventListener('contextmenu', (ev) => {
        ev.preventDefault()
        const menu = new Menu()
        keywordMenu(menu, this.plugin, e.name)
        menu.showAtMouseEvent(ev)
      })
    }
  }

  private renderRail(all: KeywordGroup[], shown: KeywordGroup[]): void {
    this.railEl.empty()
    for (const r of rail(all, shown)) {
      const b = this.railEl.createEl('button', { cls: 'notilla-rail-letter', text: r.letter })
      if (!r.enabled) { b.disabled = true; continue }
      b.addEventListener('click', () => this.groupEls.get(r.letter)?.scrollIntoView({ block: 'start' }))
    }
  }
}
