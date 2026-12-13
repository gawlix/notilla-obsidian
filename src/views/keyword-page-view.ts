// Seite je Stichwort (Notilla: KeywordPageView): Band, Eingrenzen mit, Reiter, Hier beginnen, alle Notizen, Weiterdenken in.
import { ItemView, Keymap, Menu, normalizePath, setIcon, TFile, type ViewStateResult, type WorkspaceLeaf } from 'obsidian'
import { longPressMenu } from './menu-util.ts'
import { formatValue } from '../vendor/props.ts'
import { colorFor, pinsFor } from '../core/data.ts'
import {
  countLine, filterNotes, headLine, narrowChips, SORT_LABELS, sortNotes, type NarrowChip, type PageNote, type PageSort,
} from '../core/keyword-page.ts'
import { compareNames, isWork, normalizeKey, PALETTE, KEYWORD_KEY } from '../core/keywords.ts'
import { dateShort, fullDate } from '../core/labels.ts'
import { titleOf } from '../core/overview.ts'
import type NotillaPlugin from '../main.ts'
import { keywordMenu } from './keyword-menu.ts'
import { openKeywordPage, openOverview, VIEW_OVERVIEW, VIEW_PAGE } from './open.ts'

export interface PageMemory { query: string; sort: PageSort; tab: 'notes' | 'works'; active: string[]; scroll: number }
const freshMemory = (): PageMemory => ({ query: '', sort: 'recent', tab: 'notes', active: [], scroll: 0 })

const ROW_PREVIEW = 145
const CARD_PREVIEW = 95

function cut(text: string, max: number): string {
  return text.length > max ? text.slice(0, max).trimEnd() + '…' : text
}

export class KeywordPageView extends ItemView {
  private readonly plugin: NotillaPlugin
  private name = ''
  private observer: IntersectionObserver | null = null
  private resize: ResizeObserver | null = null
  private searchTimer = 0

  constructor(leaf: WorkspaceLeaf, plugin: NotillaPlugin) {
    super(leaf)
    this.plugin = plugin
    // Ansicht, in der man navigiert: Obsidian führt dann den Verlauf für die Pfeile ← →
    this.navigation = true
  }

  getViewType(): string { return VIEW_PAGE }
  getDisplayText(): string { return this.name || 'Stichwort' }
  override getIcon(): string { return 'tag' }

  override getState(): Record<string, unknown> {
    return { ...super.getState(), name: this.name }
  }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const name = typeof state === 'object' && state !== null && typeof (state as { name?: unknown }).name === 'string'
      ? (state as { name: string }).name : ''
    if (name !== this.name) {
      if (this.name !== '') result.history = true
      this.remember()
      this.name = name
      this.render(true)
    }
    await super.setState(state, result)
  }

  override async onOpen(): Promise<void> {
    this.contentEl.addClass('notilla-page')
    this.resize = new ResizeObserver(() => this.contentEl.toggleClass('is-narrow', this.contentEl.clientWidth < 640))
    this.resize.observe(this.contentEl)
    this.register(this.plugin.index.onChange(() => this.renderSoon()))
    this.register(this.plugin.store.onChange(() => this.renderSoon()))
    // Tippt man gerade im Suchfeld, wartet das Neuzeichnen bis zum Verlassen (sonst ginge der Fokus verloren)
    this.registerDomEvent(this.contentEl, 'focusout', () => {
      if (!this.renderPending) return
      window.setTimeout(() => { if (this.renderPending && !this.typing()) { this.renderPending = false; this.render(false) } }, 0)
    })
    this.registerDomEvent(this.contentEl, 'scroll', () => { this.memory().scroll = this.contentEl.scrollTop })
    this.render(true)
  }

  private renderPending = false

  private typing(): boolean {
    const a = document.activeElement
    return a instanceof HTMLInputElement && this.contentEl.contains(a)
  }

  private renderSoon(): void {
    if (this.typing()) { this.renderPending = true; return }
    this.renderPending = false
    this.render(false)
  }

  override async onClose(): Promise<void> {
    this.remember()
    this.observer?.disconnect()
    this.resize?.disconnect()
    window.clearTimeout(this.searchTimer)
  }

  private memory(): PageMemory {
    const id = normalizeKey(this.name)
    let m = this.plugin.pageMemory.get(id)
    if (!m) { m = freshMemory(); this.plugin.pageMemory.set(id, m) }
    return m
  }

  private remember(): void {
    if (this.name !== '') this.memory().scroll = this.contentEl.scrollTop
  }

  // ---------- Daten ----------

  private notes(): { notes: PageNote[]; works: string[]; shownName: string } {
    const entry = this.plugin.index.entry(this.name)
    const paths = entry?.paths ?? []
    const notes: PageNote[] = []
    const works: string[] = []
    for (const path of paths) {
      if (isWork(path)) { works.push(path); continue }
      const mtime = this.plugin.index.mtime(path)
      notes.push({
        path, title: titleOf(path), mtime,
        keywords: this.plugin.index.keywordsOf(path),
        preview: this.plugin.previews.peek(path, mtime) ?? '',
      })
    }
    works.sort((a, b) => compareNames(titleOf(a), titleOf(b)) || (a < b ? -1 : 1))
    return { notes, works, shownName: entry?.name ?? this.name }
  }

  /** Anzeigename eines Stichworts (häufigste Schreibweise im Vault). */
  private display(id: string, fallback: string): string {
    return this.plugin.index.entry(id)?.name ?? fallback
  }

  // ---------- Zeichnen ----------

  private render(restoreScroll: boolean): void {
    if (!this.contentEl.isConnected && !restoreScroll) return
    const root = this.contentEl
    const scroll = restoreScroll ? this.memory().scroll : root.scrollTop
    this.observer?.disconnect()
    root.empty()
    if (this.name === '') return
    const mem = this.memory()
    const { notes, works, shownName } = this.notes()
    const chips = narrowChips(shownName, notes).map((c) => ({ ...c, name: this.display(c.id, c.name) }))
    const chipIds = new Set(chips.map((c) => c.id))
    mem.active = mem.active.filter((id) => chipIds.has(id))
    if (works.length === 0) mem.tab = 'notes'

    this.renderBand(root, shownName, notes.length)
    const body = root.createDiv({ cls: 'notilla-page-body' })
    if (chips.length) this.renderChips(body, chips, mem)
    if (works.length) this.renderTabs(body, notes.length, works.length, mem)

    if (mem.tab === 'works') this.renderWorks(body, works)
    else this.renderNotes(body, notes, chips, mem, shownName)

    root.scrollTop = scroll
  }

  private renderBand(root: HTMLElement, name: string, count: number): void {
    const band = root.createDiv({ cls: 'notilla-band' })
    const inner = band.createDiv({ cls: 'notilla-band-inner notilla-page-band' })
    const back = inner.createEl('button', { cls: 'notilla-back' })
    setIcon(back.createSpan({ cls: 'notilla-back-icon' }), 'arrow-left')
    back.createSpan({ text: 'Alle Stichworte' })
    back.addEventListener('click', (ev) => {
      if (Keymap.isModEvent(ev) !== false) void openOverview(this.plugin, true)
      else void this.leaf.setViewState({ type: VIEW_OVERVIEW, active: true })
    })

    const row = inner.createDiv({ cls: 'notilla-page-titlerow' })
    const left = row.createDiv({ cls: 'notilla-page-titles' })
    const h = left.createEl('h1', { cls: 'notilla-band-title notilla-page-title' })
    const color = colorFor(this.plugin.store.data, name)
    if (color) h.createSpan({ cls: 'notilla-dot notilla-dot-big', attr: { style: `background:${PALETTE[color]}` } })
    h.createSpan({ text: name })
    longPressMenu(h)
    h.addEventListener('contextmenu', (ev) => {
      ev.preventDefault()
      const menu = new Menu()
      keywordMenu(menu, this.plugin, name)
      menu.showAtMouseEvent(ev)
    })
    left.createDiv({ cls: 'notilla-band-count', text: headLine(count) })

    const add = row.createEl('button', { cls: 'notilla-add-note mod-cta' })
    setIcon(add.createSpan({ cls: 'notilla-add-icon' }), 'plus')
    add.createSpan({ text: 'Notiz' })
    add.addEventListener('click', () => void this.newNote(name))
  }

  private renderChips(body: HTMLElement, chips: NarrowChip[], mem: PageMemory): void {
    const wrap = body.createDiv({ cls: 'notilla-narrow' })
    wrap.createDiv({ cls: 'notilla-section-label', text: 'Eingrenzen mit' })
    const list = wrap.createDiv({ cls: 'notilla-chips' + (chips.length > 5 ? ' is-scroll' : '') })
    for (const c of chips) {
      const on = mem.active.includes(c.id)
      const b = list.createEl('button', { cls: 'notilla-chip' + (on ? ' is-active' : ''), attr: { 'aria-pressed': String(on) } })
      if (on) b.createSpan({ cls: 'notilla-chip-check', text: '✓' })
      b.createSpan({ text: c.name })
      b.createSpan({ cls: 'notilla-chip-count', text: String(c.count) })
      b.addEventListener('click', () => {
        mem.active = on ? mem.active.filter((id) => id !== c.id) : [...mem.active, c.id]
        this.render(false)
      })
      longPressMenu(b)
      b.addEventListener('contextmenu', (ev) => {
        ev.preventDefault()
        const menu = new Menu()
        menu.addItem((i) => i.setTitle('Stichwort öffnen').setIcon('tag').onClick(() => void openKeywordPage(this.plugin, c.name, false)))
        menu.showAtMouseEvent(ev)
      })
    }
  }

  private renderTabs(body: HTMLElement, notes: number, works: number, mem: PageMemory): void {
    const tabs = body.createDiv({ cls: 'notilla-tabs', attr: { role: 'tablist' } })
    const tab = (id: 'notes' | 'works', label: string, n: number) => {
      const b = tabs.createEl('button', { cls: 'notilla-tab' + (mem.tab === id ? ' is-active' : ''), attr: { role: 'tab', 'aria-selected': String(mem.tab === id) } })
      b.createSpan({ text: label })
      b.createSpan({ cls: 'notilla-tab-count', text: String(n) })
      b.addEventListener('click', () => { mem.tab = id; this.render(false) })
    }
    tab('notes', 'Notizen', notes)
    tab('works', 'Literatur', works)
  }

  private renderWorks(body: HTMLElement, works: string[]): void {
    body.createDiv({ cls: 'notilla-toolbar-count', text: works.length === 1 ? '1 Werk mit diesem Stichwort' : `${works.length} Werke mit diesem Stichwort` })
    const list = body.createDiv({ cls: 'notilla-rows' })
    for (const path of works) {
      const row = list.createEl('button', { cls: 'notilla-row notilla-row-work' })
      setIcon(row.createSpan({ cls: 'notilla-row-icon' }), 'book-open')
      row.createDiv({ cls: 'notilla-row-title', text: titleOf(path) })
      row.addEventListener('click', (ev) => void this.openPath(path, ev))
    }
  }

  private renderNotes(body: HTMLElement, notes: PageNote[], chips: NarrowChip[], mem: PageMemory, name: string): void {
    const activeNames = mem.active.map((id) => chips.find((c) => c.id === id)?.name ?? id)
    const rows = sortNotes(filterNotes(notes, mem.active, mem.query), mem.sort)

    // Werkzeugzeile
    const bar = body.createDiv({ cls: 'notilla-toolbar' })
    bar.createDiv({ cls: 'notilla-toolbar-count', text: countLine(rows.length, notes.length, activeNames, name) })
    const tools = bar.createDiv({ cls: 'notilla-toolbar-tools' })
    const search = tools.createDiv({ cls: 'notilla-page-search' })
    setIcon(search.createSpan({ cls: 'notilla-page-search-icon' }), 'search')
    const input = search.createEl('input', { type: 'search', placeholder: 'Suchen', value: mem.query, attr: { 'aria-label': 'Notizen durchsuchen' } })
    input.addEventListener('input', () => {
      mem.query = input.value
      window.clearTimeout(this.searchTimer)
      this.searchTimer = window.setTimeout(() => void this.searchChanged(notes), 120)
    })
    const sort = tools.createEl('select', { cls: 'dropdown notilla-sort', attr: { 'aria-label': 'Sortierung' } })
    for (const [id, label] of Object.entries(SORT_LABELS)) sort.createEl('option', { value: id, text: label })
    sort.value = mem.sort
    sort.addEventListener('change', () => { mem.sort = sort.value as PageSort; this.render(false) })

    // Hier beginnen
    const narrowed = filterNotes(notes, mem.active, '')
    const byPath = new Map(narrowed.map((n) => [n.path.normalize('NFC'), n]))
    const pins = pinsFor(this.plugin.store.data, name).map((p) => byPath.get(p)).filter((n): n is PageNote => n !== undefined)
    if (pins.length) {
      const grid = body.createDiv({ cls: 'notilla-pins' })
      pins.forEach((n, i) => {
        const card = grid.createEl('button', { cls: 'notilla-pin' + (i === 0 ? ' is-first' : '') })
        card.createDiv({ cls: 'notilla-pin-label', text: i === 0 ? 'HIER BEGINNEN' : 'WEITERDENKEN' })
        card.createDiv({ cls: 'notilla-pin-title', text: n.title })
        const prev = card.createDiv({ cls: 'notilla-pin-preview', text: cut(n.preview, CARD_PREVIEW) })
        this.lazyPreview(prev, n, CARD_PREVIEW)
        card.addEventListener('click', (ev) => void this.openPath(n.path, ev))
      })
    }

    // Alle zugeordneten Notizen
    body.createDiv({ cls: 'notilla-section-label notilla-all-label', text: 'Alle zugeordneten Notizen' })
    const list = body.createDiv({ cls: 'notilla-rows' })
    if (rows.length === 0) list.createDiv({ cls: 'notilla-empty', text: 'Keine passenden Notizen. Hier ist Platz für einen neuen Gedanken.' })
    const own = normalizeKey(name)
    for (const n of rows) {
      const row = list.createDiv({ cls: 'notilla-row', attr: { tabindex: '0', role: 'link' } })
      setIcon(row.createSpan({ cls: 'notilla-row-icon' }), 'file-text')
      const main = row.createDiv({ cls: 'notilla-row-main' })
      main.createDiv({ cls: 'notilla-row-title', text: n.title })
      const prev = main.createDiv({ cls: 'notilla-row-preview', text: cut(n.preview, ROW_PREVIEW) })
      this.lazyPreview(prev, n, ROW_PREVIEW)
      const others = n.keywords.filter((k) => normalizeKey(k) !== own)
      if (others.length) {
        const pills = main.createDiv({ cls: 'notilla-pills' })
        for (const k of others) {
          const p = pills.createEl('button', { cls: 'notilla-pill', text: this.display(k, k) })
          p.addEventListener('click', (ev) => { ev.stopPropagation(); void openKeywordPage(this.plugin, this.display(k, k), Keymap.isModEvent(ev) !== false) })
        }
      }
      const side = row.createDiv({ cls: 'notilla-row-side' })
      side.createSpan({ cls: 'notilla-row-date', text: dateShort(n.mtime), attr: { title: fullDate(n.mtime) } })
      setIcon(side.createSpan({ cls: 'notilla-row-go' }), 'arrow-up-right')
      row.addEventListener('click', (ev) => void this.openPath(n.path, ev))
      row.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') void this.openPath(n.path, ev) })
    }
    const foot = body.createDiv({ cls: 'notilla-foot' })
    foot.createSpan({ text: `${rows.length} von ${notes.length} ${notes.length === 1 ? 'Notiz' : 'Notizen'}` })
    foot.createSpan({ text: 'Eine Notiz kann mehreren Stichworten angehören.' })

    // Weiterdenken in
    const related = body.createDiv({ cls: 'notilla-related' })
    related.createDiv({ cls: 'notilla-section-label', text: 'WEITERDENKEN IN' })
    const az = [...chips].sort((a, b) => compareNames(a.name, b.name))
    if (az.length === 0) related.createDiv({ cls: 'notilla-muted', text: 'Noch keine weiteren Stichworte verbunden.' })
    const pills = related.createDiv({ cls: 'notilla-pills' })
    for (const c of az) {
      const p = pills.createEl('button', { cls: 'notilla-pill notilla-pill-go' })
      p.createSpan({ text: c.name })
      setIcon(p.createSpan({ cls: 'notilla-pill-arrow' }), 'arrow-up-right')
      p.addEventListener('click', (ev) => void openKeywordPage(this.plugin, c.name, Keymap.isModEvent(ev) !== false))
    }
  }

  /** Vorschau erst laden, wenn die Zeile sichtbar wird. */
  private lazyPreview(el: HTMLElement, n: PageNote, max: number): void {
    if (n.preview !== '' || this.plugin.previews.peek(n.path, n.mtime) !== undefined) return
    if (!this.observer) {
      this.observer = new IntersectionObserver((items) => {
        for (const it of items) {
          if (!it.isIntersecting) continue
          const target = it.target as HTMLElement
          this.observer?.unobserve(target)
          const path = target.dataset['path'] ?? ''
          const limit = Number(target.dataset['max'] ?? ROW_PREVIEW)
          void this.plugin.previews.load(path).then((text) => target.setText(cut(text, limit)))
        }
      }, { root: this.contentEl, rootMargin: '200px' })
    }
    el.dataset['path'] = n.path
    el.dataset['max'] = String(max)
    this.observer.observe(el)
  }

  /** Suche trifft auch die Vorschau: dafür einmal alle Vorschauen dieses Stichworts laden. */
  private async searchChanged(notes: PageNote[]): Promise<void> {
    const missing = notes.filter((n) => n.preview === '').map((n) => n.path)
    if (this.memory().query.trim() !== '' && missing.length) await this.plugin.previews.loadAll(missing)
    const focused = document.activeElement instanceof HTMLInputElement && this.contentEl.contains(document.activeElement)
    const caret = focused ? (document.activeElement as HTMLInputElement).selectionStart : null
    this.render(false)
    if (focused) {
      const input = this.contentEl.querySelector<HTMLInputElement>('.notilla-page-search input')
      input?.focus()
      if (input && caret !== null) input.setSelectionRange(caret, caret)
    }
  }

  private async openPath(path: string, ev: MouseEvent | KeyboardEvent): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path)
    if (!(file instanceof TFile)) return
    await this.app.workspace.getLeaf(Keymap.isModEvent(ev)).openFile(file)
  }

  private async newNote(name: string): Promise<void> {
    const parent = this.app.fileManager.getNewFileParent('')
    const dir = parent.isRoot() ? '' : parent.path + '/'
    let path = normalizePath(`${dir}Unbenannt.md`)
    for (let i = 1; this.app.vault.getAbstractFileByPath(path); i++) path = normalizePath(`${dir}Unbenannt ${i}.md`)
    const file = await this.app.vault.create(path, `---\n${KEYWORD_KEY}:\n  - ` + formatValue(name) + '\n---\n')
    await this.app.workspace.getLeaf(false).openFile(file)
  }
}
