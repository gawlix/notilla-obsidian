// Aufgabe geöffnet (Entwurf F2): links Titel, Beschreibung, Unterpunkte; rechts Projekt, Abschnitt, Wann, Frist, Stand und
// „Steht in …“. Gespeichert wird beim Verlassen eines Feldes; Projekt oder Abschnitt ändern verschiebt den ganzen Block.
import { Menu, Modal, Notice, Platform, setIcon } from 'obsidian'
import {
  addSubtaskChange, moveWithin, readBlock, removeBlockChange, setDescriptionChange, setTitleChange, toggleSubtaskChange,
  type TaskBlockInfo,
} from '../core/tasks/block.ts'
import { findLine, setDateChange, setStateChange, type EditResult } from '../core/tasks/edit.ts'
import type { Task } from '../core/tasks/model.ts'
import { insertedLine, insertTaskChange } from '../core/tasks/quick.ts'
import { applyChange } from '../core/write.ts'
import { today } from '../literature/actions.ts'
import type NotillaPlugin from '../main.ts'
import { dateMenu, dayLabel, ensureInboxNote, isInboxPath, openTaskLine, writeTask } from './task-ui.ts'

const STATES = [['open', 'Offen'], ['doing', 'In Arbeit'], ['done', 'Erledigt']] as const

export class TaskModal extends Modal {
  private readonly plugin: NotillaPlugin
  private path: string
  private task: Task
  private block: TaskBlockInfo | null = null
  /** Laufende und wartende Schreibvorgänge: nichts wird verworfen, alles läuft der Reihe nach. */
  private pending = 0
  private queue: Promise<void> = Promise.resolve()
  private titleField: HTMLTextAreaElement | null = null
  private descField: HTMLTextAreaElement | null = null
  private unsubscribe: (() => void) | null = null
  private closed = false

  constructor(plugin: NotillaPlugin, path: string, task: Task) {
    super(plugin.app)
    this.plugin = plugin
    this.path = path
    this.task = task
  }

  override onOpen(): void {
    this.modalEl.addClass('notilla-taskdlg')
    if (Platform.isPhone) this.modalEl.addClass('is-full')
    // Ändert jemand die Notiz von außen, die Aufgabe neu finden (sonst blieben alte Zeilennummern stehen)
    this.unsubscribe = this.plugin.projects.onChange(() => { if (this.pending === 0) void this.reload(this.task.raw) })
    void this.reload(this.task.raw)
  }

  private projectName(): string | null {
    return this.plugin.projects.get(this.path)?.name ?? null
  }

  private tasksOf(path: string): Task[] {
    if (isInboxPath(this.plugin, path)) return this.plugin.projects.inbox()?.tasks ?? []
    return this.plugin.projects.get(path)?.tasks ?? []
  }

  /** Aufgabe im Speicher wiederfinden: zuerst an ihrer Zeile, sonst die einzige mit diesem Text. */
  private async reload(raw: string, line = this.task.line): Promise<void> {
    const tasks = this.tasksOf(this.path)
    const found = tasks.find((t) => t.line === line && t.raw === raw) ?? (tasks.filter((t) => t.raw === raw).length === 1 ? tasks.find((t) => t.raw === raw) : undefined)
    if (!found) { this.block = null; this.draw(); return }
    this.task = found
    const doc = await this.read()
    this.block = doc === null ? null : readBlock(doc, found.line, found.raw, found.section)
    this.draw()
  }

  /** Nur lesen: löst kein Neueinlesen aus (sonst lüde das Fenster sich selbst endlos neu). */
  private read(): Promise<string | null> {
    return this.plugin.projects.readDoc(this.path)
  }

  /** Feld mit Fokus merken, damit Neuzeichnen keine Eingabe und keinen Cursor verliert. */
  private focused(): { key: string; value: string; start: number; end: number } | null {
    const a = document.activeElement
    if (!(a instanceof HTMLTextAreaElement || a instanceof HTMLInputElement) || !this.contentEl.contains(a)) return null
    const key = a.dataset['field']
    if (key === undefined) return null
    return { key, value: a.value, start: a.selectionStart ?? 0, end: a.selectionEnd ?? 0 }
  }

  private draw(): void {
    if (this.closed) return
    const t = this.task
    const el = this.contentEl
    const scroll = el.querySelector('.notilla-taskdlg-main')?.scrollTop ?? 0
    const keep = this.focused()
    el.empty()
    this.titleField = null
    this.descField = null
    const project = this.projectName()
    const bar = el.createDiv({ cls: 'notilla-taskdlg-bar' })
    const crumb = bar.createSpan({ cls: 'notilla-taskdlg-crumb' })
    setIcon(crumb.createSpan({ cls: 'notilla-quick-chip-icon' }), project === null ? 'inbox' : 'folder')
    crumb.createSpan({ text: project === null ? 'Ohne Projekt' : t.section === null ? project : `${project} / ${t.section}` })
    const tools = bar.createSpan({ cls: 'notilla-taskdlg-tools' })
    const more = tools.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Mehr', type: 'button' } })
    setIcon(more, 'more-horizontal')
    more.addEventListener('click', (ev) => {
      const menu = new Menu()
      menu.addItem((i) => i.setTitle('In der Notiz zeigen').setIcon('file-text').onClick(() => this.jump()))
      menu.showAtMouseEvent(ev)
    })
    const close = tools.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Schließen', type: 'button' } })
    setIcon(close, 'x')
    close.addEventListener('click', () => this.close())

    if (this.block === null) {
      el.createDiv({ cls: 'notilla-taskdlg-gone', text: 'Diese Aufgabe steht nicht mehr so in der Notiz. Schließe das Fenster und öffne sie neu.' })
      return
    }
    const b = this.block
    const body = el.createDiv({ cls: 'notilla-taskdlg-body' })
    const main = body.createDiv({ cls: 'notilla-taskdlg-main' })
    const head = main.createDiv({ cls: 'notilla-taskdlg-head' })
    const check = head.createEl('input', { type: 'checkbox', cls: 'notilla-taskdlg-check', attr: { 'aria-label': 'Erledigt' } })
    check.checked = t.state === 'done'
    check.addEventListener('change', () => void this.edit((t, doc) => setStateChange(doc, t.line, t.raw, check.checked ? 'done' : 'open', today(), t.section)))
    const title = head.createEl('textarea', { cls: 'notilla-taskdlg-title', attr: { rows: '1', 'aria-label': 'Titel', 'data-field': 'title' } })
    this.titleField = title
    title.value = t.title
    title.addEventListener('input', () => autosize(title))
    title.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); title.blur() } })
    title.addEventListener('blur', () => {
      if (!title.isConnected) return
      if (title.value.trim() === '') { title.value = this.task.title; return }
      this.saveTitle(title.value)
    })

    const desc = main.createEl('textarea', { cls: 'notilla-taskdlg-desc', attr: { rows: '2', placeholder: 'Beschreibung', 'aria-label': 'Beschreibung', 'data-field': 'desc' } })
    this.descField = desc
    desc.value = b.description.join('\n')
    desc.addEventListener('input', () => autosize(desc))
    desc.addEventListener('blur', () => {
      if (!desc.isConnected) return
      this.saveDesc(desc.value)
    })

    const subs = main.createDiv({ cls: 'notilla-taskdlg-subs' })
    const done = b.subtasks.filter((s) => s.done).length
    const sh = subs.createDiv({ cls: 'notilla-taskdlg-subhead', text: 'Unterpunkte' })
    if (b.subtasks.length > 0) sh.createSpan({ cls: 'notilla-taskdlg-subn', text: `${done}/${b.subtasks.length}` })
    for (const [i, s] of b.subtasks.entries()) {
      const row = subs.createEl('label', { cls: `notilla-taskdlg-sub${s.done ? ' is-done' : ''}` })
      const cb = row.createEl('input', { type: 'checkbox' })
      cb.checked = s.done
      row.createSpan({ text: s.title })
      // nach Nummer, nicht nach Zeile: eine vorher gespeicherte Beschreibung kann die Zeilen verschieben
      cb.addEventListener('change', () => void this.edit((t, doc) => {
        const line = readBlock(doc, t.line, t.raw, t.section)?.subtasks[i]?.line
        return line === undefined ? { ok: false, reason: 'moved' } : toggleSubtaskChange(doc, t.line, t.raw, line, t.section)
      }))
    }
    const add = subs.createEl('button', { cls: 'notilla-taskdlg-add', attr: { type: 'button' } })
    setIcon(add.createSpan({ cls: 'notilla-quick-chip-icon' }), 'plus')
    add.createSpan({ text: 'Unterpunkt' })
    add.addEventListener('click', () => {
      add.remove()
      const input = subs.createEl('input', { type: 'text', cls: 'notilla-taskdlg-newsub', attr: { placeholder: 'Unterpunkt', 'aria-label': 'Neuer Unterpunkt', 'data-field': 'newsub' } })
      // Enter legt an und lässt das Feld leer für den nächsten Unterpunkt offen; Verlassen legt an und schließt es.
      // Der Text wird vor dem Schreiben geleert, damit ihn das Neuzeichnen nicht zurückholt und Verlassen ihn nicht doppelt anlegt.
      let closed = false
      const commit = (leaving: boolean) => {
        if (closed || !input.isConnected) return
        const value = input.value.trim()
        if (leaving) closed = true
        if (value === '') { if (leaving) this.draw(); return }
        input.value = ''
        void this.edit((t, doc) => addSubtaskChange(doc, t.line, t.raw, value, t.section))
      }
      input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); commit(false) } })
      input.addEventListener('blur', () => commit(true))
      input.focus()
    })

    const side = body.createEl('aside', { cls: 'notilla-taskdlg-side' })
    const field = (label: string): HTMLElement => {
      const f = side.createDiv({ cls: 'notilla-taskdlg-field' })
      f.createSpan({ cls: 'notilla-taskdlg-label', text: label })
      return f.createDiv({ cls: 'notilla-taskdlg-value' })
    }
    const pv = field('Projekt').createEl('button', { cls: 'notilla-taskdlg-pick', attr: { type: 'button' } })
    setIcon(pv.createSpan({ cls: 'notilla-quick-chip-icon' }), project === null ? 'inbox' : 'folder')
    pv.createSpan({ text: project ?? 'Ohne Projekt' })
    pv.addEventListener('click', (ev) => this.projectMenu(ev))
    const sections = this.plugin.projects.get(this.path)?.sections ?? []
    if (project !== null) {
      const sv = field('Abschnitt').createEl('button', { cls: 'notilla-taskdlg-pick', attr: { type: 'button' } })
      sv.createSpan({ text: t.section ?? 'Ohne', cls: t.section === null ? 'is-empty' : '' })
      sv.addEventListener('click', (ev) => {
        const menu = new Menu()
        menu.addItem((i) => i.setTitle('Ohne Abschnitt').setChecked(t.section === null).onClick(() => void this.move(this.path, null)))
        for (const s of sections) menu.addItem((i) => i.setTitle(s).setChecked(t.section === s).onClick(() => void this.move(this.path, s)))
        menu.showAtMouseEvent(ev)
      })
    }
    const dateField = (label: string, kind: 'when' | 'due', icon: string) => {
      const v = field(label).createEl('button', { cls: 'notilla-taskdlg-pick', attr: { type: 'button' } })
      const iso = kind === 'when' ? t.when : t.due
      if (iso !== null) setIcon(v.createSpan({ cls: `notilla-quick-chip-icon is-${kind}` }), icon)
      v.createSpan({ text: iso === null ? 'Keine' : dayLabel(iso), cls: iso === null ? 'is-empty' : '' })
      v.addEventListener('click', () => dateMenu(v, iso, (next) => void this.edit((t, doc) => setDateChange(doc, t.line, t.raw, kind, next, t.section))))
    }
    dateField('Wann', 'when', 'star')
    dateField('Frist', 'due', 'flag')
    const seg = field('Stand').createDiv({ cls: 'notilla-taskdlg-seg', attr: { role: 'group', 'aria-label': 'Stand' } })
    for (const [key, label] of STATES) {
      const on = (t.state === 'cancelled' ? 'open' : t.state) === key
      const btn = seg.createEl('button', { cls: on ? 'is-active' : '', text: label, attr: { type: 'button', 'aria-pressed': String(on) } })
      btn.addEventListener('click', () => { if (!on) void this.edit((t, doc) => setStateChange(doc, t.line, t.raw, key, today(), t.section)) })
    }
    const name = this.path.split('/').pop() ?? this.path
    const src = side.createEl('button', { cls: 'notilla-taskdlg-source', text: `Steht in „${name}“`, attr: { type: 'button' } })
    src.addEventListener('click', () => this.jump())

    if (keep !== null) {
      if (keep.key === 'newsub') add.click()
      const field = el.querySelector<HTMLTextAreaElement | HTMLInputElement>(`[data-field="${keep.key}"]`)
      if (field) {
        field.value = keep.value
        field.focus()
        field.setSelectionRange(keep.start, keep.end)
      }
    }
    window.setTimeout(() => { autosize(title); autosize(desc); main.scrollTop = scroll }, 0)
  }

  private saveTitle(value: string): void {
    if (value.replace(/\s+/gu, ' ').trim() === this.task.title || value.trim() === '') return
    void this.edit((t, doc) => setTitleChange(doc, t.line, t.raw, value, t.section))
  }

  private saveDesc(value: string): void {
    const norm = (v: string) => v.split('\n').map((l) => l.trim()).filter((l) => l !== '').join('\n')
    if (this.block !== null && norm(value) === this.block.description.join('\n')) return
    void this.edit((t, doc) => setDescriptionChange(doc, t.line, t.raw, value, t.section))
  }

  /** Schreibvorgang hinten anstellen; er liest beim Start die dann aktuelle Aufgabe. */
  private run(job: () => Promise<void>): Promise<void> {
    this.pending++
    const next = this.queue.then(job).catch((e: unknown) => {
      new Notice(`Ließ sich nicht speichern: ${e instanceof Error ? e.message : String(e)}`)
    }).finally(() => { this.pending-- })
    this.queue = next
    return next
  }

  private jump(): void {
    this.close()
    openTaskLine(this.app, this.path, this.task.line, false)
  }

  /** Eine Änderung an derselben Aufgabe schreiben; die Kopfzeile bleibt an ihrer (wiedergefundenen) Zeile. */
  private edit(make: (t: Task, doc: string) => EditResult): Promise<void> {
    return this.run(async () => {
      const t = this.task
      let head: string | null = null
      let at: number = t.line
      const ok = await writeTask(this.plugin, this.path, (doc) => {
        const r = make(t, doc)
        if (r.ok) {
          at = findLine(doc, t.line, t.raw, t.section) ?? t.line
          head = applyChange(doc, r.change).split('\n')[at]?.replace(/\r$/, '') ?? null
        }
        return r
      })
      if (ok && head !== null) await this.reload(head, at)
      else await this.reload(t.raw, t.line)
    })
  }

  private projectMenu(ev: MouseEvent): void {
    const menu = new Menu()
    const current = this.projectName()
    menu.addItem((i) => i.setTitle('Ohne Projekt').setIcon('inbox').setChecked(current === null).onClick(() => void this.moveToInbox()))
    for (const p of this.plugin.projects.all()) {
      if ((p.status === 'fertig' || p.status === 'archiv') && p.name !== current) continue
      menu.addItem((i) => i.setTitle(p.name).setIcon('folder').setChecked(current === p.name)
        .onClick(() => { if (p.path.normalize('NFC') !== this.path.normalize('NFC')) void this.move(p.path, null) }))
    }
    menu.showAtMouseEvent(ev)
  }

  private async moveToInbox(): Promise<void> {
    if (isInboxPath(this.plugin, this.path)) return
    try {
      await this.move(await ensureInboxNote(this.plugin), null)
    } catch (e) {
      new Notice(`Die Eingangsnotiz ließ sich nicht anlegen: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  /** Ganzen Block (mit Beschreibung und Unterpunkten) in eine andere Notiz oder einen anderen Abschnitt verschieben. */
  private move(target: string, section: string | null): Promise<void> {
    return this.run(async () => {
      const t = this.task
      const inbox = isInboxPath(this.plugin, target)
      if (target.normalize('NFC') === this.path.normalize('NFC')) {
        if (section === t.section) return
        let line: number | null = null
        const ok = await writeTask(this.plugin, this.path, (doc) => {
          const r = moveWithin(doc, t.line, t.raw, section, inbox, t.section)
          line = r.line
          return r.result
        })
        if (ok && line !== null) await this.reload(t.raw, line)
        return
      }
      // 1. Block lesen, 2. im Ziel einfügen, 3. erst dann an der alten Stelle entfernen (nie verlieren, höchstens doppelt)
      const source = await this.read()
      const block = source === null ? null : removeBlockChange(source, t.line, t.raw, t.section)?.block ?? null
      if (block === null) { new Notice('Die Notiz hat sich geändert, bitte noch einmal.'); await this.reload(t.raw); return }
      let line: number | null = null
      const added = await this.plugin.projects.write(target, (doc) => {
        const c = insertTaskChange(doc, block, section, inbox)
        line = insertedLine(doc, c, block)
        return c
      })
      if (!added || line === null) { new Notice('Die Aufgabe ließ sich nicht verschieben.'); return }
      let removed = false
      await this.plugin.projects.write(this.path, (doc) => {
        const r = removeBlockChange(doc, t.line, t.raw, t.section)
        removed = r !== null && r.block === block
        return removed && r !== null ? r.change : null
      })
      if (!removed) new Notice('Die Aufgabe steht jetzt im neuen Projekt, die alte Zeile hat sich geändert und blieb stehen.')
      this.path = target
      await this.reload(t.raw, line)
    })
  }

  override onClose(): void {
    // Esc, × oder Wischen am iPhone: was noch im Feld steht, trotzdem speichern
    if (this.titleField !== null && this.titleField.value.trim() !== '') this.saveTitle(this.titleField.value)
    if (this.descField !== null) this.saveDesc(this.descField.value)
    this.closed = true
    this.unsubscribe?.()
    this.contentEl.empty()
  }
}

function autosize(t: HTMLTextAreaElement): void {
  t.style.height = 'auto'
  t.style.height = `${t.scrollHeight}px`
}
