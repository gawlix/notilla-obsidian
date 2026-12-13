// Literatur-Übersicht und Seite je Art (Notilla: LiteratureView.swift, LiteratureKindPage.swift).
import { ItemView, Keymap, Menu, setIcon, type ViewStateResult, type WorkspaceLeaf } from 'obsidian'
import { longPressMenu } from '../views/menu-util.ts'
import type { LitMemory, LitView } from '../core/data.ts'
import { isLawKind, kindInfo, STATUSES, statusLabel, statusName, type Status } from '../core/literature/kinds.ts'
import {
  filterWorks, finishedText, kindLine, kindShelves, kindTabs, LIT_SORT_LABELS, listGroups, overviewLine, progressFraction,
  progressText, runsText, SORT_MENU, sortWorks, statusChips, tableColumns, type LitSort, type TableColumn,
} from '../core/literature/page.ts'
import type { Work } from '../core/literature/work.ts'
import { dateShort } from '../core/labels.ts'
import type NotillaPlugin from '../main.ts'
import { openKeywordPage } from '../views/open.ts'
import { AddWorkModal } from './add-work-modal.ts'
import { workMenu } from './actions.ts'
import { openLiterature, openWork, VIEW_LITERATURE } from './open.ts'
import { renderCover, renderGrid, renderShelfRow } from './shelf.ts'

const FRESH: LitMemory = { view: 'shelf', sort: 'recent' }

export class LiteratureView extends ItemView {
  private readonly plugin: NotillaPlugin
  private kind: string | null = null
  private query = new Map<string, string>()
  private status = new Map<string, Status | null>()
  private bodyEl: HTMLElement | null = null
  private headCountEl: HTMLElement | null = null
  private renderPending = false
  private width = 0
  private resize: ResizeObserver | null = null

  constructor(leaf: WorkspaceLeaf, plugin: NotillaPlugin) {
    super(leaf)
    this.plugin = plugin
    this.navigation = true
  }

  getViewType(): string { return VIEW_LITERATURE }
  getDisplayText(): string {
    return this.kind === null ? 'Literatur' : kindInfo(this.kind, this.plugin.literature.custom())?.plural ?? 'Literatur'
  }
  override getIcon(): string { return 'library' }

  override getState(): Record<string, unknown> {
    return { ...super.getState(), kind: this.kind }
  }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const raw = typeof state === 'object' && state !== null ? (state as { kind?: unknown }).kind : null
    const kind = typeof raw === 'string' && raw !== '' ? raw : null
    if (kind !== this.kind) {
      this.kind = kind
      result.history = true
      this.renderAll()
    }
    await super.setState(state, result)
  }

  override async onOpen(): Promise<void> {
    this.contentEl.addClass('notilla-lit')
    this.resize = new ResizeObserver(() => {
      const w = this.contentEl.clientWidth
      this.contentEl.toggleClass('is-narrow', w < 640)
      if (Math.abs(w - this.width) > 40 && this.kind !== null && this.memory().view === 'list') { this.width = w; this.renderBody() }
      this.width = w
    })
    this.resize.observe(this.contentEl)
    this.register(this.plugin.literature.onChange(() => this.renderSoon()))
    this.registerDomEvent(this.contentEl, 'focusout', () => {
      window.setTimeout(() => { if (this.renderPending && !this.typing()) { this.renderPending = false; this.renderAll() } }, 0)
    })
    void this.plugin.literature.loadKinds()
    void import('./bases.ts').then((m) => m.ensureBaseFile(this.plugin, false))
    this.renderAll()
  }

  override async onClose(): Promise<void> {
    this.resize?.disconnect()
  }

  private typing(): boolean {
    const a = document.activeElement
    return a instanceof HTMLInputElement && this.contentEl.contains(a)
  }

  private renderSoon(): void {
    if (this.typing()) { this.renderPending = true; this.renderBody(); return }
    this.renderAll()
  }

  private key(): string { return this.kind ?? '' }

  private memory(): LitMemory {
    const saved = this.plugin.store.data.litMemory[this.key()]
    if (saved) return saved
    return { ...FRESH, view: this.plugin.store.data.settings.literatureView }
  }

  private remember(patch: Partial<LitMemory>): void {
    const key = this.key()
    const next = { ...this.memory(), ...patch }
    void this.plugin.store.update((d) => ({ ...d, litMemory: { ...d.litMemory, [key]: next } }))
  }

  private custom() { return this.plugin.literature.custom() }

  /** Werke ohne Gesetze (die erkennt schon das Verzeichnis), für die Seite einer Art nur diese Art. */
  private allWorks(): Work[] { return this.plugin.literature.works() }

  private shown(): Work[] {
    return filterWorks(this.allWorks(), {
      kind: this.kind,
      status: this.status.get(this.key()) ?? null,
      query: this.query.get(this.key()) ?? '',
    })
  }

  private zettel = (w: Work): number => this.plugin.literature.zettelCount(w.path)

  // ---------- Zeichnen ----------

  private renderAll(): void {
    const root = this.contentEl
    root.empty()
    this.bodyEl = null
    if (this.kind !== null && kindInfo(this.kind, this.custom()) === null) {
      root.createDiv({ cls: 'notilla-lit-empty', text: 'Diese Art gibt es nicht mehr.' })
      return
    }
    this.renderHead(root)
    this.bodyEl = root.createDiv({ cls: 'notilla-lit-body' })
    this.renderBody()
  }

  private renderHead(root: HTMLElement): void {
    const custom = this.custom()
    const head = root.createDiv({ cls: 'notilla-lit-head' })
    if (this.kind !== null) {
      const back = head.createEl('button', { cls: 'notilla-lit-back', text: '‹ Literatur' })
      back.addEventListener('click', (ev) => void openLiterature(this.plugin, null, Keymap.isModEvent(ev) !== false))
    }
    const top = head.createDiv({ cls: 'notilla-lit-top' })
    const titles = top.createDiv({ cls: 'notilla-lit-titles' })
    titles.createEl('h1', { cls: 'notilla-lit-title', text: this.getDisplayText() })
    this.headCountEl = titles.createDiv({ cls: 'notilla-lit-count' })
    const actions = top.createDiv({ cls: 'notilla-lit-actions' })
    const search = actions.createDiv({ cls: 'notilla-lit-search' })
    setIcon(search.createSpan({ cls: 'notilla-lit-search-icon' }), 'search')
    const input = search.createEl('input', {
      type: 'search', placeholder: 'Titel, Autor, Stichwort …', attr: { 'aria-label': 'Quellen durchsuchen' },
    })
    input.value = this.query.get(this.key()) ?? ''
    input.addEventListener('input', () => { this.query.set(this.key(), input.value); this.renderBody() })
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { input.value = ''; this.query.set(this.key(), ''); this.renderBody() }
    })
    const info = this.kind === null ? null : kindInfo(this.kind, custom)
    const add = actions.createEl('button', { cls: 'mod-cta notilla-lit-add' })
    setIcon(add.createSpan(), 'plus')
    add.appendText(info ? ` ${info.singular}` : ' Quelle hinzufügen')
    add.addEventListener('click', () => new AddWorkModal(this.plugin, this.kind).open())

    const bar = head.createDiv({ cls: 'notilla-lit-bar' })
    if (this.kind === null) this.renderTabs(bar)
    else this.renderStatusChips(bar)
    const right = bar.createDiv({ cls: 'notilla-lit-bar-right' })
    if (this.kind === null) this.renderStatusMenu(right)
    this.renderSortMenu(right)
    this.renderSwitch(right)
  }

  private renderTabs(bar: HTMLElement): void {
    const custom = this.custom()
    const hidden = new Set(custom.filter((c) => isLawKind(c.id, custom)).map((c) => c.id))
    const tabs = bar.createDiv({ cls: 'notilla-lit-tabs' })
    for (const t of kindTabs(this.allWorks(), custom, hidden)) {
      const b = tabs.createEl('button', { cls: 'notilla-chip' })
      b.toggleClass('is-active', t.id === null)
      b.toggleClass('is-empty', t.count === 0)
      b.appendText(t.label + ' ')
      b.createSpan({ cls: 'notilla-chip-count', text: String(t.count) })
      if (t.id !== null) {
        const id = t.id
        b.addEventListener('click', (ev) => void openLiterature(this.plugin, id, Keymap.isModEvent(ev) !== false))
      }
    }
  }

  private renderStatusChips(bar: HTMLElement): void {
    if (this.kind === null) return
    const chips = bar.createDiv({ cls: 'notilla-lit-tabs' })
    const selected = this.status.get(this.key()) ?? null
    const works = filterWorks(this.allWorks(), { kind: this.kind, query: this.query.get(this.key()) ?? '' })
    for (const c of statusChips(this.kind, works, selected, this.custom())) {
      const b = chips.createEl('button', { cls: 'notilla-chip' })
      b.toggleClass('is-active', c.status === selected)
      b.appendText(c.label + ' ')
      b.createSpan({ cls: 'notilla-chip-count', text: String(c.count) })
      b.addEventListener('click', () => { this.status.set(this.key(), c.status); this.renderAll() })
    }
  }

  private dropdown(parent: HTMLElement, label: string, fill: (menu: Menu) => void): void {
    const b = parent.createEl('button', { cls: 'notilla-lit-drop', text: `${label} ▾` })
    b.addEventListener('click', (ev) => { const m = new Menu(); fill(m); m.showAtMouseEvent(ev) })
  }

  private renderStatusMenu(parent: HTMLElement): void {
    const now = this.status.get(this.key()) ?? null
    this.dropdown(parent, `Status: ${now === null ? 'Alle' : statusName(now)}`, (m) => {
      for (const s of [null, ...STATUSES] as (Status | null)[]) {
        m.addItem((i) => i.setTitle(s === null ? 'Alle' : statusName(s)).setChecked(s === now).onClick(() => {
          this.status.set(this.key(), s)
          this.renderAll()
        }))
      }
    })
  }

  private renderSortMenu(parent: HTMLElement): void {
    const now = this.memory().sort
    this.dropdown(parent, `Sortieren: ${LIT_SORT_LABELS[now]}`, (m) => {
      for (const s of SORT_MENU) {
        m.addItem((i) => i.setTitle(LIT_SORT_LABELS[s]).setChecked(s === now).onClick(() => { this.remember({ sort: s, desc: false }); this.renderAll() }))
      }
    })
  }

  private renderSwitch(parent: HTMLElement): void {
    const seg = parent.createDiv({ cls: 'notilla-lit-switch', attr: { role: 'group', 'aria-label': 'Ansicht' } })
    const view = this.memory().view
    for (const [v, label] of [['shelf', 'Regal'], ['list', 'Liste']] as [LitView, string][]) {
      const b = seg.createEl('button', { text: label })
      b.toggleClass('is-active', v === view)
      b.addEventListener('click', () => { if (v !== view) { this.remember({ view: v }); this.renderAll() } })
    }
  }

  private renderBody(): void {
    const body = this.bodyEl
    if (!body) return
    const scroll = this.contentEl.scrollTop
    body.empty()
    const all = this.allWorks()
    const custom = this.custom()
    if (this.headCountEl) {
      this.headCountEl.setText(this.kind === null
        ? overviewLine(all, this.plugin.literature.zettelTotal())
        : kindLine(this.kind, all, custom))
    }
    const works = this.shown()
    if (works.length === 0) { this.renderEmpty(body, all.length === 0); return }
    const mem = this.memory()
    if (mem.view === 'shelf') {
      if (this.kind === null) {
        for (const shelf of kindShelves(works, mem.sort, custom, this.zettel)) {
          const sec = body.createDiv({ cls: 'notilla-lit-shelf' })
          const h = sec.createDiv({ cls: 'notilla-lit-shelf-head' })
          h.createSpan({ cls: 'notilla-lit-shelf-name', text: shelf.label })
          h.createSpan({ cls: 'notilla-lit-shelf-count', text: String(shelf.works.length) })
          if (shelf.kind !== null) {
            const id = shelf.kind
            const more = h.createEl('button', { cls: 'notilla-lit-more', text: 'Mehr →' })
            more.addEventListener('click', (ev) => void openLiterature(this.plugin, id, Keymap.isModEvent(ev) !== false))
          }
          renderShelfRow(sec, this.app, shelf.works, custom, this.openItem)
        }
      } else {
        renderGrid(body, this.app, sortWorks(works, mem.sort, { custom, zettel: this.zettel, reverse: mem.desc === true }), custom, this.openItem)
      }
    } else if (this.kind === null) {
      this.renderList(body, works)
    } else {
      this.renderTable(body, works)
    }
    this.contentEl.scrollTop = scroll
    for (const el of Array.from(body.querySelectorAll<HTMLElement>('.notilla-shelf-item'))) {
      longPressMenu(el)
      el.addEventListener('contextmenu', (ev) => {
        const path = el.dataset['path']
        const w = path ? this.plugin.literature.work(path) : null
        if (!w) return
        ev.preventDefault()
        workMenu(this.plugin, w, { openPage: true }).showAtMouseEvent(ev)
      })
    }
  }

  private openItem = (w: Work, ev: MouseEvent): void => {
    void openWork(this.plugin, w.path, Keymap.isModEvent(ev) !== false)
  }

  private renderEmpty(body: HTMLElement, none: boolean): void {
    const box = body.createDiv({ cls: 'notilla-lit-empty' })
    if (none) {
      setIcon(box.createDiv({ cls: 'notilla-lit-empty-icon' }), 'library')
      box.createDiv({ cls: 'notilla-lit-empty-title', text: 'Noch keine Quellen' })
      box.createDiv({ text: 'Bücher, Filme, Serien, Podcasts und Artikel, mit allem, was du daraus notierst.' })
      const add = box.createEl('button', { cls: 'mod-cta', text: '+ Quelle hinzufügen' })
      add.addEventListener('click', () => new AddWorkModal(this.plugin, this.kind).open())
      return
    }
    const q = (this.query.get(this.key()) ?? '').trim()
    if (this.kind !== null && q === '') {
      const info = kindInfo(this.kind, this.custom())
      const s = this.status.get(this.key()) ?? null
      box.setText(s === null ? `Noch keine ${info?.plural ?? 'Quellen'}.`
        : `Keine ${info?.plural ?? 'Quellen'} mit „${statusLabel(s, this.kind, this.custom())}“.`)
      return
    }
    box.setText(q === '' ? 'Hier ist gerade keine Quelle.' : `Keine Quelle passt zu „${q}“.`)
  }

  /** Liste der Übersicht: je Art eine Gruppe. */
  private renderList(body: HTMLElement, works: Work[]): void {
    const custom = this.custom()
    const card = body.createDiv({ cls: 'notilla-lit-list' })
    const head = card.createDiv({ cls: 'notilla-lit-row is-head' })
    for (const [cls, text] of [['title', 'Titel'], ['kind', 'Art'], ['status', 'Status'], ['progress', 'Fortschritt'], ['zettel', 'Zettel'], ['changed', 'Geändert'], ['more', '']]) {
      head.createDiv({ cls: `notilla-lit-col is-${cls}`, text })
    }
    for (const g of listGroups(works, null, this.memory().sort, custom)) {
      if (g.title !== null) {
        const sub = card.createDiv({ cls: 'notilla-lit-group' })
        sub.createSpan({ text: g.title })
        sub.createSpan({ cls: 'notilla-chip-count', text: ` ${g.works.length}` })
      }
      for (const w of g.works) {
        const row = this.row(card, w)
        const t = row.createDiv({ cls: 'notilla-lit-col is-title' })
        renderCover(t, this.app, w, 44, custom)
        const tt = t.createDiv({ cls: 'notilla-lit-titletext' })
        tt.createDiv({ cls: 'notilla-lit-name', text: w.title })
        const by = [w.author, w.year].filter((x) => x !== '').join(' · ')
        if (by !== '') tt.createDiv({ cls: 'notilla-lit-by', text: by })
        row.createDiv({ cls: 'notilla-lit-col is-kind', text: w.kind === null ? '–' : kindInfo(w.kind, custom)?.singular ?? w.kind })
        const st = row.createDiv({ cls: 'notilla-lit-col is-status' })
        if (w.status !== null) this.statusDot(st, w)
        const pr = row.createDiv({ cls: 'notilla-lit-col is-progress' })
        if (w.status === 'dabei') this.progressBar(pr, w)
        row.createDiv({ cls: 'notilla-lit-col is-zettel', text: String(this.zettel(w)) })
        row.createDiv({ cls: 'notilla-lit-col is-changed', text: dateShort(w.mtime) })
        this.moreButton(row.createDiv({ cls: 'notilla-lit-col is-more' }), w)
      }
    }
  }

  /** Tabelle einer Art: Spalten sortierbar, bei schmalem Fenster fallen Spalten weg. */
  private renderTable(body: HTMLElement, works: Work[]): void {
    if (this.kind === null) return
    const custom = this.custom()
    const info = kindInfo(this.kind, custom)
    const cols = tableColumns(this.kind, this.contentEl.clientWidth || 1200, custom)
    const mem = this.memory()
    const card = body.createDiv({ cls: 'notilla-lit-list is-table' })
    const head = card.createDiv({ cls: 'notilla-lit-row is-head' })
    head.createDiv({ cls: 'notilla-lit-col is-cover' })
    const sortable = (cls: string, label: string, sort: LitSort): void => {
      const active = mem.sort === sort
      const b = head.createEl('button', { cls: `notilla-lit-col is-${cls} notilla-lit-sort`, text: label.toUpperCase() + (active ? (mem.desc ? ' ↑' : ' ↓') : '') })
      b.toggleClass('is-active', active)
      b.addEventListener('click', () => { this.remember(active ? { desc: !mem.desc } : { sort, desc: false }); this.renderAll() })
    }
    sortable('title', 'Titel', 'title')
    if (cols.has('creator')) sortable('creator', info?.creator ?? 'Autor', 'creator')
    sortable('status', 'Status', 'status')
    const show = (c: TableColumn): boolean => cols.has(c)
    if (show('progress')) sortable('progress', 'Fortschritt', 'progress')
    if (show('rating')) sortable('rating', 'Bewertung', 'rating')
    if (show('runs')) sortable('runs', 'Durchgänge', 'runs')
    if (show('platform')) sortable('platform', 'Plattform', 'platform')
    if (show('keywords')) sortable('keywords', 'Stichworte', 'keywords')
    if (show('zettel')) sortable('zettel', 'Zettel', 'zettel')
    for (const w of sortWorks(works, mem.sort, { custom, zettel: this.zettel, reverse: mem.desc === true })) {
      const row = this.row(card, w)
      renderCover(row.createDiv({ cls: 'notilla-lit-col is-cover' }), this.app, w, 36, custom)
      const t = row.createDiv({ cls: 'notilla-lit-col is-title' })
      t.createDiv({ cls: 'notilla-lit-name', text: w.title })
      const sub = w.subtitle !== '' ? w.subtitle : w.year
      if (sub !== '') t.createDiv({ cls: 'notilla-lit-by', text: sub })
      if (show('creator')) row.createDiv({ cls: 'notilla-lit-col is-creator', text: w.author || '–' })
      const st = row.createDiv({ cls: 'notilla-lit-col is-status' })
      if (w.status !== null) this.statusDot(st, w)
      const fin = finishedText(w)
      if (fin !== null) st.createDiv({ cls: 'notilla-lit-by', text: fin })
      if (show('progress')) this.progressBar(row.createDiv({ cls: 'notilla-lit-col is-progress' }), w)
      if (show('rating')) row.createDiv({ cls: 'notilla-lit-col is-rating notilla-stars-static', text: w.rating === null ? '' : '★'.repeat(w.rating) + '☆'.repeat(5 - w.rating) })
      if (show('runs')) row.createDiv({ cls: 'notilla-lit-col is-runs', text: runsText(w) })
      if (show('platform')) row.createDiv({ cls: 'notilla-lit-col is-platform', text: w.platform || '–' })
      if (show('keywords')) {
        const k = row.createDiv({ cls: 'notilla-lit-col is-keywords' })
        for (const name of w.keywords.slice(0, 2)) {
          const pill = k.createEl('button', { cls: 'notilla-lit-pill', text: name })
          pill.addEventListener('click', (ev) => { ev.stopPropagation(); void openKeywordPage(this.plugin, name, Keymap.isModEvent(ev) !== false) })
        }
        if (w.keywords.length > 2) k.createSpan({ cls: 'notilla-lit-by', text: `+${w.keywords.length - 2}` })
      }
      if (show('zettel')) row.createDiv({ cls: 'notilla-lit-col is-zettel', text: String(this.zettel(w)) })
    }
  }

  private row(parent: HTMLElement, w: Work): HTMLElement {
    const row = parent.createDiv({ cls: 'notilla-lit-row', attr: { role: 'button', tabindex: '0', 'aria-label': w.title } })
    row.addEventListener('click', (ev) => this.openItem(w, ev))
    row.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') this.openItem(w, new MouseEvent('click', { metaKey: ev.metaKey })) })
    longPressMenu(row)
    row.addEventListener('contextmenu', (ev) => { ev.preventDefault(); workMenu(this.plugin, w, { openPage: true }).showAtMouseEvent(ev) })
    return row
  }

  private statusDot(parent: HTMLElement, w: Work): void {
    if (w.status === null) return
    const s = parent.createDiv({ cls: 'notilla-lit-status' })
    s.createSpan({ cls: `notilla-lit-dot is-${w.status}` })
    s.appendText(statusLabel(w.status, w.kind, this.custom()))
  }

  private progressBar(parent: HTMLElement, w: Work): void {
    const custom = this.custom()
    const text = progressText(w, custom)
    if (text === '') return
    const track = parent.createDiv({ cls: 'notilla-lit-track' })
    const fill = track.createDiv({ cls: `notilla-lit-fill is-${w.status ?? 'none'}` })
    fill.style.width = `${Math.round(progressFraction(w, custom) * 100)}%`
    parent.createDiv({ cls: 'notilla-lit-by', text })
  }

  private moreButton(parent: HTMLElement, w: Work): void {
    const b = parent.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Mehr' } })
    setIcon(b, 'more-horizontal')
    b.addEventListener('click', (ev) => { ev.stopPropagation(); workMenu(this.plugin, w, { openPage: true }).showAtMouseEvent(ev) })
  }
}

