// Suchpalette wie Notilla: großes Feld, Bereichs-Chips, Abschnitte, Fußzeile mit Kürzeln.
import { Keymap, Modal, Notice, normalizePath, Platform, setIcon, TFile, TFolder, type MarkdownView, type WorkspaceLeaf } from 'obsidian'
import { forgetSearch, isExcluded, rememberSearch } from '../core/data.ts'
import { foldSame, MARK_CLOSE, MARK_OPEN, phraseExcerpt, textExcerpt, wordExcerpt, type Excerpt } from '../core/search/excerpt.ts'
import { defaultSelection, paletteSections, SCOPES, SENTENCE_WORDS, type PaletteSource, type Row, type Scope, type Section } from '../core/search/palette.ts'
import { fold, tokenize } from '../core/search/text.ts'
import type NotillaPlugin from '../main.ts'
import { openKeywordPage } from '../views/open.ts'

const FULL_TEXT_DELAY = 70
const folderOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
const nameOf = (p: string) => p.slice(p.lastIndexOf('/') + 1).replace(/\.md$/, '')

export class SearchModal extends Modal {
  private readonly plugin: NotillaPlugin
  private query = ''
  private area: Scope | null = null
  private sections: Section[] = []
  private rows: Row[] = []
  private selection = 0
  private full = false
  private timer = 0
  private words = new Set<string>()
  private inputEl!: HTMLInputElement
  private countEl!: HTMLElement
  private chipsEl!: HTMLElement
  private listEl!: HTMLElement
  private statusEl!: HTMLElement
  private rowEls: HTMLElement[] = []
  private off: (() => void) | null = null

  constructor(plugin: NotillaPlugin) {
    super(plugin.app)
    this.plugin = plugin
  }

  override onOpen(): void {
    this.modalEl.addClass('notilla-pal')
    this.modalEl.querySelectorAll('.modal-close-button, .modal-header-button').forEach((b) => b.remove())
    const c = this.contentEl
    const field = c.createDiv({ cls: 'notilla-pal-field' })
    setIcon(field.createSpan({ cls: 'notilla-pal-icon' }), 'search')
    this.inputEl = field.createEl('input', { type: 'text', placeholder: 'Suchen …', attr: { enterkeyhint: 'search' } })
    this.countEl = field.createSpan({ cls: 'notilla-pal-count' })
    if (Platform.isMobile) {
      // Am iPhone gibt es kein Esc: eigener Schließen-Knopf (Prüfung 10.12.)
      const close = field.createEl('button', { cls: 'notilla-pal-close clickable-icon', attr: { 'aria-label': 'Schließen', type: 'button' } })
      setIcon(close, 'x')
      close.addEventListener('click', () => this.close())
    }
    this.chipsEl = c.createDiv({ cls: 'notilla-pal-chips' })
    this.listEl = c.createDiv({ cls: 'notilla-pal-list' })
    this.statusEl = c.createDiv({ cls: 'notilla-pal-status' })
    const foot = c.createDiv({ cls: 'notilla-pal-foot' })
    for (const [k, l] of [['↑↓', 'Auswählen'], ['↩', 'Öffnen'], ['⌘↩', 'In neuem Tab öffnen']] as const) {
      const f = foot.createSpan({ cls: 'notilla-pal-key' })
      f.createEl('kbd', { text: k })
      f.appendText(' ' + l)
    }
    this.inputEl.addEventListener('input', () => { this.query = this.inputEl.value; this.refresh() })
    this.inputEl.addEventListener('keydown', (e) => this.onKey(e))
    this.off = this.plugin.search.onChange(() => this.showStatus())
    this.renderChips()
    this.refresh()
    window.setTimeout(() => this.inputEl.focus(), 0)
  }

  override onClose(): void {
    window.clearTimeout(this.timer)
    this.off?.()
    this.contentEl.empty()
  }

  /** Listen, die sich während der offenen Palette nicht ändern: einmal beim Öffnen gerechnet (nicht bei jeder Taste). */
  private fixed: Pick<PaletteSource, 'notes' | 'keywords' | 'folders' | 'tasks' | 'attachments'> | null = null

  private prepare(): NonNullable<SearchModal['fixed']> {
    if (this.fixed) return this.fixed
    const app = this.app
    const set = this.plugin.store.data.settings
    const out = (p: string) => isExcluded(p, set.excludeFolders)
    this.fixed = {
      notes: app.vault.getMarkdownFiles().filter((f) => !out(f.path))
        .map((f) => ({ path: f.path, title: f.basename, mtime: f.stat.mtime, key: fold(f.basename), words: tokenize(f.basename) })),
      keywords: this.plugin.index.entries().map((e) => ({ name: e.name, count: e.paths.filter((p) => !out(p)).length })),
      folders: app.vault.getAllFolders(false).map((f) => f.path).filter((p) => !p.split('/').some((x) => x.startsWith('.')) && !out(p)),
      tasks: this.plugin.search.tasks().filter((t) => !out(t.path)),
      attachments: app.vault.getFiles().filter((f) => f.extension !== 'md' && !out(f.path)).map((f) => f.path),
    }
    return this.fixed
  }

  private source(): PaletteSource {
    const store = this.plugin.search
    const set = this.plugin.store.data.settings
    const keep = (paths: readonly string[]) => (set.excludeFolders.length === 0 ? paths : paths.filter((p) => !isExcluded(p, set.excludeFolders)))
    return {
      ...this.prepare(),
      now: Date.now(),
      recentSearches: set.rememberSearches ? this.plugin.store.data.recentSearches : [],
      fullText: (q) => keep(store.index.search(q, 1000).map((h) => h.path)).slice(0, 40),
      textHits: (q) => keep(store.textHits(q)),
      phraseHits: (q) => keep(store.phraseHits(q, 1000)).slice(0, 40),
      sentenceWords: set.sentenceWords,
      stopwords: set.stopwords,
    }
  }

  private availableScopes(): Scope[] {
    const s = this.prepare()
    const allowed = new Set<string>(this.plugin.store.data.settings.scopes)
    return SCOPES.map((x) => x.id).filter((id) => allowed.has(id)).filter((id) =>
      id === 'keywords' ? s.keywords.length > 0
        : id === 'folders' ? s.folders.length > 0
          : id === 'tasks' ? s.tasks.length > 0
            : id === 'attachments' ? s.attachments.length > 0
              : true)
  }

  private renderChips(): void {
    this.chipsEl.empty()
    const shown = new Set(this.availableScopes())
    for (const s of SCOPES) {
      if (!shown.has(s.id)) continue
      const b = this.chipsEl.createEl('button', { cls: 'notilla-pal-chip' + (this.area === s.id ? ' is-active' : '') })
      setIcon(b.createSpan(), s.icon)
      b.appendText(s.label)
      b.addEventListener('click', () => {
        this.area = this.area === s.id ? null : s.id
        this.renderChips()
        this.refresh()
        this.inputEl.focus()
      })
    }
  }

  /** Neu suchen nach kurzer Tipp-Pause; bis dahin bleibt die bisherige Liste stehen (kein Zwischenstand, kein Springen).
   * Leeres Feld sofort. */
  private refresh(keep = false): void {
    window.clearTimeout(this.timer)
    const q = this.query.trim()
    if (q === '') { this.full = true; this.render(keep); return }
    this.timer = window.setTimeout(() => this.complete(keep), FULL_TEXT_DELAY)
  }

  /** Volltext rechnen und in einem Schritt zeigen. */
  private complete(keep: boolean): void {
    window.clearTimeout(this.timer)
    this.timer = 0
    this.full = true
    this.words = this.plugin.search.index.matchedWords(this.query.trim())
    this.render(keep)
  }

  private render(keep: boolean): void {
    this.sections = paletteSections(this.query, this.area, this.source(), this.full)
    this.rows = this.sections.flatMap((s) => s.rows)
    this.selection = keep ? Math.min(this.selection, Math.max(this.rows.length - 1, 0)) : defaultSelection(this.sections)
    const notes = this.rows.filter((r) => r.kind === 'note' || r.kind === 'hit').length
    this.countEl.setText(this.query.trim() === '' ? '' : notes === 1 ? '1 Treffer' : `${notes} Treffer`)
    this.listEl.empty()
    this.rowEls = []
    if (this.rows.length === 0 || this.rows.every((r) => r.kind === 'create')) {
      const hint = this.query.trim() === ''
        ? this.area === 'text'
          ? 'Findet genau diese Wörter im Text der Notizen. Titel, Stichworte und Eigenschaften zählen nicht.'
          : 'Durchsucht Titel und Text aller Notizen. Kleine Tippfehler sind kein Problem.'
        : 'Keine Treffer'
      this.listEl.createDiv({ cls: 'notilla-pal-hint', text: hint })
    }
    for (const s of this.sections) {
      if (s.title) this.listEl.createDiv({ cls: 'notilla-pal-head', text: s.title })
      else this.listEl.createDiv({ cls: 'notilla-pal-gap' })
      for (const r of s.rows) this.rowEls.push(this.renderRow(r, this.rowEls.length))
    }
    this.mark()
    this.showStatus()
  }

  private showStatus(): void {
    const st = this.plugin.search
    if (st.ready) { this.statusEl.hide(); return }
    const p = st.progress()
    this.statusEl.show()
    this.statusEl.setText(`Suchverzeichnis wird aufgebaut … ${p.done} von ${p.total}`)
  }

  private excerptOf(path: string): Excerpt | null {
    const rec = this.plugin.search.record(path)
    if (!rec) return null
    if (this.area === 'text') return textExcerpt(rec.plain, this.query)
    // Satz: die genaue Wortfolge markieren, wenn sie da steht
    if (tokenize(this.query).length >= SENTENCE_WORDS) {
      const p = phraseExcerpt(rec.plain, this.query)
      if (p) return p
    }
    return wordExcerpt(rec.plain, this.words)
  }

  private renderRow(r: Row, i: number): HTMLElement {
    const el = this.listEl.createDiv({ cls: 'notilla-pal-row' })
    const line = el.createDiv({ cls: 'notilla-pal-line' })
    const icon = (name: string, cls = '') => setIcon(line.createSpan({ cls: 'notilla-pal-ricon ' + cls }), name)
    const detail = (text: string, ic?: string) => {
      if (text === '') return
      const d = line.createSpan({ cls: 'notilla-pal-detail' })
      if (ic) setIcon(d.createSpan(), ic)
      d.appendText(text)
    }
    switch (r.kind) {
      case 'recent': {
        icon('search')
        line.createSpan({ cls: 'notilla-pal-title', text: r.query })
        const x = line.createEl('button', { cls: 'notilla-pal-x', attr: { 'aria-label': 'Aus den letzten Suchanfragen löschen' } })
        setIcon(x, 'x')
        x.addEventListener('click', (e) => {
          e.stopPropagation()
          void this.plugin.store.update((d) => forgetSearch(d, r.query)).then(() => this.refresh(true))
        })
        break
      }
      case 'note':
      case 'hit': {
        icon('file-text')
        line.createSpan({ cls: 'notilla-pal-title', text: nameOf(r.path) })
        detail(folderOf(r.path), 'folder')
        if (r.kind === 'hit') {
          const e = this.excerptOf(r.path)
          if (e) appendMarked(el.createDiv({ cls: 'notilla-pal-excerpt' }), e.excerpt)
        }
        break
      }
      case 'keyword':
        icon('layers', 'is-accent')
        line.createSpan({ cls: 'notilla-pal-title', text: r.name })
        detail(r.count === 1 ? '1 Notiz' : `${r.count} Notizen`)
        break
      case 'folder':
        icon('folder')
        line.createSpan({ cls: 'notilla-pal-title', text: nameOf(r.path) })
        detail(folderOf(r.path), 'folder')
        break
      case 'task':
        icon(r.done ? 'square-check' : 'square', r.done ? 'is-done' : '')
        line.createSpan({ cls: 'notilla-pal-title' + (r.done ? ' is-done' : ''), text: r.text })
        detail(nameOf(r.path), 'file-text')
        break
      case 'attachment':
        icon('paperclip')
        line.createSpan({ cls: 'notilla-pal-title', text: nameOf(r.path) })
        detail(folderOf(r.path), 'folder')
        break
      case 'create':
        icon('file-plus', 'is-accent')
        line.createSpan({ cls: 'notilla-pal-title', text: `Neue Notiz „${r.title}“ erstellen` })
        break
    }
    el.addEventListener('click', (e) => { this.selection = i; void this.activate(Keymap.isModEvent(e) !== false) })
    return el
  }

  private mark(): void {
    this.rowEls.forEach((el, i) => el.toggleClass('is-selected', i === this.selection))
    this.rowEls[this.selection]?.scrollIntoView({ block: 'nearest' })
  }

  private onKey(e: KeyboardEvent): void {
    if (e.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (this.rows.length === 0) return
      const d = e.key === 'ArrowDown' ? 1 : -1
      this.selection = (this.selection + d + this.rows.length) % this.rows.length
      this.mark()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      // Schneller als die Tipp-Pause: erst fertig suchen, dann öffnen
      if (this.timer && this.query.trim() !== '') this.complete(false)
      void this.activate(e.metaKey || e.ctrlKey)
    }
  }

  private async activate(newTab: boolean): Promise<void> {
    const r = this.rows[this.selection]
    if (!r) return
    if (r.kind === 'recent') {
      this.inputEl.value = r.query
      this.query = r.query
      this.refresh()
      return
    }
    const q = this.query.trim()
    if (q !== '' && this.plugin.store.data.settings.rememberSearches) void this.plugin.store.update((d) => rememberSearch(d, q))
    const leaf = (): WorkspaceLeaf => this.app.workspace.getLeaf(newTab ? 'tab' : false)
    const match = r.kind === 'hit' ? this.excerptOf(r.path)?.match : undefined
    this.close()
    switch (r.kind) {
      case 'note':
      case 'hit':
      case 'attachment': {
        const f = this.app.vault.getFileByPath(r.path)
        if (!f) return
        const l = leaf()
        await l.openFile(f)
        if (match) reveal(l, match)
        break
      }
      case 'task': {
        const f = this.app.vault.getFileByPath(r.path)
        if (!f) return
        const l = leaf()
        await l.openFile(f, { eState: { line: r.line } })
        break
      }
      case 'keyword': await openKeywordPage(this.plugin, r.name, newTab); break
      case 'folder': revealFolder(this.plugin, r.path); break
      case 'create': await this.create(r.title, leaf); break
    }
  }

  private async create(title: string, leaf: () => WorkspaceLeaf): Promise<void> {
    const name = title.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim()
    if (name === '') return
    const parent = this.app.fileManager.getNewFileParent('')
    const path = normalizePath(`${parent.path === '/' ? '' : parent.path + '/'}${name}.md`)
    try {
      const existing = this.app.vault.getFileByPath(path)
      const f = existing ?? await this.app.vault.create(path, '')
      await leaf().openFile(f)
    } catch (e) {
      new Notice(`Notiz „${name}“ konnte nicht angelegt werden.`)
      console.error(e)
    }
  }
}

function appendMarked(el: HTMLElement, text: string): void {
  const re = new RegExp(`${MARK_OPEN}([^${MARK_CLOSE}]*)${MARK_CLOSE}`, 'g')
  let pos = 0
  for (const m of text.matchAll(re)) {
    el.appendText(text.slice(pos, m.index))
    el.createEl('mark', { text: m[1] ?? '' })
    pos = m.index + m[0].length
  }
  el.appendText(text.slice(pos))
}

/** Zur ersten Fundstelle springen (Groß/klein und Akzente egal). */
function reveal(leaf: WorkspaceLeaf, match: string): void {
  const view = leaf.view as MarkdownView
  const editor = view.getMode?.() === 'source' ? view.editor : undefined
  if (!editor) return
  const doc = editor.getValue()
  const at = foldSame(doc.normalize('NFC')).indexOf(foldSame(match.normalize('NFC')))
  if (at === -1) return
  const from = editor.offsetToPos(at), to = editor.offsetToPos(at + match.length)
  editor.setSelection(from, to)
  editor.scrollIntoView({ from, to }, true)
  editor.focus()
}

function revealFolder(plugin: NotillaPlugin, path: string): void {
  const folder = plugin.app.vault.getFolderByPath(path)
  const leaf = plugin.app.workspace.getLeavesOfType('file-explorer')[0]
  if (!(folder instanceof TFolder) || !leaf) return
  void plugin.app.workspace.revealLeaf(leaf)
  ;(leaf.view as unknown as { revealInFolder?: (f: TFolder | TFile) => void }).revealInFolder?.(folder)
}
