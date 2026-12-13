// Canvas-Seite: alle Canvas des Tresors mit „Neues Canvas“ (Notilla: CanvasArea, dort „Freie Flächen“).
import { ItemView, Keymap, Menu, Modal, Platform, Notice, Setting, setIcon, type App, type TFile, type WorkspaceLeaf } from 'obsidian'
import { longPressMenu } from '../views/menu-util.ts'
import { canvasRows, EMPTY_CANVAS, filterCanvases, newCanvasPath, type CanvasRow } from '../core/canvases.ts'
import { formatDate } from '../core/attachments.ts'
import type NotillaPlugin from '../main.ts'
import { VIEW_CANVASES } from './open.ts'
import { ConfirmTrashModal } from '../services/trash.ts'

export class CanvasesView extends ItemView {
  private readonly plugin: NotillaPlugin
  private query = ''
  private rows: CanvasRow[] = []
  private countEl: HTMLElement | null = null
  private listEl: HTMLElement | null = null
  private frame = 0
  private signature = ''

  constructor(leaf: WorkspaceLeaf, plugin: NotillaPlugin) {
    super(leaf)
    this.plugin = plugin
  }

  getViewType(): string { return VIEW_CANVASES }
  getDisplayText(): string { return 'Canvas' }
  override getIcon(): string { return 'layout-dashboard' }

  override async onOpen(): Promise<void> {
    const root = this.contentEl
    root.empty()
    root.addClasses(['notilla-attach', 'notilla-canvases'])
    const main = root.createDiv({ cls: 'notilla-attach-main' })
    const head = main.createDiv({ cls: 'notilla-attach-head' })
    const titles = head.createDiv({ cls: 'notilla-attach-titles' })
    titles.createEl('h1', { cls: 'notilla-attach-title', text: 'Canvas' })
    this.countEl = titles.createDiv({ cls: 'notilla-attach-count' })
    const tools = head.createDiv({ cls: 'notilla-canvas-tools' })
    const search = tools.createDiv({ cls: 'notilla-attach-search' })
    setIcon(search.createSpan({ cls: 'notilla-attach-search-icon' }), 'search')
    const input = search.createEl('input', { type: 'search', placeholder: 'Canvas suchen', attr: { 'aria-label': 'Canvas suchen' } })
    input.addEventListener('input', () => { this.query = input.value; this.renderList() })
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && input.value !== '') { input.value = ''; this.query = ''; this.renderList() }
    })
    const add = tools.createEl('button', { cls: 'mod-cta notilla-canvas-new' })
    setIcon(add.createSpan({ cls: 'notilla-canvas-new-icon' }), 'plus')
    add.createSpan({ text: 'Neues Canvas' })
    add.addEventListener('click', (ev) => void this.createCanvas(Keymap.isModEvent(ev) !== false))
    this.listEl = main.createDiv({ cls: 'notilla-attach-body' })

    const { vault } = this.app
    const soon = () => this.refreshSoon()
    this.registerEvent(vault.on('create', soon))
    this.registerEvent(vault.on('delete', soon))
    this.registerEvent(vault.on('rename', soon))
    this.registerEvent(vault.on('modify', (f) => { if (f.path.endsWith('.canvas')) soon() }))
    this.register(() => window.cancelAnimationFrame(this.frame))
    this.refresh()
  }

  private refreshSoon(): void {
    window.cancelAnimationFrame(this.frame)
    this.frame = window.requestAnimationFrame(() => this.refresh())
  }

  private refresh(): void {
    const files = this.app.vault.getFiles().map((f) => ({ path: f.path, extension: f.extension, mtime: f.stat.mtime }))
    const rows = canvasRows(files, this.plugin.store.data.settings.excludeFolders)
    const sig = rows.map((r) => `${r.path}\u0000${r.mtime}`).join('\n')
    if (sig === this.signature && this.listEl?.hasChildNodes()) return
    this.signature = sig
    this.rows = rows
    this.renderList()
  }

  private renderList(): void {
    const body = this.listEl
    if (!body) return
    const scroll = body.scrollTop
    body.empty()
    const total = this.rows.length
    this.countEl?.setText(total === 1 ? '1 Canvas' : `${total} Canvas`)
    if (total === 0) { body.createDiv({ cls: 'notilla-attach-empty', text: 'Noch kein Canvas. Leg mit „Neues Canvas“ eins an.' }); return }
    const shown = filterCanvases(this.rows, this.query)
    if (shown.length === 0) { body.createDiv({ cls: 'notilla-attach-empty', text: 'Kein Canvas gefunden.' }); return }

    const table = body.createEl('table', { cls: 'notilla-attach-table' })
    const tr = table.createEl('thead').createEl('tr')
    for (const [cls, title] of [['name', 'Name'], ['folder', 'Ordner'], ['date', 'Geändert']] as const) {
      tr.createEl('th', { cls: `notilla-canvas-col-${cls}` }).createSpan({ cls: 'notilla-canvas-th', text: title })
    }
    const tbody = table.createEl('tbody')
    for (const r of shown) this.renderRow(tbody, r)
    body.scrollTop = scroll
  }

  private renderRow(tbody: HTMLElement, r: CanvasRow): void {
    const row = tbody.createEl('tr', { cls: 'notilla-attach-row', attr: { tabindex: '0' } })
    const name = row.createEl('td', { cls: 'notilla-attach-col-name' })
    setIcon(name.createSpan({ cls: 'notilla-attach-icon notilla-canvas-icon' }), 'layout-dashboard')
    name.createSpan({ cls: 'notilla-attach-name', text: r.name, attr: { title: r.path } })
    row.createEl('td', { cls: 'notilla-canvas-col-folder', text: r.folder === '' ? '–' : r.folder })
    row.createEl('td', { cls: 'notilla-canvas-col-date', text: formatDate(r.mtime) })
    // Klick öffnet im selben Tab (Zurück-Pfeil führt zur Liste), ⌘-Klick als neuen Tab
    row.addEventListener('click', (ev) => void this.openCanvas(r.path, Keymap.isModEvent(ev) !== false))
    row.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); void this.openCanvas(r.path, ev.metaKey || ev.ctrlKey) }
    })
    longPressMenu(row)
    row.addEventListener('contextmenu', (ev) => { ev.preventDefault(); this.menu(r).showAtMouseEvent(ev) })
  }

  private async openCanvas(path: string, newTab: boolean): Promise<void> {
    const file = this.app.vault.getFileByPath(path)
    if (!file) return
    const leaf = newTab ? this.app.workspace.getLeaf('tab') : this.leaf
    await leaf.openFile(file, { active: true })
  }

  private async createCanvas(newTab: boolean): Promise<void> {
    const { vault } = this.app
    const folder = this.plugin.store.data.settings.canvasFolder
    try {
      if (folder !== '' && !vault.getFolderByPath(folder)) await vault.createFolder(folder)
      const taken = new Set(vault.getFiles().map((f) => f.path))
      const file = await vault.create(newCanvasPath(folder, taken), EMPTY_CANVAS)
      await this.openCanvas(file.path, newTab)
    } catch (err: unknown) {
      new Notice(`Neues Canvas ging nicht: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  private menu(r: CanvasRow): Menu {
    const menu = new Menu()
    menu.addItem((i) => i.setTitle('Öffnen').setIcon('layout-dashboard').onClick(() => void this.openCanvas(r.path, false)))
    menu.addItem((i) => i.setTitle('Als Tab öffnen').setIcon('external-link').onClick(() => void this.openCanvas(r.path, true)))
    const show = (this.app as unknown as { showInFolder?: (p: string) => void }).showInFolder
    if (typeof show === 'function' && !Platform.isMobile) {
      menu.addItem((i) => i.setTitle('Im Finder zeigen').setIcon('folder-open').onClick(() => show.call(this.app, r.path)))
    }
    menu.addSeparator()
    menu.addItem((i) => i.setTitle('Löschen …').setIcon('trash').setWarning(true).onClick(() => {
      const file = this.app.vault.getFileByPath(r.path)
      if (file) new ConfirmTrashModal(this.app, file, 'Canvas löschen?', `„${file.basename}“ wird gelöscht.`).open()
    }))
    return menu
  }
}
