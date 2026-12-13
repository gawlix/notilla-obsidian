// Seite „Inbox“ (Entwurf Inbox 1, Klick G2): neue Notizen nach Tagen, am Mac rechts daneben geöffnet.
import { ItemView, Menu, normalizePath, Platform, setIcon, TFile, TFolder, type WorkspaceLeaf } from 'obsidian'
import { buildInbox, pushRecent, type InboxFilter, type InboxRow } from '../core/inbox.ts'
import { RenderGate } from '../core/render-gate.ts'
import type NotillaPlugin from '../main.ts'
import { longPress } from '../projects/board.ts'
import { addKeyword, inboxFolder, movedNotice, moveNotes, trashNotes } from './actions.ts'
import { KeywordModal } from './keyword-modal.ts'
import { MoveModal } from './move-modal.ts'
import { VIEW_INBOX } from './open.ts'

const FILTERS: readonly { id: InboxFilter; label: string }[] = [
  { id: 'all', label: 'Alle' },
  { id: 'untagged', label: 'Ohne Stichwort' },
  { id: 'attachments', label: 'Mit Anhang' },
]

/** Teile von Obsidians Ziehen, die nicht in den Typen stehen. */
interface DragManager {
  dragFile?: (ev: DragEvent, file: TFile) => unknown
  dragFiles?: (ev: DragEvent, files: TFile[]) => unknown
  onDragStart?: (ev: DragEvent, data: unknown) => void
}

export class InboxView extends ItemView {
  private readonly plugin: NotillaPlugin
  private readonly gate = new RenderGate()
  private filter: InboxFilter = 'all'
  private selected: string | null = null
  private readonly marked = new Set<string>()
  /** Bereich rechts, in dem am Mac die gewählte Notiz offen ist. */
  private side: WorkspaceLeaf | null = null
  private order: string[] = []
  /** Aus der Inbox gezogene Dateien: Umzüge kurz danach bekommen die Meldung mit „Rückgängig“. */
  private dragged: { paths: Set<string>; until: number } | null = null

  constructor(leaf: WorkspaceLeaf, plugin: NotillaPlugin) {
    super(leaf)
    this.plugin = plugin
  }

  getViewType(): string { return VIEW_INBOX }
  getDisplayText(): string { return 'Inbox' }
  override getIcon(): string { return 'inbox' }

  override async onOpen(): Promise<void> {
    this.contentEl.addClass('notilla-inbox')
    this.contentEl.tabIndex = -1
    this.registerDomEvent(this.contentEl, 'pointerdown', () => this.gate.press())
    this.registerDomEvent(window, 'pointerup', () => this.gate.release())
    this.registerDomEvent(window, 'pointercancel', () => this.gate.release())
    this.registerDomEvent(this.contentEl, 'keydown', (ev) => this.onKey(ev))
    this.register(this.plugin.inbox.onChange(() => this.render(false)))
    this.register(this.plugin.store.onChange(() => this.render(false)))
    this.registerEvent(this.app.vault.on('rename', (file, oldPath) => this.afterRename(file, oldPath)))
    // Tageswechsel: „Heute“ wird zu „Gestern“
    this.registerInterval(window.setInterval(() => this.render(false), 60_000))
    await this.plugin.inbox.refresh()
    this.render(true)
  }

  private render(force: boolean): void {
    this.gate.run(() => this.draw(force))
  }

  private inboxFolder(): TFolder | null {
    return inboxFolder(this.plugin)
  }

  private draw(force: boolean): void {
    const root = this.contentEl
    const s = this.plugin.store.data.settings
    const folder = s.inbox ? this.inboxFolder() : null
    const { groups, counts } = buildInbox(this.plugin.inbox.notes(), new Date(), this.filter)
    const day = new Date().toDateString()
    const key = JSON.stringify([s.inbox, folder?.path ?? null, day, this.filter, this.selected, [...this.marked],
      counts, groups.map((g) => [g.name, g.rows])])
    if (!this.gate.changed(key) && !force && root.hasChildNodes()) return
    const scroll = root.querySelector('.notilla-inbox-body')?.scrollTop ?? 0
    root.empty()
    const body = root.createDiv({ cls: 'notilla-inbox-body' })
    const col = body.createDiv({ cls: 'notilla-inbox-col' })

    const head = col.createDiv({ cls: 'notilla-inbox-head' })
    const titles = head.createDiv()
    const h1 = titles.createEl('h1', { cls: 'notilla-inbox-title' })
    setIcon(h1.createSpan({ cls: 'notilla-inbox-title-icon' }), 'inbox')
    h1.createSpan({ text: 'Inbox' })

    if (!s.inbox) {
      this.hint(col, 'Die Inbox ist aus.', 'Einstellungen öffnen', () => this.openSettings())
      return
    }
    if (folder === null) {
      this.hint(col, `Der Ordner ${s.inboxFolder} fehlt.`, 'Anlegen', async () => {
        try { await this.app.vault.createFolder(normalizePath(s.inboxFolder)) } catch { /* gibt es schon */ }
        await this.plugin.inbox.refresh()
        this.render(true)
      })
      return
    }

    const n = counts.all
    titles.createDiv({ cls: 'notilla-inbox-sub', text: n === 0 ? 'Alles einsortiert.' : n === 1 ? '1 neue Notiz wartet aufs Einsortieren' : `${n} neue Notizen warten aufs Einsortieren` })
    const add = head.createEl('button', { cls: 'mod-cta notilla-inbox-new' })
    setIcon(add.createSpan(), 'plus')
    add.createSpan({ text: 'Neue Notiz' })
    add.addEventListener('click', () => void this.newNote(folder))

    const chips = col.createDiv({ cls: 'notilla-inbox-chips', attr: { role: 'group', 'aria-label': 'Filter' } })
    for (const f of FILTERS) {
      const b = chips.createEl('button', { cls: 'notilla-inbox-chip', attr: { 'aria-pressed': String(this.filter === f.id) } })
      b.toggleClass('is-active', this.filter === f.id)
      b.createSpan({ text: f.label })
      b.createSpan({ cls: 'notilla-inbox-chip-n', text: String(counts[f.id]) })
      b.addEventListener('click', () => { this.filter = f.id; this.render(true) })
    }

    this.order = groups.flatMap((g) => g.rows.map((r) => r.path))
    if (groups.length === 0) {
      col.createDiv({ cls: 'notilla-inbox-empty', text: n === 0 ? 'Keine neuen Notizen. Was du neu anlegst, landet hier.' : 'Keine Notizen für diesen Filter.' })
    }
    for (const g of groups) {
      const sec = col.createEl('section', { cls: 'notilla-inbox-group' })
      sec.createDiv({ cls: 'notilla-inbox-group-name', text: g.name })
      for (const r of g.rows) this.row(sec, r)
    }
    body.scrollTop = scroll
  }

  private hint(parent: HTMLElement, text: string, action: string, run: () => void | Promise<void>): void {
    const box = parent.createDiv({ cls: 'notilla-inbox-hint' })
    box.createDiv({ text })
    const b = box.createEl('button', { cls: 'mod-cta', text: action })
    b.addEventListener('click', () => void run())
  }

  private row(parent: HTMLElement, r: InboxRow): void {
    const el = parent.createDiv({ cls: 'notilla-inbox-row', attr: { role: 'button', tabindex: '0', 'data-path': r.path } })
    el.toggleClass('is-selected', this.selected === r.path)
    el.toggleClass('is-marked', this.marked.has(r.path))
    setIcon(el.createSpan({ cls: 'notilla-inbox-row-icon' }), 'file')
    const main = el.createSpan({ cls: 'notilla-inbox-row-main' })
    main.createSpan({ cls: 'notilla-inbox-row-title', text: r.name })
    if (r.text !== '') main.createSpan({ cls: 'notilla-inbox-row-text', text: r.text })
    if (!Platform.isMobile) {
      const acts = el.createSpan({ cls: 'notilla-inbox-row-acts' })
      this.act(acts, 'folder', 'Verschieben', () => this.askMove(this.targets(r.path)))
      this.act(acts, 'tag', 'Stichwort', () => this.askKeyword(this.targets(r.path)))
      this.act(acts, 'trash-2', '', () => this.trash(this.targets(r.path)), 'Löschen')
    }
    if (r.attachment) setIcon(el.createSpan({ cls: 'notilla-inbox-row-clip', attr: { 'aria-label': 'Mit Anhang' } }), 'paperclip')
    el.createSpan({ cls: 'notilla-inbox-row-when', text: r.when })

    el.addEventListener('click', (ev) => {
      if (!Platform.isMobile && (ev.metaKey || ev.ctrlKey)) { this.toggleMark(r.path); return }
      if (Platform.isMobile) { void this.openHere(r.path); return }
      this.marked.clear()
      void this.select(r.path)
    })
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); void this.select(r.path) }
    })
    el.addEventListener('contextmenu', (ev) => { ev.preventDefault(); this.menu(r.path).showAtMouseEvent(ev) })
    longPress(el, (x, y) => this.menu(r.path).showAtPosition({ x, y }))
    this.draggable(el, r.path)
  }

  private act(parent: HTMLElement, icon: string, text: string, run: () => void, label?: string): void {
    const b = parent.createEl('button', { cls: 'notilla-inbox-act', attr: label ? { 'aria-label': label } : {} })
    setIcon(b.createSpan(), icon)
    if (text !== '') b.createSpan({ text })
    b.addEventListener('click', (ev) => { ev.stopPropagation(); run() })
  }

  /** Dateien, für die eine Aktion gilt: alle markierten, wenn die Zeile dazugehört, sonst nur diese. */
  private targets(path: string): TFile[] {
    const paths = this.marked.has(path) && this.marked.size > 0 ? [...this.marked] : [path]
    return paths.map((p) => this.app.vault.getFileByPath(p)).filter((f): f is TFile => f !== null)
  }

  private menu(path: string): Menu {
    const files = this.targets(path)
    const many = files.length > 1
    const m = new Menu()
    m.addItem((i) => i.setTitle('Verschieben nach …').setIcon('folder-input').onClick(() => this.askMove(files)))
    m.addItem((i) => i.setTitle('Stichwort hinzufügen').setIcon('tag').onClick(() => this.askKeyword(files)))
    if (!many) {
      m.addItem((i) => i.setTitle('In neuem Tab öffnen').setIcon('file-plus').onClick(() => {
        const f = files[0]
        if (f) void this.app.workspace.getLeaf('tab').openFile(f)
      }))
    }
    m.addSeparator()
    m.addItem((i) => i.setTitle(many ? `${files.length} Notizen löschen` : 'Löschen').setIcon('trash-2').setWarning(true)
      .onClick(() => this.trash(files)))
    return m
  }

  private trash(files: TFile[]): void {
    this.marked.clear()
    void trashNotes(this.plugin, files)
  }

  private askMove(files: TFile[]): void {
    if (files.length === 0) return
    new MoveModal(this.plugin, (folder) => {
      this.marked.clear()
      void moveNotes(this.plugin, files, folder)
    }).open()
  }

  private askKeyword(files: TFile[]): void {
    if (files.length === 0) return
    new KeywordModal(this.plugin, (name) => void addKeyword(this.plugin, files, name)).open()
  }

  private toggleMark(path: string): void {
    if (this.marked.has(path)) this.marked.delete(path)
    else this.marked.add(path)
    this.render(true)
  }

  /** Am Mac: Notiz rechts neben der Inbox öffnen, immer im selben Bereich. */
  private async select(path: string): Promise<void> {
    const file = this.app.vault.getFileByPath(path)
    if (!file) return
    this.selected = path
    this.render(true)
    const open = this.plugin.store.data.settings.singleOpen ? this.plugin.singleOpen.existing(file.path, 'markdown', this.side) : null
    if (open !== null && open !== this.leaf) { this.app.workspace.setActiveLeaf(open, { focus: false }); await this.app.workspace.revealLeaf(open); return }
    let leaf = this.side
    if (leaf === null || !this.alive(leaf)) {
      leaf = this.app.workspace.createLeafBySplit(this.leaf, 'vertical')
      this.side = leaf
    }
    await leaf.openFile(file, { active: false })
  }

  private alive(leaf: WorkspaceLeaf): boolean {
    let found = false
    this.app.workspace.iterateAllLeaves((l) => { if (l === leaf) found = true })
    return found && leaf !== this.leaf
  }

  private async openHere(path: string): Promise<void> {
    const file = this.app.vault.getFileByPath(path)
    if (file) await this.leaf.openFile(file)
  }

  private onKey(ev: KeyboardEvent): void {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return
    if (this.order.length === 0 || ev.target instanceof HTMLInputElement) return
    ev.preventDefault()
    const i = this.selected === null ? -1 : this.order.indexOf(this.selected)
    const next = ev.key === 'ArrowDown' ? Math.min(this.order.length - 1, i + 1) : Math.max(0, i - 1)
    const path = this.order[next]
    if (path === undefined) return
    if (Platform.isMobile) { this.selected = path; this.render(true); return }
    void this.select(path).then(() => {
      this.contentEl.querySelector<HTMLElement>(`.notilla-inbox-row[data-path="${CSS.escape(path)}"]`)?.focus()
    })
  }

  private async newNote(folder: TFolder): Promise<void> {
    let name = 'Ohne Titel'
    for (let i = 1; this.app.vault.getAbstractFileByPath(normalizePath(`${folder.path}/${name}.md`)); i++) name = `Ohne Titel ${i}`
    const file = await this.app.vault.create(normalizePath(`${folder.path}/${name}.md`), '')
    if (Platform.isMobile) { await this.leaf.openFile(file); return }
    await this.select(file.path)
    if (this.side) this.app.workspace.setActiveLeaf(this.side, { focus: true })
  }

  private openSettings(): void {
    const setting = (this.app as unknown as { setting?: { open?: () => void; openTabById?: (id: string) => void } }).setting
    setting?.open?.()
    setting?.openTabById?.(this.plugin.manifest.id)
  }

  private draggable(el: HTMLElement, path: string): void {
    const dm = (this.app as unknown as { dragManager?: DragManager }).dragManager
    if (Platform.isMobile || !dm || typeof dm.onDragStart !== 'function' || typeof dm.dragFile !== 'function') return
    el.draggable = true
    el.addEventListener('dragstart', (ev) => {
      const files = this.targets(path)
      if (files.length === 0) return
      const data = files.length > 1 && typeof dm.dragFiles === 'function' ? dm.dragFiles(ev, files) : dm.dragFile?.(ev, files[0]!)
      dm.onDragStart?.(ev, data)
      this.dragged = { paths: new Set(files.map((f) => f.path)), until: 0 }
    })
    el.addEventListener('dragend', () => {
      if (this.dragged) this.dragged.until = Date.now() + 3000
    })
  }

  /** Aus der Inbox auf einen Ordner gezogen: gleiche Meldung wie beim Verschieben über das Menü. */
  private pendingMoves: TFile[] = []
  private moveTimer = 0

  private afterRename(file: unknown, oldPath: string): void {
    const d = this.dragged
    if (!d || !(file instanceof TFile) || !d.paths.has(oldPath)) return
    if (d.until !== 0 && Date.now() > d.until) { this.dragged = null; return }
    d.paths.delete(oldPath)
    this.pendingMoves.push(file)
    window.clearTimeout(this.moveTimer)
    this.moveTimer = window.setTimeout(() => {
      const moved = this.pendingMoves
      this.pendingMoves = []
      const parent = moved[0]?.parent
      this.marked.clear()
      if (moved.length > 0) {
        const dest = parent && !parent.isRoot() ? parent.path : ''
        void this.plugin.store.update((s) => ({ ...s, inboxTargets: pushRecent(s.inboxTargets, dest) }))
        movedNotice(this.plugin, moved, parent && !parent.isRoot() ? parent.name : 'Tresor')
      }
      if (this.dragged && this.dragged.paths.size === 0) this.dragged = null
    }, 200)
  }

  override async onClose(): Promise<void> {
    window.clearTimeout(this.moveTimer)
  }
}
