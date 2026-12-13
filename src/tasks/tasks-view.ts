// Seite „Aufgaben“ mit Leiste wie Things (Entwurf M1–M4): Eingang, Heute, Geplant, Jederzeit, Logbuch und die aktiven
// Projekte mit offenen Aufgaben. Am iPhone ist die Leiste die Startseite.
import { keyboardRow } from '../views/menu-util.ts'
import { ItemView, Keymap, Notice, Platform, setIcon, TFile, type ViewStateResult, type WorkspaceLeaf } from 'obsidian'
import { BusySet } from '../core/busy.ts'
import { RenderGate } from '../core/render-gate.ts'
import { setDateChange, setStateChange, type EditResult } from '../core/tasks/edit.ts'
import { buildLists, dayHeading, lateLabel, type DayGroup, type ListId, type Lists, type Row } from '../core/tasks/overview.ts'
import { today } from '../literature/actions.ts'
import type NotillaPlugin from '../main.ts'
import { openProject } from '../projects/open.ts'
import { progressRing, projectColor } from '../projects/ring.ts'
import { VIEW_TASKS } from './open.ts'
import { QuickTaskModal } from './quick-modal.ts'
import { dayLabel } from './task-ui.ts'
import { TaskModal } from './task-modal.ts'

/** So viele Zeilen je Projekt unter Jederzeit, dann „N weitere“. */
const GROUP_LIMIT = 5
/** So viele Tage zeigt das Logbuch auf einmal. */
const LOG_STEP = 14
const rowId = (r: Row) => `${r.path}\u0000${r.task.line}\u0000${r.task.raw}`
/** Für den Zeichnen-Schlüssel: auch Projektname, Farbe und Unterpunkte, die man in der Zeile sieht. */
const rowKey = (r: Row) => [rowId(r), r.project?.name, r.project?.color, r.task.subtasks.done, r.task.subtasks.total]

interface ListMeta { id: ListId; title: string; icon: string }
const LISTS: readonly ListMeta[] = [
  { id: 'eingang', title: 'Eingang', icon: 'inbox' },
  { id: 'heute', title: 'Heute', icon: 'star' },
  { id: 'geplant', title: 'Geplant', icon: 'calendar' },
  { id: 'jederzeit', title: 'Jederzeit', icon: 'layers' },
  { id: 'logbuch', title: 'Logbuch', icon: 'book-check' },
]
const TODAY_META: ListMeta = { id: 'heute', title: 'Heute', icon: 'star' }
const isListId = (v: unknown): v is ListId => LISTS.some((l) => l.id === v)

export class TasksView extends ItemView {
  private readonly plugin: NotillaPlugin
  private readonly gate = new RenderGate()
  /** Gewählte Liste; am iPhone heißt null: Startseite mit allen Listen. */
  private list: ListId | null = Platform.isPhone ? null : 'heute'
  private sideHidden = false
  private logDays = LOG_STEP
  /** Nach einem Listenwechsel oben anfangen und den Fokus auf die gewählte Liste setzen. */
  private switched = false
  private readonly expanded = new Set<string>()
  /** Gerade abgehakt oder wieder geöffnet (Haken sichtbar bzw. weg, bis geschrieben ist). */
  private readonly pending = new Set<string>()
  /** Zeilen, an denen gerade geschrieben wird: weitere Klicks warten nicht, sie fallen weg. */
  private readonly busy = new BusySet()

  constructor(leaf: WorkspaceLeaf, plugin: NotillaPlugin) {
    super(leaf)
    this.plugin = plugin
  }

  getViewType(): string { return VIEW_TASKS }
  getDisplayText(): string { return 'Aufgaben' }
  override getIcon(): string { return 'square-check' }

  override getState(): Record<string, unknown> { return { list: this.list, sideHidden: this.sideHidden } }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const s = typeof state === 'object' && state !== null ? (state as Record<string, unknown>) : {}
    if (isListId(s['list']) && !Platform.isPhone) this.list = s['list']
    if (typeof s['sideHidden'] === 'boolean') this.sideHidden = s['sideHidden']
    this.render(true)
    await super.setState(state, result)
  }

  override async onOpen(): Promise<void> {
    this.contentEl.addClass('notilla-tasks-page')
    this.registerDomEvent(this.contentEl, 'pointerdown', () => this.gate.press())
    this.registerDomEvent(window, 'pointerup', () => this.gate.release())
    this.registerDomEvent(window, 'pointercancel', () => this.gate.release())
    this.register(this.plugin.projects.onChange(() => this.render(false)))
    // Um Mitternacht wird aus „morgen“ „heute“: einmal pro Minute prüfen, gezeichnet wird nur bei neuem Tag.
    this.registerInterval(window.setInterval(() => this.render(false), 60_000))
    await this.plugin.projects.ensure()
    this.render(true)
  }

  private render(force: boolean): void {
    this.gate.run(() => this.draw(force))
  }

  private select(list: ListId | null): void {
    this.list = list
    this.logDays = LOG_STEP
    this.switched = true
    this.app.workspace.requestSaveLayout()
    this.render(true)
  }

  private draw(force: boolean): void {
    const root = this.contentEl
    const now = today()
    const l = buildLists(this.plugin.projects.all(), this.plugin.projects.inbox(), now)
    const ids = (rows: readonly Row[]) => rows.map(rowKey)
    const days = (gs: readonly DayGroup[]) => gs.map((g) => [g.day, ids(g.rows)])
    const key = JSON.stringify([now, this.list, this.sideHidden, this.logDays, [...this.expanded], [...this.pending],
      ids(l.inbox), ids(l.today), days(l.planned), days(l.logbook), l.anytime.map((g) => [g.path, g.name, g.color, ids(g.rows)]),
      l.projects])
    if (!this.gate.changed(key) && !force && root.hasChildNodes()) return
    const scroll = this.switched ? 0 : root.querySelector('.notilla-tasks-body')?.scrollTop ?? 0
    const refocus = this.switched
    this.switched = false
    root.empty()

    // Am iPhone entweder die Startseite (Leiste) oder eine Liste
    if (Platform.isPhone && this.list === null) {
      const start = root.createDiv({ cls: 'notilla-tasks-body notilla-tasks-start' })
      const head = start.createDiv({ cls: 'notilla-tasks-head' })
      head.createEl('h1', { cls: 'notilla-projects-title', text: 'Aufgaben' })
      this.newButton(head)
      this.side(start.createEl('nav', { attr: { 'aria-label': 'Listen' } }), l)
      start.scrollTop = scroll
      return
    }
    if (!Platform.isPhone && !this.sideHidden) this.side(root.createEl('nav', { cls: 'notilla-tasks-side', attr: { 'aria-label': 'Listen' } }), l)

    const list = this.list ?? 'heute'
    const meta = LISTS.find((x) => x.id === list) ?? TODAY_META
    const body = root.createDiv({ cls: 'notilla-tasks-body' })
    const col = body.createDiv({ cls: 'notilla-tasks-col' })
    const head = col.createDiv({ cls: 'notilla-tasks-head' })
    if (Platform.isPhone) {
      const back = head.createEl('button', { cls: 'notilla-tasks-back', attr: { type: 'button', 'aria-label': 'Zurück zu den Listen' } })
      setIcon(back.createSpan({ cls: 'notilla-quick-chip-icon' }), 'chevron-left')
      back.createSpan({ text: 'Listen' })
      back.addEventListener('click', () => this.select(null))
    } else {
      const toggle = head.createEl('button', {
        cls: 'clickable-icon notilla-tasks-toggle',
        attr: { type: 'button', 'aria-label': this.sideHidden ? 'Leiste zeigen' : 'Leiste ausblenden' },
      })
      setIcon(toggle, this.sideHidden ? 'panel-left-open' : 'panel-left-close')
      toggle.addEventListener('click', () => {
        this.sideHidden = !this.sideHidden
        this.app.workspace.requestSaveLayout()
        this.render(true)
        this.contentEl.querySelector<HTMLElement>('.notilla-tasks-toggle')?.focus({ preventScroll: true })
      })
    }
    const h1 = head.createEl('h1', { cls: `notilla-projects-title notilla-tasks-title is-${list}` })
    setIcon(h1.createSpan({ cls: 'notilla-tasks-icon' }), meta.icon)
    h1.createSpan({ text: meta.title })
    head.createDiv({ cls: 'notilla-projects-count', text: this.subtitle(list) })
    if (list !== 'logbuch') this.newButton(head)

    switch (list) {
      case 'eingang': this.flat(col, l.inbox, 'Der Eingang ist leer. Neue Aufgaben ohne Projekt landen hier.', false); break
      case 'heute': this.flat(col, l.today, 'Nichts für heute. Mit dem Stern holst du Aufgaben hierher.', true); break
      case 'geplant': this.days(col, l.planned, now, 'Nichts geplant. Gib einer Aufgabe ein Wann oder eine Frist.', false, false); break
      case 'jederzeit': this.anytime(col, l); break
      case 'logbuch': this.days(col, l.logbook.slice(0, this.logDays), now, 'Noch nichts erledigt.', true, l.logbook.length > this.logDays); break
    }
    body.scrollTop = scroll
    if (refocus) root.querySelector<HTMLElement>('.notilla-tasks-item.is-active')?.focus({ preventScroll: true })
  }

  private subtitle(list: ListId): string {
    switch (list) {
      case 'eingang': return 'Aufgaben ohne Projekt'
      case 'heute': return new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
      case 'geplant': return 'Alles mit Wann oder Frist'
      case 'jederzeit': return 'Offene Aufgaben ohne Datum'
      case 'logbuch': return 'Alles Erledigte, nach Tag'
    }
  }

  private newButton(parent: HTMLElement): void {
    const add = parent.createEl('button', { cls: 'mod-cta notilla-tasks-new', attr: { type: 'button' } })
    setIcon(add.createSpan({ cls: 'notilla-quick-chip-icon' }), 'plus')
    add.createSpan({ text: 'Neue Aufgabe' })
    add.addEventListener('click', () => new QuickTaskModal(this.plugin).open())
  }

  /** Die Leiste: Listen mit Zahl, darunter aktive Projekte mit offenen Aufgaben. */
  private side(parent: HTMLElement, l: Lists): void {
    const lists = parent.createDiv({ cls: 'notilla-tasks-lists' })
    for (const x of LISTS) {
      if (x.id === 'heute' || x.id === 'logbuch') lists.createDiv({ cls: 'notilla-tasks-gap' })
      const on = this.list === x.id
      const b = lists.createEl('button', { cls: `notilla-tasks-item is-${x.id}`, attr: { type: 'button' } })
      if (on) b.setAttr('aria-current', 'page')
      b.toggleClass('is-active', on)
      setIcon(b.createSpan({ cls: 'notilla-tasks-icon' }), x.icon)
      b.createSpan({ cls: 'notilla-tasks-name', text: x.title })
      if (x.id !== 'logbuch') {
        const n = l.counts[x.id]
        if (n > 0) b.createSpan({ cls: 'notilla-tasks-n', text: String(n) })
      }
      b.addEventListener('click', () => this.select(x.id))
    }
    if (l.projects.length === 0) return
    parent.createDiv({ cls: 'notilla-projects-label notilla-tasks-sideLabel', text: 'Projekte' })
    const box = parent.createDiv({ cls: 'notilla-tasks-lists' })
    for (const p of l.projects) {
      const b = box.createEl('button', { cls: 'notilla-tasks-item', attr: { type: 'button' } })
      progressRing(b.createSpan({ cls: 'notilla-tasks-icon' }), p.done, p.total, projectColor(p.color), 16)
      b.createSpan({ cls: 'notilla-tasks-name', text: p.name })
      b.createSpan({ cls: 'notilla-tasks-n', text: String(p.open) })
      b.addEventListener('click', (ev) => void openProject(this.plugin, p.path, Keymap.isModEvent(ev) !== false))
    }
  }

  private flat(col: HTMLElement, rows: readonly Row[], empty: string, inToday: boolean): void {
    const box = col.createDiv({ cls: 'notilla-open-group' })
    if (rows.length === 0) box.createDiv({ cls: 'notilla-projects-empty', text: empty })
    for (const r of rows) this.row(box, r, { inToday, showProject: true })
  }

  private days(col: HTMLElement, groups: readonly DayGroup[], now: string, empty: string, log: boolean, more: boolean): void {
    if (groups.length === 0) col.createDiv({ cls: 'notilla-projects-empty', text: empty })
    for (const g of groups) {
      const box = col.createDiv({ cls: 'notilla-open-group' })
      const h = box.createDiv({ cls: 'notilla-day-head' })
      h.createSpan({ cls: 'notilla-day-title', text: g.day === null ? 'Ohne Datum' : dayHeading(g.day, now) })
      h.createSpan({ cls: 'notilla-lane-n', text: String(g.rows.length) })
      for (const r of g.rows) this.row(box, r, { inToday: false, showProject: true, done: log, hideWhen: !log && r.task.when === g.day })
    }
    if (more) {
      const b = col.createEl('button', { cls: 'notilla-project-showDone', text: 'Ältere zeigen' })
      b.addEventListener('click', () => { this.logDays += LOG_STEP; this.render(true) })
    }
  }

  private anytime(col: HTMLElement, l: Lists): void {
    if (l.anytime.length === 0) col.createDiv({ cls: 'notilla-projects-empty', text: 'Keine offenen Aufgaben.' })
    for (const g of l.anytime) {
      const box = col.createDiv({ cls: 'notilla-open-group' })
      box.style.setProperty('--project', projectColor(g.color))
      const title = box.createEl('button', { cls: 'notilla-open-title', text: g.name })
      title.createSpan({ cls: 'notilla-lane-n', text: String(g.rows.length) })
      title.addEventListener('click', (ev) => void openProject(this.plugin, g.path, Keymap.isModEvent(ev) !== false))
      const all = this.expanded.has(g.path)
      for (const r of all ? g.rows : g.rows.slice(0, GROUP_LIMIT)) this.row(box, r, { inToday: false, showProject: false })
      if (!all && g.rows.length > GROUP_LIMIT) {
        const more = box.createEl('button', { cls: 'notilla-project-showDone', text: `${g.rows.length - GROUP_LIMIT} weitere` })
        more.addEventListener('click', () => { this.expanded.add(g.path); this.render(true) })
      }
    }
  }

  private row(parent: HTMLElement, r: Row, o: { inToday: boolean; showProject: boolean; done?: boolean; hideWhen?: boolean }): void {
    const t = r.task
    const id = rowId(r)
    const now = today()
    const log = o.done === true
    const checked = log ? !this.pending.has(id) : this.pending.has(id)
    const row = parent.createDiv({ cls: 'notilla-task-row' })
    if (r.project) row.style.setProperty('--project', projectColor(r.project.color))
    row.toggleClass('is-done', checked)
    row.toggleClass('is-doing', t.state === 'doing')
    const box = row.createEl('button', { cls: 'notilla-check', attr: { 'aria-label': log ? 'Wieder öffnen' : 'Abhaken', type: 'button' } })
    if (checked) setIcon(box, 'check')
    box.addEventListener('click', (ev) => { ev.stopPropagation(); void this.toggle(r, log) })
    const main = row.createDiv({ cls: 'notilla-task-main' })
    main.createDiv({ cls: 'notilla-task-title', text: t.title })
    const flags = row.createDiv({ cls: 'notilla-task-flags' })
    if (!log) {
      // Wann (nicht unter Heute und nicht, wenn die Tagesüberschrift es schon sagt) und Frist, wenn gesetzt
      if (!o.inToday && o.hideWhen !== true && t.when !== null) {
        const w = flags.createSpan({ cls: 'notilla-task-when' })
        setIcon(w.createSpan({ cls: 'notilla-task-flag-icon' }), 'star')
        w.createSpan({ text: dayLabel(t.when) })
      }
      if (t.due !== null) {
        const d = flags.createSpan({ cls: `notilla-task-due${t.due < now ? ' is-late' : ''}` })
        setIcon(d.createSpan({ cls: 'notilla-task-flag-icon' }), 'flag')
        d.createSpan({ text: `Frist ${dayLabel(t.due)}` })
      }
      const starred = t.when !== null && t.when <= now
      const star = flags.createEl('button', {
        cls: `notilla-star${starred ? ' is-on' : ''}${Platform.isMobile ? ' is-visible' : ''}`,
        attr: { 'aria-label': starred ? 'Nicht mehr heute' : 'Für heute', type: 'button' },
      })
      setIcon(star, 'star')
      star.addEventListener('click', (ev) => {
        ev.stopPropagation()
        void this.busy.run(id, () => this.write(r, (doc) => setDateChange(doc, t.line, t.raw, 'when', starred ? null : today(), t.section)))
      })
    }
    if (o.showProject && r.project) {
      const p = flags.createSpan({ cls: 'notilla-task-project' })
      p.createSpan({ cls: 'notilla-project-dot' }).style.setProperty('background', projectColor(r.project.color))
      p.createSpan({ text: r.project.name })
    }
    const late = o.inToday ? lateLabel(r.lateDays) : null
    if (late) flags.createSpan({ cls: 'notilla-task-due is-late', text: late })
    if (t.subtasks.total > 0) flags.createSpan({ cls: 'notilla-task-subs', text: `${t.subtasks.done}/${t.subtasks.total}` })
    // Klick öffnet die Aufgabe (F2), ⌘-Klick die Zeile in der Notiz in neuem Tab
    row.addEventListener('click', (ev) => {
      if (Keymap.isModEvent(ev) !== false) this.openAt(r, true)
      else new TaskModal(this.plugin, r.path, r.task).open()
    })
    keyboardRow(row, () => new TaskModal(this.plugin, r.path, r.task).open())
  }

  /** Abhaken oder (im Logbuch) wieder öffnen; der Haken wechselt sofort, geschrieben wird kurz danach. */
  private async toggle(r: Row, reopen: boolean): Promise<void> {
    const t = r.task
    if (!reopen && t.recurring) { this.report({ ok: false, reason: 'recurring' }, r); return }
    const id = rowId(r)
    await this.busy.run(id, async () => {
      this.pending.add(id)
      this.render(true)
      try {
        await new Promise((res) => window.setTimeout(res, 400))
        await this.write(r, (doc) => setStateChange(doc, t.line, t.raw, reopen ? 'open' : 'done', today(), t.section))
      } finally {
        this.pending.delete(id)
        this.render(true)
      }
    })
  }

  private async write(r: Row, make: (doc: string) => EditResult): Promise<void> {
    let result: EditResult = { ok: false, reason: 'moved' }
    const found = await this.plugin.projects.write(r.path, (doc) => {
      result = make(doc)
      return result.ok ? result.change : null
    })
    if (!found && this.app.vault.getAbstractFileByPath(r.path) === null) new Notice('Die Notiz gibt es nicht mehr.')
    else this.report(result, r)
    this.render(true)
  }

  private report(res: EditResult, r: Row): void {
    if (res.ok || res.reason === 'same') return
    if (res.reason === 'recurring') {
      new Notice('Wiederkehrende Aufgabe: bitte in der Notiz abhaken.')
      this.openAt(r, false)
      return
    }
    new Notice('Die Notiz hat sich geändert, bitte noch einmal.')
  }

  private openAt(r: Row, newTab: boolean): void {
    const f = this.app.vault.getAbstractFileByPath(r.path)
    if (!(f instanceof TFile)) return
    void this.app.workspace.getLeaf(newTab ? 'tab' : false).openFile(f, { eState: { line: r.task.line } })
  }
}
