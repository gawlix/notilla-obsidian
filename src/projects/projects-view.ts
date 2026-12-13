// Seite „Projekte“: alle Projekte als Liste (Entwurf A) oder Kanban nach Status (Entwurf B), dazu „Neues Projekt“.
import { ItemView, Keymap, Menu, Notice, Platform, setIcon, TFile, type WorkspaceLeaf } from 'obsidian'
import type { BoardView } from '../core/data.ts'
import { dateShort } from '../core/labels.ts'
import { PROJECT_STATUS, setProjectStatusChange, type ProjectStatus } from '../core/projects.ts'
import { RenderGate } from '../core/render-gate.ts'
import { today } from '../literature/actions.ts'
import type NotillaPlugin from '../main.ts'
import type { ProjectEntry } from '../services/project-store.ts'
import { draggableCard, dropLane, longPress, viewSwitch } from './board.ts'
import { NewProjectModal } from './new-project-modal.ts'
import { openProject, VIEW_PROJECTS } from './open.ts'
import { progressRing, projectColor } from './ring.ts'

export const STATUS_TITLE: Record<ProjectStatus, string> = { aktiv: 'Aktiv', pausiert: 'Pausiert', fertig: 'Abgeschlossen', archiv: 'Archiv' }
/** Im Kanban nur diese Spalten; Archiv steht nur in der Liste. */
const BOARD_STATUS: readonly ProjectStatus[] = ['aktiv', 'pausiert', 'fertig']

export function isoLabel(iso: string | null): string {
  return iso === null ? 'keine Frist' : dateShort(new Date(`${iso}T12:00:00`).getTime())
}

/** Nächste offene Aufgabe für die Listenzeile. */
function nextLine(p: ProjectEntry): string {
  if (p.progress.total === 0) return 'Noch keine Aufgabe'
  const next = p.tasks.find((t) => t.state === 'open' || t.state === 'doing')
  return next?.title ?? 'Alles erledigt'
}

export class ProjectsView extends ItemView {
  private readonly plugin: NotillaPlugin
  private readonly gate = new RenderGate()
  private query = ''
  private showDone = false
  private showArchive = false
  private bodyEl: HTMLElement | null = null
  private countEl: HTMLElement | null = null
  private switchEl: HTMLElement | null = null

  constructor(leaf: WorkspaceLeaf, plugin: NotillaPlugin) {
    super(leaf)
    this.plugin = plugin
  }

  getViewType(): string { return VIEW_PROJECTS }
  getDisplayText(): string { return 'Projekte' }
  override getIcon(): string { return 'folder-kanban' }

  private get view(): BoardView { return this.plugin.store.data.settings.projectsView }

  override async onOpen(): Promise<void> {
    const root = this.contentEl
    root.empty()
    root.addClass('notilla-projects')
    const head = root.createDiv({ cls: 'notilla-projects-head' })
    const titles = head.createDiv()
    titles.createEl('h1', { cls: 'notilla-projects-title', text: 'Projekte' })
    this.countEl = titles.createDiv({ cls: 'notilla-projects-count' })
    const tools = head.createDiv({ cls: 'notilla-projects-tools' })
    this.switchEl = tools.createDiv()
    const search = tools.createDiv({ cls: 'notilla-attach-search' })
    setIcon(search.createSpan({ cls: 'notilla-attach-search-icon' }), 'search')
    const input = search.createEl('input', { type: 'search', placeholder: 'Projekte suchen', attr: { 'aria-label': 'Projekte suchen' } })
    input.addEventListener('input', () => { this.query = input.value; this.render(true) })
    const add = tools.createEl('button', { cls: 'mod-cta notilla-projects-new' })
    setIcon(add.createSpan(), 'plus')
    add.createSpan({ text: 'Neues Projekt' })
    add.addEventListener('click', () => new NewProjectModal(this.plugin).open())
    this.bodyEl = root.createDiv({ cls: 'notilla-projects-body' })

    this.registerDomEvent(root, 'pointerdown', () => this.gate.press())
    this.registerDomEvent(window, 'pointerup', () => this.gate.release())
    this.registerDomEvent(window, 'pointercancel', () => this.gate.release())
    this.register(this.plugin.projects.onChange(() => this.render(false)))
    this.register(this.plugin.store.onChange(() => this.render(false)))
    await this.plugin.projects.ensure()
    this.render(true)
  }

  private render(force: boolean): void {
    this.gate.run(() => this.draw(force))
  }

  private draw(force: boolean): void {
    const body = this.bodyEl
    if (!body) return
    const all = this.plugin.projects.all()
    const key = JSON.stringify([this.view, this.query, this.showDone, this.showArchive, all.map((p) => [p.path, p.status, p.color, p.goal, p.due, p.progress, nextLine(p)])])
    if (!this.gate.changed(key) && !force && body.hasChildNodes()) return
    const by = (s: ProjectStatus) => all.filter((p) => p.status === s)
    const parts = PROJECT_STATUS.map((s) => [s, by(s).length] as const).filter(([, n]) => n > 0)
    this.countEl?.setText(parts.length ? parts.map(([s, n]) => `${n} ${STATUS_TITLE[s].toLocaleLowerCase('de')}`).join(' · ') : 'Noch keine Projekte')
    if (this.switchEl) {
      this.switchEl.empty()
      viewSwitch(this.switchEl, this.view, (v) => void this.plugin.store.update((d) => ({ ...d, settings: { ...d.settings, projectsView: v } })))
    }
    const q = this.query.trim().toLocaleLowerCase('de')
    const shown = q === '' ? all : all.filter((p) => p.name.toLocaleLowerCase('de').includes(q) || p.goal.toLocaleLowerCase('de').includes(q))
    const scroll = body.scrollTop
    body.empty()
    body.toggleClass('is-kanban', this.view === 'kanban')
    if (this.view === 'kanban') this.drawKanban(body, shown)
    else this.drawList(body, shown)
    body.scrollTop = scroll
  }

  private drawList(body: HTMLElement, list: readonly ProjectEntry[]): void {
    if (list.length === 0) { body.createDiv({ cls: 'notilla-projects-empty', text: this.query ? 'Kein Projekt passt zur Suche.' : 'Noch keine Projekte. Leg mit „Neues Projekt“ das erste an.' }); return }
    for (const status of PROJECT_STATUS) {
      const items = list.filter((p) => p.status === status)
      if (items.length === 0) continue
      const group = body.createDiv({ cls: 'notilla-projects-group' })
      if (status === 'fertig' || status === 'archiv') {
        // Beim Suchen immer offen, sonst blieben Treffer unter „Abgeschlossen“ oder „Archiv“ versteckt
        const searching = this.query.trim() !== ''
        const shown = status === 'fertig' ? this.showDone : this.showArchive
        const open = shown || searching
        const toggle = group.createEl('button', { cls: 'notilla-projects-label is-toggle' })
        setIcon(toggle.createSpan(), open ? 'chevron-down' : 'chevron-right')
        toggle.createSpan({ text: `${STATUS_TITLE[status]} · ${items.length}` })
        if (!searching) toggle.addEventListener('click', () => {
          if (status === 'fertig') this.showDone = !this.showDone
          else this.showArchive = !this.showArchive
          this.render(true)
        })
        if (!open) continue
      } else {
        group.createDiv({ cls: 'notilla-projects-label', text: STATUS_TITLE[status] })
      }
      for (const p of items) this.listRow(group, p)
    }
  }

  private listRow(parent: HTMLElement, p: ProjectEntry): void {
    const color = projectColor(p.color)
    const row = parent.createDiv({ cls: 'notilla-project-row', attr: { tabindex: '0', role: 'link' } })
    row.createSpan({ cls: 'notilla-project-dot' }).style.setProperty('background', color)
    const main = row.createDiv({ cls: 'notilla-project-main' })
    main.createDiv({ cls: 'notilla-project-name', text: p.name })
    main.createDiv({ cls: 'notilla-project-goal', text: p.goal || 'Noch kein Ziel' })
    const next = row.createDiv({ cls: 'notilla-project-next' })
    setIcon(next.createSpan(), 'square')
    next.createSpan({ text: nextLine(p) })
    const prog = row.createDiv({ cls: 'notilla-project-progress' })
    prog.createSpan({ text: `${p.progress.done} / ${p.progress.total}` })
    progressRing(prog, p.progress.done, p.progress.total, color)
    row.createDiv({ cls: 'notilla-project-due', text: isoLabel(p.due) })
    this.wire(row, p)
  }

  private drawKanban(body: HTMLElement, list: readonly ProjectEntry[]): void {
    const board = body.createDiv({ cls: 'notilla-board' })
    for (const status of BOARD_STATUS) {
      const items = list.filter((p) => p.status === status)
      const lane = board.createDiv({ cls: 'notilla-lane' })
      const head = lane.createDiv({ cls: 'notilla-lane-head', text: STATUS_TITLE[status] })
      head.createSpan({ cls: 'notilla-lane-count', text: String(items.length) })
      for (const p of items) this.card(lane, p)
      if (items.length === 0) lane.createDiv({ cls: 'notilla-lane-empty', text: Platform.isMobile ? 'Lange auf ein Projekt drücken zum Verschieben' : 'Zieh ein Projekt hierher' })
      dropLane(lane, (path) => void this.move(path, status))
    }
  }

  private card(lane: HTMLElement, p: ProjectEntry): void {
    const color = projectColor(p.color)
    const card = lane.createDiv({ cls: 'notilla-project-card', attr: { tabindex: '0', role: 'link' } })
    const tile = card.createDiv({ cls: 'notilla-project-tile', text: [...p.name][0]?.toLocaleUpperCase('de') ?? '?' })
    tile.style.setProperty('--tile', color)
    const main = card.createDiv({ cls: 'notilla-project-main' })
    main.createDiv({ cls: 'notilla-project-name', text: p.name })
    const line = p.status === 'fertig' && p.finished
      ? `Abgeschlossen am ${isoLabel(p.finished)}`
      : p.progress.total === 0 ? 'Noch keine Aufgaben' : `${p.progress.done} von ${p.progress.total} · ${nextLine(p)}`
    main.createDiv({ cls: 'notilla-project-goal', text: line })
    progressRing(card, p.progress.done, p.progress.total, color, 22)
    if (!Platform.isMobile) draggableCard(card, p.path)
    this.wire(card, p)
  }

  /** Klick öffnet, ⌘-Klick in neuem Tab, Rechtsklick und langes Drücken öffnen das Menü. */
  private wire(el: HTMLElement, p: ProjectEntry): void {
    el.addEventListener('click', (ev) => void openProject(this.plugin, p.path, Keymap.isModEvent(ev) !== false))
    el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') void openProject(this.plugin, p.path, Keymap.isModEvent(ev) !== false) })
    el.addEventListener('contextmenu', (ev) => { ev.preventDefault(); this.menu(p).showAtMouseEvent(ev) })
    longPress(el, (x, y) => this.menu(p).showAtPosition({ x, y }))
  }

  private menu(p: ProjectEntry): Menu {
    const menu = new Menu()
    menu.addItem((i) => i.setTitle('Öffnen').setIcon('folder-kanban').onClick(() => void openProject(this.plugin, p.path, false)))
    menu.addItem((i) => i.setTitle('Notiz öffnen').setIcon('file-text').onClick(() => {
      const f = this.app.vault.getAbstractFileByPath(p.path)
      if (f instanceof TFile) void this.app.workspace.getLeaf(false).openFile(f)
    }))
    menu.addSeparator()
    for (const s of PROJECT_STATUS) {
      if (s === p.status) continue
      menu.addItem((i) => i.setTitle(`Verschieben nach ${STATUS_TITLE[s]}`).setIcon('arrow-right').onClick(() => void this.move(p.path, s)))
    }
    const show = (this.app as unknown as { showInFolder?: (path: string) => void }).showInFolder
    if (!Platform.isMobile && typeof show === 'function') {
      menu.addSeparator()
      menu.addItem((i) => i.setTitle('Im Finder zeigen').setIcon('folder-open').onClick(() => show.call(this.app, p.folder || p.path)))
    }
    return menu
  }

  private async move(path: string, to: ProjectStatus): Promise<void> {
    const p = this.plugin.projects.get(path)
    if (!p || p.status === to) return
    const ok = await this.plugin.projects.write(path, (doc) => setProjectStatusChange(doc, to, today()))
    if (!ok) new Notice('Der Status ließ sich nicht ändern.')
  }
}
