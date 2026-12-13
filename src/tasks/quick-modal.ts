// Schnelleingabe (Entwurf F1): Titel mit Erkennung beim Tippen (heute, bis freitag, #Projekt, /Abschnitt), darunter
// Beschreibung, Knöpfe Heute · Frist · Unterpunkte · ⋯, unten Projektwahl, Abbrechen und „Aufgabe anlegen“.
import { Menu, Modal, Notice, Platform, setIcon } from 'obsidian'
import { insertTaskChange, parseQuick, taskBlock, type Quick, type QuickProject } from '../core/tasks/quick.ts'
import { today } from '../literature/actions.ts'
import type NotillaPlugin from '../main.ts'
import type { ProjectEntry } from '../services/project-store.ts'
import { dateMenu, dayLabel, ensureInboxNote } from './task-ui.ts'

interface Suggest { sigil: '#' | '/'; start: number; items: string[]; index: number }

export class QuickTaskModal extends Modal {
  private readonly plugin: NotillaPlugin
  private picked: string | null
  private pickedSection: string | null = null
  private when: string | null = null
  private due: string | null = null
  private state: 'open' | 'doing' = 'open'
  private readonly dismissed: string[] = []
  private subtasks: string[] = []
  private showSubs = false
  private suggest: Suggest | null = null
  private parsed: Quick = { hits: [], title: '', when: null, due: null, project: null, section: null }
  private saving = false

  private title!: HTMLTextAreaElement
  private mirror!: HTMLElement
  private desc!: HTMLTextAreaElement
  private chips!: HTMLElement
  private subsBox!: HTMLElement
  private list!: HTMLElement
  private where!: HTMLButtonElement

  /** `project`: Pfad der Hauptnotiz, die vorgewählt ist (Knopf auf der Projektseite). */
  constructor(plugin: NotillaPlugin, project: string | null = null) {
    super(plugin.app)
    this.plugin = plugin
    this.picked = project === null ? null : plugin.projects.get(project)?.name ?? null
  }

  private projects(): ProjectEntry[] {
    return this.plugin.projects.all().filter((p) => (p.status !== 'fertig' && p.status !== 'archiv') || p.name === this.picked)
  }

  private quickProjects(): QuickProject[] {
    return this.projects().map((p) => ({ name: p.name, sections: p.sections }))
  }

  override onOpen(): void {
    void this.plugin.projects.ensure().then(() => { if (this.contentEl.isConnected) this.update() })
    this.modalEl.addClass('notilla-quick')
    if (Platform.isPhone) this.modalEl.addClass('is-full')
    const el = this.contentEl
    const top = el.createDiv({ cls: 'notilla-quick-top' })
    const field = top.createDiv({ cls: 'notilla-quick-field' })
    this.mirror = field.createDiv({ cls: 'notilla-quick-mirror', attr: { 'aria-hidden': 'true' } })
    this.title = field.createEl('textarea', { cls: 'notilla-quick-title', attr: { rows: '1', placeholder: 'Neue Aufgabe', 'aria-label': 'Titel', spellcheck: 'true' } })
    this.list = top.createDiv({ cls: 'notilla-quick-suggest', attr: { role: 'listbox' } })
    this.desc = top.createEl('textarea', { cls: 'notilla-quick-desc', attr: { rows: '1', placeholder: 'Beschreibung', 'aria-label': 'Beschreibung' } })
    this.subsBox = top.createDiv({ cls: 'notilla-quick-subs' })
    this.chips = el.createDiv({ cls: 'notilla-quick-chips' })
    el.createDiv({ cls: 'notilla-quick-hint', text: 'Tippe einfach weiter: heute, morgen, freitag, 12.12., bis freitag, #Projekt, /Abschnitt' })
    const foot = el.createDiv({ cls: 'notilla-quick-foot' })
    this.where = foot.createEl('button', { cls: 'notilla-quick-where', attr: { type: 'button' } })
    this.where.addEventListener('click', () => this.whereMenu())
    const right = foot.createDiv({ cls: 'notilla-quick-actions' })
    right.createEl('button', { text: 'Abbrechen', attr: { type: 'button' } }).addEventListener('click', () => this.close())
    right.createEl('button', { cls: 'mod-cta', text: 'Aufgabe anlegen', attr: { type: 'button' } }).addEventListener('click', () => void this.save())

    this.title.addEventListener('input', () => { this.update(); this.updateSuggest() })
    this.title.addEventListener('scroll', () => { this.mirror.scrollTop = this.title.scrollTop })
    this.title.addEventListener('click', () => { this.dismissAtCaret(); this.updateSuggest() })
    this.title.addEventListener('keydown', (ev) => this.titleKey(ev))
    this.desc.addEventListener('input', () => autosize(this.desc))
    // Am iPhone fehlt Shift-Enter: dort macht Enter in der Beschreibung eine neue Zeile, angelegt wird mit dem Knopf
    this.desc.addEventListener('keydown', (ev) => {
      if (Platform.isMobile) return
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); void this.save() }
    })
    // Esc schließt zuerst die Vorschlagsliste, dann das Fenster
    this.scope.register([], 'Escape', () => {
      if (this.suggest !== null) { this.closeSuggest(); return false }
      this.close()
      return false
    })
    this.update()
    window.setTimeout(() => this.title.focus(), 0)
  }

  /** Titel neu lesen, Markierung, Knöpfe und Projektwahl zeichnen. */
  private update(): void {
    if (!this.title) return
    this.parsed = parseQuick(this.title.value, today(), this.quickProjects(), this.dismissed, this.picked)
    this.drawMirror()
    autosize(this.title)
    this.drawChips()
    this.drawWhere()
  }

  private drawMirror(): void {
    const text = this.title.value
    this.mirror.empty()
    let at = 0
    for (const h of this.parsed.hits) {
      this.mirror.appendText(text.slice(at, h.from))
      this.mirror.createSpan({ cls: `notilla-quick-hit is-${h.kind}`, text: text.slice(h.from, h.to) })
      at = h.to
    }
    this.mirror.appendText(text.slice(at) + '​')
  }

  private effWhen(): string | null { return this.parsed.when ?? this.when }
  private effDue(): string | null { return this.parsed.due ?? this.due }
  private effSection(): string | null {
    if (this.parsed.section !== null) return this.parsed.section
    const p = this.projects().find((x) => x.name === this.parsed.project)
    return p !== undefined && this.pickedSection !== null && p.sections.includes(this.pickedSection) ? this.pickedSection : null
  }

  /** Erkanntes Wort einer Art zurücknehmen (wenn ein Knopf den Wert neu setzt). */
  private dismissKind(kind: 'when' | 'due' | 'project' | 'section'): void {
    for (const h of this.parsed.hits) if (h.kind === kind) this.dismissed.push(h.key)
  }

  private dismissAtCaret(): void {
    const a = this.title.selectionStart
    if (a !== this.title.selectionEnd) return
    const hit = this.parsed.hits.find((h) => h.from < a && a < h.to)
    if (!hit) return
    this.dismissed.push(hit.key)
    this.update()
  }

  private drawChips(): void {
    const c = this.chips
    c.empty()
    const when = this.effWhen()
    const today0 = today()
    const heute = this.chip(c, when === null ? 'Heute' : dayLabel(when), 'star', when !== null)
    heute.addClass('is-when')
    // ohne Wann: ein Klick heißt heute; sonst Menü zum Ändern oder Entfernen (geht auch am iPhone)
    heute.addEventListener('click', () => {
      const set = (iso: string | null) => { this.dismissKind('when'); this.when = iso; this.update() }
      if (when === null) set(today0)
      else dateMenu(heute, when, set)
    })
    const due = this.effDue()
    const frist = this.chip(c, due === null ? 'Frist' : `Frist ${dayLabel(due)}`, 'flag', due !== null)
    frist.addEventListener('click', () => dateMenu(frist, due, (iso) => { this.dismissKind('due'); this.due = iso; this.update() }))
    const n = this.subtasks.filter((s) => s.trim() !== '').length
    const subs = this.chip(c, n > 0 ? `Unterpunkte ${n}` : 'Unterpunkte', 'list-checks', this.showSubs)
    subs.addEventListener('click', () => {
      this.showSubs = true
      if (this.subtasks.length === 0) this.subtasks.push('')
      this.drawSubs(this.subtasks.length - 1)
      this.drawChips()
    })
    const more = this.chip(c, this.state === 'doing' ? 'In Arbeit' : '', 'more-horizontal', this.state === 'doing')
    more.setAttr('aria-label', 'Stand')
    more.addEventListener('click', () => {
      const menu = new Menu()
      menu.addItem((i) => i.setTitle('Offen').setChecked(this.state === 'open').onClick(() => { this.state = 'open'; this.drawChips() }))
      menu.addItem((i) => i.setTitle('In Arbeit').setChecked(this.state === 'doing').onClick(() => { this.state = 'doing'; this.drawChips() }))
      const r = more.getBoundingClientRect()
      menu.showAtPosition({ x: r.left, y: r.bottom + 4 })
    })
  }

  private chip(parent: HTMLElement, text: string, icon: string, on: boolean): HTMLButtonElement {
    const b = parent.createEl('button', { cls: `notilla-quick-chip${on ? ' is-on' : ''}`, attr: { type: 'button' } })
    setIcon(b.createSpan({ cls: 'notilla-quick-chip-icon' }), icon)
    if (text !== '') b.createSpan({ text })
    return b
  }

  private drawSubs(focus: number | null): void {
    const box = this.subsBox
    box.empty()
    if (!this.showSubs) return
    this.subtasks.forEach((s, i) => {
      const row = box.createDiv({ cls: 'notilla-quick-sub' })
      row.createSpan({ cls: 'notilla-quick-sub-box' })
      const input = row.createEl('input', { type: 'text', value: s, attr: { placeholder: 'Unterpunkt', 'aria-label': `Unterpunkt ${i + 1}` } })
      input.addEventListener('input', () => { this.subtasks[i] = input.value; this.drawChips() })
      input.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter' || ev.isComposing) return
        ev.preventDefault()
        if (input.value.trim() === '') { void this.save(); return }
        this.subtasks.splice(i + 1, 0, '')
        this.drawSubs(i + 1)
      })
      if (focus === i) window.setTimeout(() => input.focus(), 0)
    })
  }

  private drawWhere(): void {
    const b = this.where
    b.empty()
    setIcon(b.createSpan({ cls: 'notilla-quick-chip-icon' }), this.parsed.project === null ? 'inbox' : 'folder')
    const section = this.effSection()
    b.createSpan({ text: this.parsed.project === null ? 'Ohne Projekt' : section === null ? this.parsed.project : `${this.parsed.project} / ${section}` })
    setIcon(b.createSpan({ cls: 'notilla-quick-chevron' }), 'chevron-down')
  }

  private whereMenu(): void {
    const menu = new Menu()
    const current = this.parsed.project
    menu.addItem((i) => i.setTitle('Ohne Projekt').setIcon('inbox').setChecked(current === null).onClick(() => {
      this.dismissKind('project'); this.dismissKind('section'); this.picked = null; this.pickedSection = null; this.update()
    }))
    for (const p of this.projects()) {
      menu.addItem((i) => i.setTitle(p.name).setIcon('folder').setChecked(current === p.name).onClick(() => {
        this.dismissKind('project'); this.dismissKind('section'); this.picked = p.name; this.pickedSection = null; this.update()
      }))
    }
    const sections = this.projects().find((p) => p.name === current)?.sections ?? []
    if (sections.length > 0) {
      menu.addSeparator()
      const sec = this.effSection()
      menu.addItem((i) => i.setTitle('Ohne Abschnitt').setChecked(sec === null).onClick(() => {
        this.dismissKind('section'); this.pickedSection = null; this.update()
      }))
      for (const s of sections) {
        menu.addItem((i) => i.setTitle(`Abschnitt: ${s}`).setChecked(sec === s).onClick(() => {
          this.dismissKind('section'); this.pickedSection = s; this.update()
        }))
      }
    }
    const r = this.where.getBoundingClientRect()
    menu.showAtPosition({ x: r.left, y: r.bottom + 4 })
  }

  // ---------- #Projekt und /Abschnitt: Liste beim Tippen ----------

  private updateSuggest(): void {
    const caret = this.title.selectionStart
    const before = this.title.value.slice(0, caret)
    const m = /(?:^|\s)([#/])([^#/\n]*)$/u.exec(before)
    if (!m || caret !== this.title.selectionEnd) { this.closeSuggest(); return }
    const sigil = m[1] as '#' | '/'
    const query = (m[2] ?? '').toLocaleLowerCase('de')
    const names = sigil === '#'
      ? this.projects().map((p) => p.name)
      : this.projects().find((p) => p.name === this.parsed.project)?.sections ?? []
    const items = names.filter((n) => n.toLocaleLowerCase('de').startsWith(query) && n.toLocaleLowerCase('de') !== query).slice(0, 8)
    if (items.length === 0) { this.closeSuggest(); return }
    const start = caret - (m[2] ?? '').length - 1
    const index = this.suggest !== null && this.suggest.sigil === sigil && this.suggest.start === start ? Math.min(this.suggest.index, items.length - 1) : 0
    this.suggest = { sigil, start, items, index }
    this.drawSuggest()
  }

  private drawSuggest(): void {
    const s = this.suggest
    this.list.empty()
    this.list.toggleClass('is-open', s !== null)
    if (s === null) return
    s.items.forEach((name, i) => {
      const row = this.list.createDiv({ cls: `notilla-quick-option${i === s.index ? ' is-selected' : ''}`, attr: { role: 'option', 'aria-selected': String(i === s.index) } })
      setIcon(row.createSpan({ cls: 'notilla-quick-chip-icon' }), s.sigil === '#' ? 'folder' : 'heading-3')
      row.createSpan({ text: name })
      row.addEventListener('mousedown', (ev) => { ev.preventDefault(); this.choose(i) })
    })
  }

  private closeSuggest(): void {
    this.suggest = null
    this.drawSuggest()
  }

  private choose(i: number): void {
    const s = this.suggest
    const name = s?.items[i]
    if (!s || name === undefined) return
    const v = this.title.value
    const caret = this.title.selectionStart
    const after = v.slice(caret).replace(/^\S*/u, '')
    const insert = `${s.sigil}${name}${after.startsWith(' ') ? '' : ' '}`
    this.title.value = v.slice(0, s.start) + insert + after
    const pos = s.start + insert.length
    this.title.setSelectionRange(pos, pos)
    this.closeSuggest()
    this.update()
  }

  private titleKey(ev: KeyboardEvent): void {
    if (ev.isComposing) return
    const s = this.suggest
    if (s !== null && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
      ev.preventDefault()
      s.index = (s.index + (ev.key === 'ArrowDown' ? 1 : s.items.length - 1)) % s.items.length
      this.drawSuggest()
      return
    }
    if (s !== null && (ev.key === 'Enter' || ev.key === 'Tab')) { ev.preventDefault(); this.choose(s.index); return }
    if (ev.key === 'Enter') { ev.preventDefault(); void this.save() }
  }

  // ---------- Speichern ----------

  private async save(): Promise<void> {
    if (this.saving) return
    const q = this.parsed
    if (q.title === '') { new Notice('Bitte einen Titel eingeben.'); this.title.focus(); return }
    this.saving = true
    try {
      const project = q.project === null ? undefined : this.projects().find((p) => p.name === q.project)
      const block = taskBlock({
        title: q.title, when: this.effWhen(), due: this.effDue(), state: this.state,
        description: this.desc.value.split('\n'), subtasks: this.subtasks,
      })
      const path = project?.path ?? await ensureInboxNote(this.plugin)
      const section = project === undefined ? null : this.effSection()
      const ok = await this.plugin.projects.write(path, (doc) => insertTaskChange(doc, block, section, project === undefined))
      if (!ok) { new Notice('Die Aufgabe ließ sich nicht anlegen.'); return }
      new Notice(project === undefined ? 'Aufgabe angelegt.' : `Aufgabe angelegt in „${project.name}“.`)
      this.close()
    } catch (e) {
      new Notice(`Die Aufgabe ließ sich nicht anlegen: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      this.saving = false
    }
  }

  override onClose(): void {
    this.contentEl.empty()
  }
}

function autosize(t: HTMLTextAreaElement): void {
  t.style.height = 'auto'
  t.style.height = `${t.scrollHeight}px`
}
