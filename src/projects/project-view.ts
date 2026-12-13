// Projektseite: Kopf wie Things 3, Aufgaben als Liste nach ###-Abschnitten oder als Kanban nach Stand.
import { keyboardRow } from '../views/menu-util.ts'
import { ItemView, Keymap, Menu, Notice, Platform, setIcon, TFile, type ViewStateResult, type WorkspaceLeaf } from 'obsidian'
import type { BoardView } from '../core/data.ts'
import { setStateChange, type EditResult } from '../core/tasks/edit.ts'
import type { Task } from '../core/tasks/model.ts'
import { RenderGate } from '../core/render-gate.ts'
import { today } from '../literature/actions.ts'
import type NotillaPlugin from '../main.ts'
import type { ProjectEntry } from '../services/project-store.ts'
import { draggableCard, dropLane, longPress, viewSwitch } from './board.ts'
import { openProjects, VIEW_PROJECT } from './open.ts'
import { STATUS_TITLE } from './projects-view.ts'
import { progressPie, projectColor } from './ring.ts'
import { QuickTaskModal } from '../tasks/quick-modal.ts'
import { TaskModal } from '../tasks/task-modal.ts'
import { dateMenu, dayLabel } from '../tasks/task-ui.ts'
import { PROJECT_STATUS, setProjectDueChange, setProjectStatusChange } from '../core/projects.ts'
import type { Change } from '../core/write.ts'

type Lane = 'open' | 'doing' | 'done'
const LANES: readonly { key: Lane; title: string }[] = [
  { key: 'open', title: 'Offen' }, { key: 'doing', title: 'In Arbeit' }, { key: 'done', title: 'Erledigt' },
]
/** So viele erledigte Aufgaben zeigt die Kanban-Spalte, bevor „weitere zeigen“ kommt. */
const DONE_LIMIT = 8

const laneOf = (t: Task): Lane => (t.state === 'done' ? 'done' : t.state === 'doing' ? 'doing' : 'open')
const taskId = (t: Task) => `${t.line}\u0000${t.raw}`

export class ProjectView extends ItemView {
  private readonly plugin: NotillaPlugin
  private readonly gate = new RenderGate()
  private path = ''
  private showDone = false
  private allDone = false
  /** Zeilen, die gerade abgehakt werden (kurz sichtbar, dann neu zeichnen). */
  private readonly pending = new Set<string>()

  constructor(leaf: WorkspaceLeaf, plugin: NotillaPlugin) {
    super(leaf)
    this.plugin = plugin
  }

  getViewType(): string { return VIEW_PROJECT }
  getDisplayText(): string { return this.entry()?.name ?? 'Projekt' }
  override getIcon(): string { return 'folder-kanban' }

  override getState(): Record<string, unknown> { return { path: this.path } }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const p = typeof state === 'object' && state !== null ? (state as Record<string, unknown>)['path'] : undefined
    if (typeof p === 'string' && p !== this.path) {
      this.path = p
      this.showDone = false
      this.allDone = false
      await this.plugin.projects.ensure()
      this.render(true)
    }
    await super.setState(state, result)
  }

  private get view(): BoardView { return this.plugin.store.data.settings.projectView }

  private entry(): ProjectEntry | undefined {
    return this.path === '' ? undefined : this.plugin.projects.get(this.path)
  }

  override async onOpen(): Promise<void> {
    this.contentEl.addClass('notilla-project')
    this.registerDomEvent(this.contentEl, 'pointerdown', () => this.gate.press())
    this.registerDomEvent(window, 'pointerup', () => this.gate.release())
    this.registerDomEvent(window, 'pointercancel', () => this.gate.release())
    this.register(this.plugin.projects.onChange(() => this.render(false)))
    this.register(this.plugin.store.onChange(() => this.render(false)))
    // Projektnotiz oder ihr Ordner umbenannt: der Seite folgen, statt „gibt es nicht mehr“ zu zeigen
    this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
      if (this.path === '') return
      const next = this.path === oldPath ? file.path : this.path.startsWith(oldPath + '/') ? file.path + this.path.slice(oldPath.length) : null
      if (next === null) return
      this.path = next
      this.app.workspace.requestSaveLayout()
      void this.plugin.projects.ensure().then(() => this.render(true))
    }))
    this.render(true)
  }

  private render(force: boolean): void {
    this.gate.run(() => this.draw(force))
  }

  private draw(force: boolean): void {
    const root = this.contentEl
    const p = this.entry()
    // Alles, was gezeichnet wird: auch Abschnitte, Unterpunkte und Beschreibung (Prüfung 10.12.)
    const key = JSON.stringify([this.view, this.showDone, this.allDone, [...this.pending], p ?? null])
    if (!this.gate.changed(key) && !force && root.hasChildNodes()) return
    const scroll = root.querySelector('.notilla-project-body')?.scrollTop ?? 0
    root.empty()
    const bar = root.createDiv({ cls: 'notilla-project-bar' })
    const back = bar.createEl('button', { cls: 'notilla-project-back' })
    setIcon(back.createSpan(), 'chevron-left')
    back.createSpan({ text: 'Projekte' })
    back.addEventListener('click', () => void openProjects(this.plugin, false))
    if (!p) {
      root.createDiv({ cls: 'notilla-projects-empty', text: 'Dieses Projekt gibt es nicht mehr.' })
      return
    }
    // @ts-expect-error: Obsidian-intern, aktualisiert den Tab-Titel
    this.leaf.updateHeader?.()
    const tools = bar.createDiv({ cls: 'notilla-projects-tools' })
    viewSwitch(tools, this.view, (v) => void this.plugin.store.update((d) => ({ ...d, settings: { ...d.settings, projectView: v } })))
    const add = tools.createEl('button', { cls: 'mod-cta', text: 'Neue Aufgabe' })
    add.addEventListener('click', () => new QuickTaskModal(this.plugin, this.path).open())
    const note = tools.createEl('button', { text: 'Notiz öffnen' })
    note.addEventListener('click', (ev) => this.openNote(null, Keymap.isModEvent(ev) !== false))

    const body = root.createDiv({ cls: 'notilla-project-body' })
    body.toggleClass('is-kanban', this.view === 'kanban')
    this.head(body, p)
    if (this.view === 'kanban') this.kanban(body, p)
    else this.list(body, p)
    body.scrollTop = scroll
  }

  private head(parent: HTMLElement, p: ProjectEntry): void {
    const color = projectColor(p.color)
    const head = parent.createDiv({ cls: 'notilla-project-head' })
    const row = head.createDiv({ cls: 'notilla-project-titleRow' })
    progressPie(row, p.progress.done, p.progress.total, color)
    row.createEl('h1', { cls: 'notilla-project-title', text: p.name })
    if (p.goal) head.createDiv({ cls: 'notilla-project-goalText', text: p.goal })
    const meta = head.createDiv({ cls: 'notilla-project-meta' })
    // Stand und Frist direkt hier ändern
    const status = meta.createEl('button', { cls: 'notilla-project-metaBtn', text: STATUS_TITLE[p.status], attr: { type: 'button', 'aria-label': 'Stand ändern' } })
    status.addEventListener('click', (ev) => {
      const menu = new Menu()
      for (const s of PROJECT_STATUS) {
        menu.addItem((i) => i.setTitle(STATUS_TITLE[s]).setChecked(s === p.status).onClick(() => {
          if (s !== p.status) void this.writeProject(p, (doc) => setProjectStatusChange(doc, s, today()), 'Der Stand')
        }))
      }
      menu.showAtMouseEvent(ev)
    })
    const due = meta.createEl('button', { cls: `notilla-project-metaBtn${p.due === null ? ' is-empty' : ''}`, attr: { type: 'button', 'aria-label': 'Frist ändern' } })
    due.setText(p.due === null ? 'Frist setzen' : `Frist ${dayLabel(p.due)}`)
    due.addEventListener('click', () => dateMenu(due, p.due, (iso) => void this.writeProject(p, (doc) => setProjectDueChange(doc, iso), 'Die Frist')))
    meta.createSpan({ text: p.noteCount === 1 ? '1 Notiz' : `${p.noteCount} Notizen` })
    meta.createSpan({ text: `${p.progress.done} von ${p.progress.total} erledigt` })
    parent.style.setProperty('--project', color)
  }

  private list(parent: HTMLElement, p: ProjectEntry): void {
    const box = parent.createDiv({ cls: 'notilla-project-list' })
    const visible = p.tasks.filter((t) => t.state !== 'cancelled')
    const open = visible.filter((t) => t.state !== 'done' || this.pending.has(taskId(t)))
    const done = visible.filter((t) => t.state === 'done' && !this.pending.has(taskId(t)))
    if (visible.length === 0) {
      box.createDiv({ cls: 'notilla-projects-empty', text: 'Noch keine Aufgaben. Schreib sie in die Projektnotiz unter „## Aufgaben“.' })
      return
    }
    this.sections(box, open)
    if (done.length === 0) return
    const toggle = box.createEl('button', { cls: 'notilla-project-showDone', text: this.showDone ? 'Erledigte ausblenden' : `${done.length} erledigte Aufgaben zeigen` })
    toggle.addEventListener('click', () => { this.showDone = !this.showDone; this.render(true) })
    if (this.showDone) this.sections(box.createDiv({ cls: 'notilla-project-doneList' }), done)
  }

  private sections(parent: HTMLElement, tasks: readonly Task[]): void {
    const order: (string | null)[] = []
    for (const t of tasks) if (!order.includes(t.section)) order.push(t.section)
    for (const s of order) {
      const group = parent.createDiv({ cls: 'notilla-project-section' })
      if (s !== null) group.createDiv({ cls: 'notilla-project-sectionTitle', text: s })
      for (const t of tasks) if (t.section === s) this.taskRow(group, t, false)
    }
  }

  private taskRow(parent: HTMLElement, t: Task, withSection: boolean): HTMLElement {
    const id = taskId(t)
    const shownDone = t.state === 'done' || this.pending.has(id)
    const row = parent.createDiv({ cls: 'notilla-task-row' })
    row.toggleClass('is-done', shownDone)
    row.toggleClass('is-doing', t.state === 'doing')
    const box = row.createEl('button', { cls: 'notilla-check', attr: { 'aria-label': shownDone ? 'Wieder öffnen' : 'Abhaken', type: 'button' } })
    if (shownDone) setIcon(box, 'check')
    box.addEventListener('click', (ev) => { ev.stopPropagation(); void this.toggle(t) })
    const text = row.createDiv({ cls: 'notilla-task-main' })
    text.createDiv({ cls: 'notilla-task-title', text: t.title })
    if (withSection && t.section !== null) text.createDiv({ cls: 'notilla-task-meta', text: t.section })
    const flags = row.createDiv({ cls: 'notilla-task-flags' })
    const now = today()
    if (t.when !== null && t.state !== 'done') {
      const w = flags.createSpan({ cls: 'notilla-task-when' })
      setIcon(w.createSpan({ cls: 'notilla-task-flag-icon' }), 'star')
      w.createSpan({ text: t.when <= now ? 'Heute' : dayLabel(t.when) })
    }
    if (t.due !== null && t.state !== 'done') {
      const d = flags.createSpan({ cls: `notilla-task-due${t.due < now ? ' is-late' : ''}` })
      setIcon(d.createSpan({ cls: 'notilla-task-flag-icon' }), 'flag')
      d.createSpan({ text: `Frist ${dayLabel(t.due)}` })
    }
    if (t.subtasks.total > 0) flags.createSpan({ cls: 'notilla-task-subs', text: `${t.subtasks.done}/${t.subtasks.total}` })
    row.addEventListener('click', (ev) => {
      if (Keymap.isModEvent(ev) !== false) this.openNote(t, true)
      else new TaskModal(this.plugin, this.path, t).open()
    })
    keyboardRow(row, () => new TaskModal(this.plugin, this.path, t).open())
    row.addEventListener('contextmenu', (ev) => { ev.preventDefault(); this.menu(t).showAtMouseEvent(ev) })
    longPress(row, (x, y) => this.menu(t).showAtPosition({ x, y }))
    return row
  }

  private kanban(parent: HTMLElement, p: ProjectEntry): void {
    const board = parent.createDiv({ cls: 'notilla-board notilla-taskboard' })
    const visible = p.tasks.filter((t) => t.state !== 'cancelled')
    for (const lane of LANES) {
      const items = visible.filter((t) => laneOf(t) === lane.key)
      const col = board.createDiv({ cls: `notilla-lane is-${lane.key}` })
      const head = col.createDiv({ cls: 'notilla-lane-title', text: lane.title })
      head.createSpan({ cls: 'notilla-lane-n', text: String(items.length) })
      const shown = lane.key === 'done' && !this.allDone ? items.slice(-DONE_LIMIT) : items
      for (const t of shown) {
        const row = this.taskRow(col, t, true)
        if (!Platform.isMobile) draggableCard(row, taskId(t))
      }
      if (shown.length < items.length) {
        const more = col.createEl('button', { cls: 'notilla-project-showDone', text: `${items.length - shown.length} weitere zeigen` })
        more.addEventListener('click', () => { this.allDone = true; this.render(true) })
      }
      if (items.length === 0) col.createDiv({ cls: 'notilla-lane-empty', text: Platform.isMobile ? 'Lange auf eine Aufgabe drücken' : 'Hierher ziehen' })
      dropLane(col, (id) => {
        const t = visible.find((x) => taskId(x) === id)
        if (t && laneOf(t) !== lane.key) void this.setState2(t, lane.key)
      })
    }
  }

  private menu(t: Task): Menu {
    const menu = new Menu()
    for (const lane of LANES) {
      if (lane.key === laneOf(t)) continue
      menu.addItem((i) => i.setTitle(`Verschieben nach ${lane.title}`).setIcon('arrow-right').onClick(() => void this.setState2(t, lane.key)))
    }
    menu.addSeparator()
    menu.addItem((i) => i.setTitle('Öffnen').setIcon('square-arrow-out-up-right').onClick(() => new TaskModal(this.plugin, this.path, t).open()))
    menu.addItem((i) => i.setTitle('In der Notiz zeigen').setIcon('file-text').onClick(() => this.openNote(t, false)))
    return menu
  }

  private async toggle(t: Task): Promise<void> {
    if (t.state === 'done') { await this.setState2(t, 'open'); return }
    if (t.recurring) { this.report({ ok: false, reason: 'recurring' }, t); return }
    const id = taskId(t)
    if (this.pending.has(id)) return
    this.pending.add(id)
    this.render(true)
    await new Promise((r) => window.setTimeout(r, 400))
    this.pending.delete(id)
    await this.setState2(t, 'done')
  }

  /** Stand schreiben (Name mit 2, weil ItemView schon setState hat). */
  private async setState2(t: Task, to: Lane): Promise<void> {
    let result: EditResult = { ok: false, reason: 'moved' }
    await this.plugin.projects.write(this.path, (doc) => {
      result = setStateChange(doc, t.line, t.raw, to, today(), t.section)
      return result.ok ? result.change : null
    })
    this.report(result, t)
    this.render(true)
  }

  private report(r: EditResult, t: Task): void {
    if (r.ok || r.reason === 'same') return
    if (r.reason === 'recurring') {
      new Notice('Wiederkehrende Aufgabe: bitte in der Notiz abhaken.')
      this.openNote(t, false)
      return
    }
    new Notice('Die Notiz hat sich geändert, bitte noch einmal.')
  }

  private async writeProject(p: ProjectEntry, make: (doc: string) => Change, what: string): Promise<void> {
    const ok = await this.plugin.projects.write(p.path, make)
    if (!ok) new Notice(`${what} ließ sich nicht ändern.`)
    this.render(true)
  }

  private openNote(t: Task | null, newTab: boolean): void {
    const f = this.app.vault.getAbstractFileByPath(this.path)
    if (!(f instanceof TFile)) return
    const leaf = this.app.workspace.getLeaf(newTab ? 'tab' : false)
    void leaf.openFile(f, t ? { eState: { line: t.line } } : {})
  }
}
