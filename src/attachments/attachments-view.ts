// Anhänge-Seite: alle Anhänge als sortierbare Tabelle (Notilla: AttachmentsArea).
import {
  Component, ItemView, Platform, Keymap, MarkdownRenderer, Menu, Notice, setIcon, type TAbstractFile, type TFile, type WorkspaceLeaf,
} from 'obsidian'
import {
  attachmentLook, filterRows, formatDate, formatDateTime, formatSize, LOOK_TO_LUCIDE, previewKind, renameTarget, sortRows,
  usedInShown, type AttachmentRow,
} from '../core/attachments.ts'
import type { AttachKey, AttachSort } from '../core/data.ts'
import type NotillaPlugin from '../main.ts'
import { submenuOf, longPressMenu } from '../views/menu-util.ts'
import { collectAttachments, deleteAttachment } from './actions.ts'
import { VIEW_ATTACHMENTS } from './open.ts'

const COLUMNS: ReadonlyArray<{ key: AttachKey; title: string }> = [
  { key: 'date', title: 'Datum' },
  { key: 'name', title: 'Name' },
  { key: 'kind', title: 'Art' },
  { key: 'size', title: 'Größe' },
  { key: 'used', title: 'Verwendet in' },
]

const baseName = (path: string) => (path.split('/').pop() ?? path).replace(/\.md$/, '')
const rowSig = (r: AttachmentRow) => `${r.path}\u0000${r.mtime}\u0000${r.size}\u0000${r.usedIn.join('\u0001')}`

interface AppExtras {
  showInFolder?: (path: string) => void
  openWithDefaultApp?: (path: string) => void
  viewRegistry?: { getTypeByExtension?: (ext: string) => string | undefined }
}

export class AttachmentsView extends ItemView {
  private readonly plugin: NotillaPlugin
  private query = ''
  private rows: AttachmentRow[] = []
  private countEl: HTMLElement | null = null
  private tableEl: HTMLElement | null = null
  private frame = 0
  private inspectorEl: HTMLElement | null = null
  /** Pfad des Anhangs im Seitenfeld (Notilla: AttachmentInspector), null = Feld zu. */
  private selected: string | null = null
  private inspectorSig = ''
  private inspectorPath: string | null = null
  private preview: Component | null = null

  constructor(leaf: WorkspaceLeaf, plugin: NotillaPlugin) {
    super(leaf)
    this.plugin = plugin
  }

  getViewType(): string { return VIEW_ATTACHMENTS }
  getDisplayText(): string { return 'Anhänge' }
  override getIcon(): string { return 'paperclip' }

  override async onOpen(): Promise<void> {
    const root = this.contentEl
    root.empty()
    root.addClass('notilla-attach')
    const main = root.createDiv({ cls: 'notilla-attach-main' })
    const head = main.createDiv({ cls: 'notilla-attach-head' })
    const titles = head.createDiv({ cls: 'notilla-attach-titles' })
    titles.createEl('h1', { cls: 'notilla-attach-title', text: 'Anhänge' })
    this.countEl = titles.createDiv({ cls: 'notilla-attach-count' })
    const search = head.createDiv({ cls: 'notilla-attach-search' })
    setIcon(search.createSpan({ cls: 'notilla-attach-search-icon' }), 'search')
    const input = search.createEl('input', { type: 'search', placeholder: 'Anhänge suchen', attr: { 'aria-label': 'Anhänge suchen' } })
    input.addEventListener('input', () => { this.query = input.value; this.renderTable() })
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || input.value === '') return
      e.stopPropagation()
      input.value = ''; this.query = ''; this.renderTable()
    })
    this.tableEl = main.createDiv({ cls: 'notilla-attach-body' })
    this.inspectorEl = root.createDiv({ cls: 'notilla-attach-inspector', attr: { 'aria-label': 'Anhang' } })
    this.inspectorEl.hide()
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.isComposing || this.selected === null) return
      // Esc im PDF-Betrachter (z. B. dessen Suche) gehört dem Betrachter
      if (e.target instanceof Node && this.inspectorEl?.querySelector('.notilla-insp-preview')?.contains(e.target)) return
      e.preventDefault()
      this.select(null)
    })

    const { vault, metadataCache } = this.app
    const soon = () => this.refreshSoon()
    this.registerEvent(vault.on('create', soon))
    this.registerEvent(vault.on('delete', soon))
    this.registerEvent(vault.on('rename', (f: TAbstractFile, old: string) => {
      if (old === this.selected) this.selected = f.path
      soon()
    }))
    this.registerEvent(metadataCache.on('resolved', soon))
    this.register(this.plugin.literature.onChange(soon))
    this.register(() => window.cancelAnimationFrame(this.frame))
    this.register(() => this.dropPreview())
    this.refresh()
    input.focus()
  }

  private refreshSoon(): void {
    window.cancelAnimationFrame(this.frame)
    this.frame = window.requestAnimationFrame(() => this.refresh())
  }

  private signature = ''

  /** Neu lesen; den Tabellenkörper nur neu zeichnen, wenn sich etwas geändert hat. */
  private refresh(): void {
    const rows = collectAttachments(this.plugin)
    const sig = rows.map(rowSig).join('\n')
    if (sig === this.signature && this.tableEl?.hasChildNodes()) return
    this.signature = sig
    this.rows = rows
    this.renderTable()
    this.renderInspector()
  }

  private get sort(): AttachSort { return this.plugin.store.data.attachSort }

  private setSort(key: AttachKey): void {
    const cur = this.sort
    const next: AttachSort = cur.key === key ? { key, desc: !cur.desc } : { key, desc: key === 'date' }
    void this.plugin.store.update((d) => ({ ...d, attachSort: next })).then(() => this.renderTable())
  }

  private renderTable(): void {
    const body = this.tableEl
    if (!body) return
    const scroll = body.scrollTop
    body.empty()
    const total = this.rows.length
    this.countEl?.setText(total === 1 ? '1 Anhang' : `${total} Anhänge`)
    if (total === 0) { body.createDiv({ cls: 'notilla-attach-empty', text: 'Noch keine Anhänge.' }); return }
    const shown = sortRows(filterRows(this.rows, this.query), this.sort)
    if (shown.length === 0) { body.createDiv({ cls: 'notilla-attach-empty', text: 'Kein Anhang gefunden.' }); return }

    const table = body.createEl('table', { cls: 'notilla-attach-table' })
    const tr = table.createEl('thead').createEl('tr')
    for (const c of COLUMNS) {
      const th = tr.createEl('th', { cls: `notilla-attach-col-${c.key}` })
      const active = this.sort.key === c.key
      if (active) th.setAttr('aria-sort', this.sort.desc ? 'descending' : 'ascending')
      const b = th.createEl('button', { cls: 'notilla-attach-sort', text: c.title })
      if (active) b.createSpan({ cls: 'notilla-attach-arrow', text: this.sort.desc ? ' ▼' : ' ▲' })
      b.addEventListener('click', () => this.setSort(c.key))
    }
    const tbody = table.createEl('tbody')
    for (const r of shown) this.renderRow(tbody, r)
    body.scrollTop = scroll
  }

  private renderRow(tbody: HTMLElement, r: AttachmentRow): void {
    const look = attachmentLook(r.name)
    const row = tbody.createEl('tr', { cls: 'notilla-attach-row', attr: { tabindex: '0', 'data-path': r.path } })
    if (r.path === this.selected) { row.addClass('is-selected'); row.setAttr('aria-selected', 'true') }
    row.createEl('td', { cls: 'notilla-attach-col-date', text: formatDate(r.mtime) })
    const name = row.createEl('td', { cls: 'notilla-attach-col-name' })
    const icon = name.createSpan({ cls: 'notilla-attach-icon' })
    setIcon(icon, LOOK_TO_LUCIDE[look.icon])
    if (look.color) icon.style.color = look.color
    name.createSpan({ cls: 'notilla-attach-name', text: r.name, attr: { title: r.path } })
    row.createEl('td', { cls: 'notilla-attach-col-kind', text: look.kind })
    row.createEl('td', { cls: 'notilla-attach-col-size', text: formatSize(r.size) })
    const used = row.createEl('td', { cls: 'notilla-attach-col-used' })
    if (r.usedIn.length === 0) used.createSpan({ cls: 'notilla-attach-unused', text: 'In keiner Notiz' })
    else used.setText(r.usedIn.map(baseName).join(', '))

    // Klick zeigt den Anhang im Seitenfeld wie in Notilla, ⌘-Klick öffnet ihn als Tab
    row.addEventListener('click', (ev) => {
      if (Keymap.isModEvent(ev) !== false) void this.openTab(r.path)
      else this.select(r.path)
    })
    row.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter') return
      ev.preventDefault()
      if (ev.metaKey || ev.ctrlKey) void this.openTab(r.path)
      else this.select(r.path)
    })
    longPressMenu(row)
    row.addEventListener('contextmenu', (ev) => { ev.preventDefault(); this.menu(r).showAtMouseEvent(ev) })
  }

  /** Als Tab öffnen; Dateien, die Obsidian nicht anzeigen kann, mit der Standard-App. */
  private async openTab(path: string): Promise<void> {
    const file = this.app.vault.getFileByPath(path)
    if (!file) return
    const extras = this.app as unknown as AppExtras
    const lookup = extras.viewRegistry?.getTypeByExtension
    const unknownType = typeof lookup === 'function' && lookup.call(extras.viewRegistry, file.extension) === undefined
    if (unknownType && typeof extras.openWithDefaultApp === 'function') {
      extras.openWithDefaultApp.call(this.app, file.path)
      return
    }
    await this.app.workspace.getLeaf('tab').openFile(file)
  }

  private select(path: string | null): void {
    if (path === this.selected) return
    const prev = this.selected
    this.selected = path
    const body = this.tableEl
    if (body) {
      for (const tr of Array.from(body.querySelectorAll<HTMLElement>('tr.notilla-attach-row'))) {
        const on = tr.dataset['path'] === path
        tr.toggleClass('is-selected', on)
        if (on) tr.setAttr('aria-selected', 'true'); else tr.removeAttribute('aria-selected')
      }
    }
    this.renderInspector()
    // Feld zu: den Fokus auf die Zeile zurückgeben, damit Pfeile und Enter weiter gehen
    if (path === null && prev !== null) {
      body?.querySelector<HTMLElement>(`tr.notilla-attach-row[data-path="${CSS.escape(prev)}"]`)?.focus()
    }
  }

  private dropPreview(): void {
    if (this.preview) { this.removeChild(this.preview); this.preview = null }
  }

  /** Seitenfeld (Notilla: AttachmentInspector): Kopf, Knöpfe, Vorschau, Info, Verwendet in. */
  private renderInspector(): void {
    const el = this.inspectorEl
    if (!el) return
    const r = this.selected === null ? undefined : this.rows.find((x) => x.path === this.selected)
    const file = r ? this.app.vault.getFileByPath(r.path) : null
    if (!r || !file) {
      this.selected = null
      this.inspectorSig = ''
      this.inspectorPath = null
      this.dropPreview()
      el.empty()
      el.hide()
      return
    }
    const sig = rowSig(r)
    if (sig === this.inspectorSig && el.hasChildNodes()) return
    // Während im Feld getippt wird, nicht neu bauen (sonst gehen Eingabe und Fokus verloren); nach dem Verlassen nachholen
    if (r.path === this.inspectorPath && el.contains(document.activeElement)) return
    this.inspectorSig = sig
    this.inspectorPath = r.path
    this.dropPreview()
    el.empty()
    el.show()
    const look = attachmentLook(r.name)
    const kind = previewKind(r.name)

    const head = el.createDiv({ cls: 'notilla-insp-head' })
    const icon = head.createSpan({ cls: 'notilla-insp-icon' })
    setIcon(icon, LOOK_TO_LUCIDE[look.icon])
    if (look.color) icon.style.color = look.color
    head.createSpan({ cls: 'notilla-insp-title', text: r.name, attr: { title: r.path } })
    const close = head.createEl('button', { cls: 'clickable-icon notilla-insp-close', attr: { 'aria-label': 'Schließen (Esc)' } })
    setIcon(close, 'x')
    close.addEventListener('click', () => this.select(null))

    const actions = el.createDiv({ cls: 'notilla-insp-actions' })
    const action = (text: string, iconName: string, run: () => void, cls = '') => {
      const b = actions.createEl('button', { cls: `notilla-insp-btn ${cls}`.trim() })
      setIcon(b.createSpan({ cls: 'notilla-insp-btn-icon' }), iconName)
      b.createSpan({ text })
      b.addEventListener('click', run)
      return b
    }
    action(kind === 'pdf' ? 'Als Tab öffnen' : 'Öffnen', 'external-link', () => void this.openTab(r.path))
    const show = (this.app as unknown as AppExtras).showInFolder
    if (typeof show === 'function' && !Platform.isMobile) action('Im Finder', 'folder-open', () => show.call(this.app, r.path))
    actions.createDiv({ cls: 'notilla-insp-spacer' })
    action('Löschen', 'trash-2', () => deleteAttachment(this.plugin, r), 'mod-warning')

    const preview = el.createDiv({ cls: 'notilla-insp-preview' })
    this.renderPreview(preview, file, kind, look)

    const sections = el.createDiv({ cls: 'notilla-insp-sections' })
    const info = this.section(sections, 'Info', 'info')
    this.renameRow(info, r)
    this.infoRow(info, 'Art', look.kind)
    this.infoRow(info, 'Größe', formatSize(r.size))
    this.infoRow(info, 'Hinzugefügt', formatDateTime(file.stat.ctime))
    this.infoRow(info, 'Geändert', formatDateTime(file.stat.mtime))

    const used = this.section(sections, 'Verwendet in', 'link')
    if (r.usedIn.length === 0) used.createDiv({ cls: 'notilla-insp-muted', text: 'In keiner Notiz' })
    const { shown, more } = usedInShown(r.usedIn)
    for (const p of shown) {
      const b = used.createEl('button', { cls: 'notilla-insp-note', attr: { title: p } })
      setIcon(b.createSpan({ cls: 'notilla-insp-note-icon' }), 'file-text')
      b.createSpan({ text: baseName(p) })
      b.addEventListener('click', (ev) => {
        const file = this.app.vault.getFileByPath(p)
        if (file) void this.app.workspace.getLeaf(Keymap.isModEvent(ev)).openFile(file)
      })
    }
    if (more > 0) used.createDiv({ cls: 'notilla-insp-muted', text: `und ${more} weitere` })
  }

  private renderPreview(box: HTMLElement, file: TFile, kind: 'image' | 'pdf' | 'none', look: ReturnType<typeof attachmentLook>): void {
    const bigIcon = () => {
      box.empty()
      box.addClass('is-empty')
      const i = box.createDiv({ cls: 'notilla-insp-big' })
      setIcon(i, LOOK_TO_LUCIDE[look.icon])
      if (look.color) i.style.color = look.color
      box.createDiv({ cls: 'notilla-insp-muted', text: 'Keine Vorschau' })
    }
    if (kind === 'image') {
      const img = box.createEl('img', { cls: 'notilla-insp-img', attr: { src: this.app.vault.getResourcePath(file), alt: file.name } })
      img.addEventListener('error', bigIcon, { once: true })
      return
    }
    // Ein # oder ^ im Pfad würde die Einbettung als Unterpfad lesen
    if (kind === 'pdf' && !/[#^|[\]]/.test(file.path)) {
      // Obsidians eigener PDF-Betrachter über eine Einbettung
      box.addClass('is-pdf')
      this.preview = this.addChild(new Component())
      void MarkdownRenderer.render(this.app, `![[${file.path}]]`, box, file.path, this.preview).catch(bigIcon)
      return
    }
    bigIcon()
  }

  private section(parent: HTMLElement, title: string, icon: string): HTMLElement {
    const det = parent.createEl('details', { cls: 'notilla-insp-section', attr: { open: '' } })
    const sum = det.createEl('summary', { cls: 'notilla-insp-section-head' })
    setIcon(sum.createSpan({ cls: 'notilla-insp-section-icon' }), icon)
    sum.createSpan({ text: title })
    return det.createDiv({ cls: 'notilla-insp-section-body' })
  }

  private infoRow(parent: HTMLElement, label: string, value: string): void {
    const row = parent.createDiv({ cls: 'notilla-insp-row' })
    row.createSpan({ cls: 'notilla-insp-label', text: label })
    row.createSpan({ cls: 'notilla-insp-value', text: value })
  }

  /** Name umbenennen: Enter oder Verlassen des Felds; Obsidian passt die Links in allen Notizen an. */
  private renameRow(parent: HTMLElement, r: AttachmentRow): void {
    const row = parent.createDiv({ cls: 'notilla-insp-row' })
    row.createSpan({ cls: 'notilla-insp-label', text: 'Name' })
    const input = row.createEl('input', {
      cls: 'notilla-insp-name', type: 'text', value: r.name,
      attr: { 'aria-label': 'Name', title: 'Umbenennen: Links in allen Notizen passen sich an' },
    })
    let done = false
    const commit = async () => {
      if (done || !input.isConnected) return
      done = true
      const target = renameTarget(r.path, input.value)
      const file = this.app.vault.getFileByPath(r.path)
      if (target === null || !file) {
        if (/[\\/:*?"<>|#^[\]]/.test(input.value) || input.value.trim().startsWith('.')) new Notice('Dieser Name geht nicht: keine / \\ : * ? " < > | # ^ [ ] und nicht mit Punkt am Anfang.')
        input.value = r.name; done = false; return
      }
      if (this.app.vault.getAbstractFileByPath(target)) {
        new Notice('Es gibt schon eine Datei mit diesem Namen.')
        input.value = r.name; done = false; return
      }
      try {
        await this.app.fileManager.renameFile(file, target)
      } catch (err: unknown) {
        new Notice(`Umbenennen ging nicht: ${err instanceof Error ? err.message : String(err)}`)
        input.value = r.name
        done = false
      }
    }
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); void commit() }
      if (e.key === 'Escape') { e.stopPropagation(); input.value = r.name; input.blur() }
    })
    input.addEventListener('blur', () => {
      void commit()
      // Was beim Tippen liegen blieb, jetzt zeichnen
      window.setTimeout(() => this.renderInspector(), 0)
    })
  }

  private async openNote(path: string): Promise<void> {
    const file = this.app.vault.getFileByPath(path)
    if (file) await this.app.workspace.getLeaf(false).openFile(file)
  }

  private menu(r: AttachmentRow): Menu {
    const menu = new Menu()
    menu.addItem((i) => i.setTitle('Im Seitenfeld zeigen').setIcon('panel-right').onClick(() => this.select(r.path)))
    menu.addItem((i) => i.setTitle('Als Tab öffnen').setIcon('external-link').onClick(() => void this.openTab(r.path)))
    const show = (this.app as unknown as { showInFolder?: (p: string) => void }).showInFolder
    if (typeof show === 'function' && !Platform.isMobile) {
      menu.addItem((i) => i.setTitle('Im Finder zeigen').setIcon('folder-open').onClick(() => show.call(this.app, r.path)))
    }
    if (r.usedIn.length === 1) {
      const only = r.usedIn[0] as string
      menu.addItem((i) => i.setTitle('In Notiz zeigen').setIcon('file-text').onClick(() => void this.openNote(only)))
    } else if (r.usedIn.length > 1) {
      let sub: Menu | null = null
      menu.addItem((i) => { i.setTitle('In Notiz zeigen').setIcon('file-text'); sub = submenuOf(i) })
      const target: Menu = sub ?? menu
      for (const p of r.usedIn) target.addItem((i) => i.setTitle(baseName(p)).onClick(() => void this.openNote(p)))
    }
    menu.addSeparator()
    menu.addItem((i) => i.setTitle('Löschen …').setIcon('trash').setWarning(true).onClick(() => deleteAttachment(this.plugin, r)))
    return menu
  }
}
