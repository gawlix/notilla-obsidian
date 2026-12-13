// Werkseite (Notilla: WorkDetailView.swift, WorkQuotes.swift). Kopf mit Cover, Status und Fortschritt; darunter
// Meine Notizen, Zettel, Zitate, Über das Buch, Dein Weg, Stichworte. Geschrieben wird nur über writeWork/applyToFile.
import {
  Component, ItemView, Keymap, MarkdownRenderer, Menu, normalizePath, Notice, setIcon, TFile,
  type TAbstractFile, type ViewStateResult, type WorkspaceLeaf,
} from 'obsidian'
import { longPressMenu } from '../views/menu-util.ts'
import {
  againDoc, setLinkDoc, setProgressDoc, setRatingDoc, setTextDoc, setTotalDoc, setYearDoc, stepProgressDoc, yearHint,
} from '../core/literature/edit.ts'
import { kindInfo, statusChoices, statusLabel, UNIT_PLURAL, UNIT_SINGLE, type KindInfo } from '../core/literature/kinds.ts'
import { dayLabel, progressFraction, progressLong, progressText } from '../core/literature/page.ts'
import { progressUnit, shownProgress, type Work } from '../core/literature/work.ts'
import { cleanTitle, heroCoverWidth, runsLabel, sortZettel, zettelName, type ZettelSort } from '../core/literature/work-page.ts'
import {
  newZettelDoc, placeStored, quickZettel, quotesOf, removeQuelleDoc, setFundstelleDoc, splitBody, wayOf, wayVerb, zettelFolder,
  type Quote,
} from '../core/literature/zettel.ts'
import { resolveTyped, suggest } from '../core/suggest.ts'
import { addKeywordChange, removeKeywordChange } from '../core/write.ts'
import type NotillaPlugin from '../main.ts'
import { applyToFile } from '../services/writer.ts'
import { openKeywordPage } from '../views/open.ts'
import { fileOf, kindChoices, openLink, setKind, setStatus, today, workMenu, writeWork } from './actions.ts'
import { openLiterature, VIEW_WORK } from './open.ts'
import { coverSrc, renderCover } from './shelf.ts'
import { linkNote, TextPrompt } from './work-dialogs.ts'

const nfc = (s: string): string => s.normalize('NFC')

export class WorkView extends ItemView {
  private readonly plugin: NotillaPlugin
  private path = ''
  private gone = false
  private zettelSort: ZettelSort = 'place'
  private renderPending = false
  private renderChild: Component | null = null
  private quickInput: HTMLInputElement | null = null
  /** Zählt Neuzeichnungen, damit spät eintreffende Lesevorgänge nichts Altes einsetzen. */
  private generation = 0

  constructor(leaf: WorkspaceLeaf, plugin: NotillaPlugin) {
    super(leaf)
    this.plugin = plugin
    this.navigation = true
  }

  getViewType(): string { return VIEW_WORK }
  getDisplayText(): string { return this.work()?.title ?? (this.path === '' ? 'Quelle' : this.path.replace(/^.*\//, '').replace(/\.md$/i, '')) }
  override getIcon(): string { return 'book-open' }

  override getState(): Record<string, unknown> { return { ...super.getState(), file: this.path } }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const raw = typeof state === 'object' && state !== null ? (state as { file?: unknown }).file : null
    const file = typeof raw === 'string' ? nfc(raw) : ''
    if (file !== this.path) {
      this.path = file
      this.gone = false
      result.history = true
      this.renderAll()
    }
    await super.setState(state, result)
  }

  override async onOpen(): Promise<void> {
    this.contentEl.addClass('notilla-work')
    const resize = new ResizeObserver(() => {
      const w = this.contentEl.clientWidth
      this.contentEl.toggleClass('is-wide', w >= 860)
      this.contentEl.toggleClass('is-narrow', w < 640)
    })
    resize.observe(this.contentEl)
    this.register(() => resize.disconnect())
    this.register(this.plugin.literature.onChange(() => this.renderSoon()))
    const { vault } = this.app
    // Umbenennen und Löschen folgen (Review Focus 4)
    this.registerEvent(vault.on('rename', (file: TAbstractFile, oldPath: string) => {
      if (nfc(oldPath) !== this.path) return
      this.path = nfc(file.path)
      ;(this.leaf as WorkspaceLeaf & { updateHeader?: () => void }).updateHeader?.()
      this.renderSoon()
    }))
    this.registerEvent(vault.on('delete', (file: TAbstractFile) => {
      if (nfc(file.path) !== this.path) return
      this.gone = true
      this.renderAll()
    }))
    this.registerEvent(this.app.metadataCache.on('changed', (file) => { if (nfc(file.path) === this.path) this.renderSoon() }))
    this.registerDomEvent(this.contentEl, 'focusout', () => {
      window.setTimeout(() => { if (this.renderPending && !this.typing()) { this.renderPending = false; this.renderAll() } }, 0)
    })
    this.renderAll()
  }

  override async onClose(): Promise<void> {
    this.renderChild?.unload()
  }

  private work(): Work | null { return this.path === '' ? null : this.plugin.literature.work(this.path) }
  private custom() { return this.plugin.literature.custom() }

  private typing(): boolean {
    const a = document.activeElement
    return (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement) && this.contentEl.contains(a)
  }

  private renderSoon(): void {
    if (this.typing()) { this.renderPending = true; return }
    this.renderAll()
  }

  // ---------- Zeichnen ----------

  private renderAll(): void {
    const root = this.contentEl
    const scroll = root.scrollTop
    root.empty()
    this.renderChild?.unload()
    this.renderChild = new Component()
    this.renderChild.load()
    this.quickInput = null
    this.generation++
    const w = this.work()
    if (w === null) {
      const box = root.createDiv({ cls: 'notilla-lit-empty' })
      box.createDiv({ cls: 'notilla-lit-empty-title', text: this.gone ? 'Diese Quelle liegt im Papierkorb.' : 'Diese Quelle gibt es nicht.' })
      const back = box.createEl('button', { text: '‹ Literatur' })
      back.addEventListener('click', () => void openLiterature(this.plugin, null, false))
      return
    }
    ;(this.leaf as WorkspaceLeaf & { updateHeader?: () => void }).updateHeader?.()
    this.renderHero(root, w)
    const body = root.createDiv({ cls: 'notilla-work-body' })
    const left = body.createDiv({ cls: 'notilla-work-col' })
    const right = body.createDiv({ cls: 'notilla-work-col is-side' })
    const gen = this.generation
    const notes = this.section(left, this.info(w)?.notesHeading ?? 'Meine Notizen')
    const zettel = left.createDiv()
    const quotes = left.createDiv()
    this.renderAbout(right, w)
    const way = right.createDiv()
    this.renderKeywords(right, w)
    this.renderZettel(zettel, w)
    void this.readBody(w).then((text) => {
      if (gen !== this.generation) return
      const q = quotesOf(text)
      this.renderNotes(notes, w, text)
      this.renderQuotes(quotes, w, q)
      this.renderWay(way, w, q.length)
      root.scrollTop = scroll
    })
    root.scrollTop = scroll
  }

  private async readBody(w: Work): Promise<string> {
    const file = fileOf(this.plugin, w.path)
    if (!file) return ''
    // Gerade gelöscht oder umbenannt: leer zeigen statt eines unbehandelten Fehlers (Prüfung 10.12.)
    try { return splitBody(await this.app.vault.cachedRead(file)).body } catch { return '' }
  }

  private section(parent: HTMLElement, title: string, count?: number): HTMLElement {
    const sec = parent.createDiv({ cls: 'notilla-work-section' })
    const h = sec.createDiv({ cls: 'notilla-work-section-head' })
    h.createSpan({ cls: 'notilla-work-section-title', text: title })
    if (count !== undefined) h.createSpan({ cls: 'notilla-work-section-count', text: String(count) })
    return sec
  }

  private info(w: Work): KindInfo | null { return w.kind === null ? null : kindInfo(w.kind, this.custom()) }

  // ---------- Kopf ----------

  private renderHero(root: HTMLElement, w: Work): void {
    const custom = this.custom()
    const info = this.info(w)
    const hero = root.createDiv({ cls: 'notilla-work-hero' })
    const src = coverSrc(this.app, w)
    if (src !== null) hero.createDiv({ cls: 'notilla-work-hero-blur', attr: { style: `background-image:url("${src.replace(/"/g, '%22')}")` } })
    const inner = hero.createDiv({ cls: 'notilla-work-hero-inner' })
    renderCover(inner, this.app, w, heroCoverWidth(w, custom), custom)
    const mid = inner.createDiv({ cls: 'notilla-work-mid' })
    // Oben Titel und Infos (am iPhone rechts neben dem Cover), darunter Status und Fortschritt in voller Breite
    const meta = mid.createDiv({ cls: 'notilla-work-meta' })
    const rest = mid.createDiv({ cls: 'notilla-work-rest' })

    const crumbs = meta.createDiv({ cls: 'notilla-work-crumbs' })
    const lit = crumbs.createEl('button', { text: 'Literatur' })
    lit.addEventListener('click', (ev) => void openLiterature(this.plugin, null, Keymap.isModEvent(ev) !== false))
    if (info) {
      crumbs.createSpan({ text: ' · ' })
      const kind = crumbs.createEl('button', { text: info.plural })
      const id = info.id
      kind.addEventListener('click', (ev) => void openLiterature(this.plugin, id, Keymap.isModEvent(ev) !== false))
    }

    const titleRow = meta.createDiv({ cls: 'notilla-work-titlerow' })
    titleRow.createEl('h1', { cls: 'notilla-work-title', text: w.title })
    const pen = titleRow.createEl('button', { cls: 'clickable-icon notilla-work-pen', attr: { 'aria-label': 'Titel ändern' } })
    setIcon(pen, 'pencil')
    pen.addEventListener('click', () => this.renameInline(titleRow, w))
    if (w.subtitle !== '') meta.createDiv({ cls: 'notilla-work-subtitle', text: w.subtitle })
    const by = [w.author, w.year].filter((x) => x !== '').join(' · ')
    if (by !== '') meta.createDiv({ cls: 'notilla-work-by', text: by })

    const chips = meta.createDiv({ cls: 'notilla-work-chips' })
    if (w.kind === null) {
      const b = chips.createEl('button', { cls: 'notilla-work-chip', text: 'Art wählen ▾' })
      b.addEventListener('click', (ev) => {
        const m = new Menu()
        for (const id of kindChoices(this.plugin)) m.addItem((i) => i.setTitle(kindInfo(id, custom)?.singular ?? id).onClick(() => setKind(this.plugin, w, id)))
        m.showAtMouseEvent(ev)
      })
    }
    if (info && info.platforms.length > 0) this.platformChip(chips, w, info)

    this.renderStars(meta, w)
    this.renderStatusSwitch(rest, w)
    const runs = runsLabel(w, custom)
    if (runs !== null) rest.createDiv({ cls: 'notilla-work-runs', text: runs })
    if (w.status === 'fertig') {
      const again = rest.createEl('button', { cls: 'notilla-work-again', text: info?.again ?? 'Erneut lesen' })
      again.addEventListener('click', () => void writeWork(this.plugin, w.path, (doc) => againDoc(doc, w, today(), custom), { what: 'Der neue Durchgang' }))
    } else if (info === null || info.tracksProgress) {
      this.renderProgress(rest, w)
    }

    const side = inner.createDiv({ cls: 'notilla-work-side' })
    const link = side.createEl('button', { text: 'Notiz verlinken …' })
    link.addEventListener('click', () => linkNote(this.plugin, w))
    const add = side.createEl('button', { cls: 'mod-cta', text: '+ Neuer Zettel' })
    add.addEventListener('click', () => { this.quickInput?.focus(); this.quickInput?.scrollIntoView({ block: 'center' }) })
    const more = side.createEl('button', { cls: 'notilla-work-more', attr: { 'aria-label': 'Mehr' } })
    setIcon(more, 'more-horizontal')
    more.addEventListener('click', (ev) => workMenu(this.plugin, w).showAtMouseEvent(ev))
    if (w.buy !== '') {
      const buy = side.createEl('button', { text: 'Zum Buch ↗' })
      buy.addEventListener('click', () => openLink(w.buy))
    }
  }

  private renameInline(row: HTMLElement, w: Work): void {
    row.empty()
    const input = row.createEl('input', { type: 'text', cls: 'notilla-work-title-input', value: w.title, attr: { 'aria-label': 'Titel' } })
    const hint = row.createDiv({ cls: 'notilla-work-hint' })
    let done = false
    const finish = async (save: boolean, viaBlur = false): Promise<void> => {
      if (done) return
      const title = cleanTitle(input.value)
      if (save && title !== '' && title !== w.title) {
        const file = fileOf(this.plugin, w.path)
        if (!file) { done = true; this.renderAll(); return }
        const parent = file.parent?.path ?? ''
        const target = normalizePath(parent === '' || parent === '/' ? `${title}.md` : `${parent}/${title}.md`)
        const clash = this.app.vault.getAbstractFileByPath(target)
        if (clash && clash !== file) {
          // Beim Verlassen nicht festhalten (sonst kommt man nur mit Esc heraus; Prüfung 09.12., Punkt 5)
          if (viaBlur) { done = true; new Notice(`„${title}“ gibt es schon. Der Titel bleibt.`); this.renderAll(); return }
          hint.setText(`„${title}“ gibt es schon.`)
          return
        }
        done = true
        try { await this.app.fileManager.renameFile(file, target) } catch (e) {
          new Notice(`Umbenennen ging nicht: ${e instanceof Error ? e.message : String(e)}`)
        }
      }
      done = true
      this.renderAll()
    }
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void finish(true) }
      if (e.key === 'Escape') { e.preventDefault(); void finish(false) }
    })
    input.addEventListener('blur', () => void finish(true, true))
    window.setTimeout(() => { input.focus(); input.select() }, 0)
  }

  private platformChip(parent: HTMLElement, w: Work, info: KindInfo): void {
    const b = parent.createEl('button', { cls: 'notilla-work-chip', text: w.platform !== '' ? `auf ${w.platform} ▾` : 'Plattform ▾' })
    const save = (v: string): void => void writeWork(this.plugin, w.path, (doc) => setTextDoc(doc, 'plattform', v), { what: 'Die Plattform' })
    b.addEventListener('click', (ev) => {
      const m = new Menu()
      for (const p of info.platforms) m.addItem((i) => i.setTitle(p).setChecked(p === w.platform).onClick(() => save(p)))
      m.addSeparator()
      m.addItem((i) => i.setTitle('Andere …').onClick(() => new TextPrompt(this.plugin, {
        title: 'Plattform', value: info.platforms.includes(w.platform) ? '' : w.platform, placeholder: 'z. B. Arte',
        onDone: (v) => { save(v.trim()); return true },
      }).open()))
      if (w.platform !== '') m.addItem((i) => i.setTitle('Keine').onClick(() => save('')))
      m.showAtMouseEvent(ev)
    })
  }

  private renderStars(parent: HTMLElement, w: Work): void {
    const row = parent.createDiv({ cls: 'notilla-work-stars', attr: { role: 'group', 'aria-label': 'Bewertung' } })
    for (let n = 1; n <= 5; n++) {
      const on = w.rating !== null && n <= w.rating
      const b = row.createEl('button', { text: on ? '★' : '☆', attr: { 'aria-label': `${n} von 5` } })
      b.toggleClass('is-on', on)
      b.addEventListener('click', () => {
        const next = w.rating === n ? null : n
        void writeWork(this.plugin, w.path, (doc) => setRatingDoc(doc, next), { what: 'Die Bewertung', key: 'bewertung' })
      })
    }
  }

  private renderStatusSwitch(parent: HTMLElement, w: Work): void {
    const custom = this.custom()
    const seg = parent.createDiv({ cls: 'notilla-work-status', attr: { role: 'group', 'aria-label': 'Status' } })
    for (const s of statusChoices(w.kind, w.status, custom)) {
      const b = seg.createEl('button', { text: statusLabel(s, w.kind, custom) })
      b.addClass(`is-${s}`)
      b.toggleClass('is-active', w.status === s)
      b.addEventListener('click', () => setStatus(this.plugin, w, w.status === s ? null : s))
    }
  }

  private renderProgress(parent: HTMLElement, w: Work): void {
    const custom = this.custom()
    const unit = progressUnit(w, custom)
    const row = parent.createDiv({ cls: 'notilla-work-progress' })
    const track = row.createDiv({ cls: 'notilla-lit-track' })
    track.createDiv({ cls: 'notilla-lit-fill', attr: { style: `width:${Math.round(progressFraction(w, custom) * 100)}%` } })
    const line = row.createDiv({ cls: 'notilla-work-progress-line' })
    const text = line.createEl('button', { cls: 'notilla-work-progress-text', text: progressLong(w, custom) })
    text.addEventListener('click', () => {
      const p = shownProgress(w, custom)
      new TextPrompt(this.plugin, {
        title: unit === null ? 'Fortschritt' : UNIT_PLURAL[unit],
        value: p === null ? '' : p.total === null ? String(p.current) : `${p.current}/${p.total}`,
        placeholder: 'z. B. 4 oder 4/12',
        onDone: async (v) => {
          let invalid = false
          await writeWork(this.plugin, w.path, (doc) => {
            const out = setProgressDoc(doc, w, v, custom)
            if (out === null) invalid = true
            return out
          }, { what: 'Der Fortschritt' })
          if (invalid) new Notice('Nur Zahlen, z. B. 4 oder 4/12.')
          return !invalid
        },
      }).open()
    })
    if (unit === null) return
    const minus = line.createEl('button', { cls: 'notilla-work-step', text: '−', attr: { 'aria-label': `1 ${UNIT_SINGLE[unit]} zurück` } })
    minus.addEventListener('click', () => void writeWork(this.plugin, w.path, (doc) => stepProgressDoc(doc, w, -1, custom), { what: 'Der Fortschritt' }))
    const plus = line.createEl('button', { cls: 'notilla-work-step', text: `+ 1 ${UNIT_SINGLE[unit]}` })
    plus.addEventListener('click', () => void writeWork(this.plugin, w.path, (doc) => stepProgressDoc(doc, w, 1, custom), { what: 'Der Fortschritt' }))
  }

  // ---------- Körper ----------

  private renderNotes(sec: HTMLElement, w: Work, text: string): void {
    const head = sec.querySelector('.notilla-work-section-head')
    const edit = (head as HTMLElement | null)?.createEl('button', { cls: 'notilla-work-link', text: 'Bearbeiten' })
    edit?.addEventListener('click', (ev) => void import('./redirect.ts').then((m) => m.openRaw(this.plugin, w.path, Keymap.isModEvent(ev) !== false)))
    const box = sec.createDiv({ cls: 'notilla-work-notes markdown-rendered' })
    if (text.trim() === '') {
      box.createDiv({ cls: 'notilla-work-faint', text: 'Noch keine Notizen. „Bearbeiten“ öffnet die Notiz.' })
      return
    }
    if (this.renderChild) void MarkdownRenderer.render(this.app, text, box, w.path, this.renderChild)
  }

  private renderZettel(parent: HTMLElement, w: Work): void {
    const info = this.info(w)
    const files = this.plugin.literature.zettelOf(w.path)
    const sec = this.section(parent, info?.zettelHeading ?? 'Zettel', files.length)
    const head = sec.querySelector<HTMLElement>('.notilla-work-section-head')
    const sortBtn = head?.createEl('button', { cls: 'notilla-work-link', text: this.zettelSort === 'place' ? 'nach Fundstelle ▾' : 'nach Datum ▾' })
    sortBtn?.addEventListener('click', (ev) => {
      const m = new Menu()
      for (const [s, label] of [['place', 'nach Fundstelle'], ['date', 'nach Datum']] as [ZettelSort, string][]) {
        m.addItem((i) => i.setTitle(label).setChecked(this.zettelSort === s).onClick(() => { this.zettelSort = s; this.renderAll() }))
      }
      m.showAtMouseEvent(ev)
    })

    const prefix = info?.prefix ?? ''
    const quick = sec.createDiv({ cls: 'notilla-work-quick' })
    setIcon(quick.createSpan({ cls: 'notilla-work-quick-icon' }), 'plus')
    const input = quick.createEl('input', { type: 'text', attr: { placeholder: prefix === '' ? 'Neuer Zettel …' : `Neuer Zettel … (z. B. ${prefix} 42 Gedanke)`, 'aria-label': 'Neuer Zettel' } })
    this.quickInput = input
    let busy = false
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        if (busy) return
        busy = true
        const text = input.value
        input.value = ''
        void this.createZettel(w, text, prefix).then((ok) => { if (!ok && input.value === '') input.value = text }).finally(() => { busy = false })
      }
      if (e.key === 'Escape') { input.value = ''; input.blur() }
    })

    const items = files.map((f) => {
      const fm = this.app.metadataCache.getFileCache(f)?.frontmatter
      const raw = fm?.['fundstelle']
      return { path: f.path, file: f, place: typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim() : '', mtime: f.stat.mtime }
    })
    if (items.length === 0) {
      sec.createDiv({ cls: 'notilla-work-faint', text: 'Noch keine Zettel. Schreib oben einen Gedanken und drück ↩.' })
      return
    }
    const { placed, rest } = sortZettel(items, this.zettelSort)
    const list = sec.createDiv({ cls: 'notilla-work-zettel' })
    for (const z of placed) this.zettelRow(list, w, z.file, z.place, prefix)
    if (rest.length > 0) {
      list.createDiv({ cls: 'notilla-work-subhead', text: 'Ohne Fundstelle' })
      for (const z of rest) this.zettelRow(list, w, z.file, '', prefix)
    }
  }

  private zettelRow(list: HTMLElement, w: Work, file: TFile, place: string, prefix: string): void {
    const row = list.createDiv({ cls: 'notilla-work-zrow', attr: { role: 'button', tabindex: '0' } })
    if (place !== '') row.createDiv({ cls: 'notilla-work-place', text: place })
    const card = row.createDiv({ cls: 'notilla-work-card' })
    card.createDiv({ cls: 'notilla-lit-name', text: file.basename })
    const prev = card.createDiv({ cls: 'notilla-lit-by' })
    const known = this.plugin.previews.peek(file.path, file.stat.mtime)
    if (known !== undefined) prev.setText(known)
    else void this.plugin.previews.load(file.path).then((t) => prev.setText(t), () => undefined)
    const open = (newTab: boolean): void => void this.app.workspace.getLeaf(newTab ? 'tab' : false).openFile(file)
    row.addEventListener('click', (ev) => open(Keymap.isModEvent(ev) !== false))
    row.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') open(ev.metaKey || ev.ctrlKey) })
    longPressMenu(row)
    row.addEventListener('contextmenu', (ev) => {
      ev.preventDefault()
      const m = new Menu()
      m.addItem((i) => i.setTitle('Öffnen').setIcon('file-text').onClick(() => open(false)))
      m.addItem((i) => i.setTitle(place === '' ? 'Fundstelle eintragen …' : 'Fundstelle ändern …').setIcon('bookmark').onClick(() => new TextPrompt(this.plugin, {
        title: 'Fundstelle', value: place, prefix, placeholder: 'z. B. 42',
        onDone: async (v) => {
          await writeWork(this.plugin, file.path, (doc) => setFundstelleDoc(doc, placeStored(v, prefix)), { what: 'Die Fundstelle' })
          return true
        },
      }).open()))
      m.addSeparator()
      m.addItem((i) => i.setTitle('Verbindung lösen').setIcon('unlink').onClick(() => {
        void writeWork(this.plugin, file.path, (doc) => removeQuelleDoc(doc, w.path), { what: 'Die Verbindung' })
      }))
      m.showAtMouseEvent(ev)
    })
  }

  private async createZettel(w: Work, raw: string, prefix: string): Promise<boolean> {
    if (raw.trim() === '') return false
    const { place, title } = quickZettel(raw, prefix)
    const { vault } = this.app
    const tops = vault.getRoot().children.filter((c) => !(c instanceof TFile)).map((c) => c.path)
    const folder = zettelFolder(tops, this.plugin.literature.folder, '', this.plugin.store.data.settings.zettelFolder)
    const taken = new Set(vault.getMarkdownFiles().filter((f) => (f.parent?.path ?? '') === folder || (folder === '' && f.parent?.path === '/'))
      .map((f) => f.basename.toLowerCase()))
    const name = zettelName(title, w.title, taken)
    const path = normalizePath(folder === '' ? `${name}.md` : `${folder}/${name}.md`)
    try {
      if (folder !== '' && !vault.getAbstractFileByPath(folder)) await vault.createFolder(folder).catch(() => undefined)
      const workFile = vault.getFileByPath(w.path)
      // Eindeutiger Link: gibt es woanders eine gleichnamige Notiz, mit Pfad (Prüfung 10.12.)
      const link = workFile ? this.app.metadataCache.fileToLinktext(workFile, path, true) : w.title
      const file = await vault.create(path, newZettelDoc(link, place, title === '' ? '' : title, today()))
      new Notice(`Zettel „${file.basename}“ angelegt.`)
      return true
    } catch (e) {
      new Notice(`Zettel konnte nicht angelegt werden: ${e instanceof Error ? e.message : String(e)}`)
      return false
    }
  }

  private renderQuotes(parent: HTMLElement, w: Work, quotes: Quote[]): void {
    if (quotes.length === 0) return
    const sec = this.section(parent, 'Zitate', quotes.length)
    for (const q of quotes) {
      const card = sec.createDiv({ cls: 'notilla-work-quote' })
      card.createDiv({ cls: 'notilla-work-quote-text', text: q.text })
      const foot = card.createDiv({ cls: 'notilla-work-quote-foot' })
      if (q.page !== null) foot.createSpan({ cls: 'notilla-lit-pill', text: q.page })
      const open = foot.createEl('button', { cls: 'notilla-work-link', text: 'In der Notiz zeigen' })
      open.addEventListener('click', () => void import('./redirect.ts').then((m) => m.openRaw(this.plugin, w.path, false)))
    }
  }

  private renderAbout(parent: HTMLElement, w: Work): void {
    const custom = this.custom()
    const info = this.info(w)
    const sec = this.section(parent, info ? `Über ${info.base === 'serie' ? 'die Serie' : `das ${info.singular}`}` : 'Über die Quelle')
    const grid = sec.createDiv({ cls: 'notilla-work-about' })
    const label = (t: string): void => { grid.createDiv({ cls: 'notilla-work-label', text: t }) }

    label('Art')
    const kind = grid.createEl('button', { cls: 'notilla-lit-drop', text: `${info?.singular ?? 'Ohne Art'} ▾` })
    kind.addEventListener('click', (ev) => {
      const m = new Menu()
      for (const id of kindChoices(this.plugin)) m.addItem((i) => i.setTitle(kindInfo(id, custom)?.singular ?? id).setChecked(w.kind === id).onClick(() => setKind(this.plugin, w, id)))
      m.addItem((i) => i.setTitle('Ohne Art').setChecked(w.kind === null).onClick(() => setKind(this.plugin, w, null)))
      m.showAtMouseEvent(ev)
    })
    label('Status')
    const st = grid.createEl('button', { cls: 'notilla-lit-drop', text: `${w.status === null ? 'Ohne Status' : statusLabel(w.status, w.kind, custom)} ▾` })
    st.addEventListener('click', (ev) => {
      const m = new Menu()
      for (const s of statusChoices(w.kind, w.status, custom)) m.addItem((i) => i.setTitle(statusLabel(s, w.kind, custom)).setChecked(w.status === s).onClick(() => setStatus(this.plugin, w, s)))
      m.addItem((i) => i.setTitle('Ohne Status').setChecked(w.status === null).onClick(() => setStatus(this.plugin, w, null)))
      m.showAtMouseEvent(ev)
    })

    this.field(grid, info?.creator ?? 'Autor', w.author, '', (v) => (doc) => setTextDoc(doc, 'autor', v))
    this.field(grid, 'Jahr', w.year, 'z. B. 2019', (v) => (doc) => setYearDoc(doc, v), (v) => yearHint(v))
    const unit = progressUnit(w, custom)
    if (unit !== null) {
      const total = shownProgress(w, custom)?.total
      this.field(grid, `${UNIT_PLURAL[unit]} gesamt`, total == null ? '' : String(total), 'z. B. 12',
        (v) => (doc) => setTotalDoc(doc, w, v, custom), (v) => (v.trim() === '' || /^\d{1,6}$/.test(v.trim()) ? null : 'Nur Ziffern, z. B. 12'))
    }
    if (w.started !== '') { label('Begonnen'); grid.createDiv({ cls: 'notilla-work-value', text: dayLabel(w.started) }) }
    if (w.recommended !== '') { label('Empfohlen'); grid.createDiv({ cls: 'notilla-work-value', text: w.recommended }) }
    const linkHint = (v: string): string | null => (v.trim() === '' || /^https?:\/\//i.test(v.trim()) || !/^[a-z][a-z0-9+.-]*:/i.test(v.trim()) ? null : 'Nur Links mit http oder https')
    this.field(grid, 'Link', w.link, 'https://…', (v) => (doc) => setLinkDoc(doc, 'link', v), linkHint)
    this.field(grid, 'Zum Buch', w.buy, 'https://…', (v) => (doc) => setLinkDoc(doc, 'kaufen', v), linkHint)
  }

  /** Feld: speichert bei ↩ oder Verlassen, Esc verwirft; `hint` meldet ungültige Eingaben. */
  private field(grid: HTMLElement, name: string, value: string, placeholder: string,
    make: (v: string) => (doc: string) => string | null, hint?: (v: string) => string | null): void {
    grid.createDiv({ cls: 'notilla-work-label', text: name })
    const cell = grid.createDiv({ cls: 'notilla-work-value' })
    const input = cell.createEl('input', { type: 'text', value, attr: { placeholder, 'aria-label': name } })
    const msg = cell.createDiv({ cls: 'notilla-work-hint' })
    let skip = false
    const commit = (): void => {
      if (skip) { skip = false; return }
      const v = input.value
      if (v.trim() === value.trim()) { msg.setText(''); return }
      const h = hint?.(v) ?? null
      if (h !== null) { msg.setText(h); return }
      msg.setText('')
      const w = this.work()
      if (!w) return
      void writeWork(this.plugin, w.path, make(v), { what: name, invalid: `${name}: Eingabe ungültig.` })
    }
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); input.blur() }
      if (e.key === 'Escape') { e.preventDefault(); input.value = value; msg.setText(''); skip = true; input.blur() }
    })
    input.addEventListener('input', () => { const h = hint?.(input.value) ?? null; msg.setText(h ?? '') })
    input.addEventListener('blur', commit)
  }

  private renderWay(parent: HTMLElement, w: Work, quotes: number): void {
    const custom = this.custom()
    const zettel = this.plugin.literature.zettelOf(w.path)
    const connected = zettel.filter((z) => this.plugin.literature.connected(z, w.path)).length
    const p = progressText(w, custom)
    const way = wayOf({
      status: w.status, progress: p === '' || p === '–' ? null : p, verb: wayVerb(w.kind, custom),
      quotes, zettel: zettel.length, connected,
    })
    const sec = this.section(parent, 'Dein Weg')
    const list = sec.createEl('ol', { cls: 'notilla-work-way' })
    way.steps.forEach((s, i) => {
      const li = list.createEl('li')
      li.toggleClass('is-current', way.current === i)
      li.createSpan({ cls: 'notilla-work-way-n', text: String(i + 1) })
      li.createSpan({ cls: 'notilla-work-way-title', text: s.title })
      if (s.value !== null) li.createSpan({ cls: 'notilla-work-way-value', text: s.value })
    })
  }

  private renderKeywords(parent: HTMLElement, w: Work): void {
    const sec = this.section(parent, 'Stichworte')
    const pills = sec.createDiv({ cls: 'notilla-work-pills' })
    const file = fileOf(this.plugin, w.path)
    for (const name of w.keywords) {
      const pill = pills.createDiv({ cls: 'notilla-lit-pill notilla-work-kw' })
      const open = pill.createEl('button', { text: name })
      open.addEventListener('click', (ev) => void openKeywordPage(this.plugin, name, Keymap.isModEvent(ev) !== false))
      const x = pill.createEl('button', { cls: 'notilla-work-kw-x', text: '×', attr: { 'aria-label': `„${name}“ entfernen` } })
      x.addEventListener('click', () => { if (file) void applyToFile(this.app, file, (doc) => removeKeywordChange(doc, name)) })
    }
    const wrap = sec.createDiv({ cls: 'notilla-work-kw-add' })
    const input = wrap.createEl('input', { type: 'text', attr: { placeholder: 'Stichwort hinzufügen …', 'aria-label': 'Stichwort hinzufügen' } })
    const list = wrap.createDiv({ cls: 'notilla-work-kw-suggest' })
    const add = async (name: string): Promise<void> => {
      if (!file) return
      input.value = ''
      list.empty()
      const ok = await applyToFile(this.app, file, (doc) => addKeywordChange(doc, name))
      if (!ok) new Notice('Das Stichwort konnte hier nicht gesetzt werden.')
    }
    input.addEventListener('input', () => {
      list.empty()
      for (const s of suggest(input.value, this.plugin.index.entries(), w.keywords)) {
        const b = list.createEl('button', { cls: 'notilla-work-kw-option', text: s.isNew ? `„${s.name}“ neu` : `${s.name} ${s.count}` })
        b.addEventListener('mousedown', (e) => { e.preventDefault(); void add(s.name) })
      }
    })
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        const name = resolveTyped(input.value, this.plugin.index.entries())
        if (name !== null) void add(name)
      }
      if (e.key === 'Escape') { input.value = ''; list.empty(); input.blur() }
    })
  }
}
