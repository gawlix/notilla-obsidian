// Kleine Fenster der Werkseite: Cover wählen, Notiz verlinken, Fundstelle, Text eingeben.
import { FuzzySuggestModal, Modal, normalizePath, Notice, type TFile } from 'obsidian'
import { coverFileName } from '../core/literature/cover-link.ts'
import { setCoverDoc, setTextDoc } from '../core/literature/edit.ts'
import { cleanTitle } from '../core/literature/work-page.ts'
import { CoverError, coverCaption, fetchCover, type CoverResult } from './cover-fetch.ts'
import type { Work } from '../core/literature/work.ts'
import { addQuelleDoc } from '../core/literature/zettel.ts'
import type NotillaPlugin from '../main.ts'
import { writeWork } from './actions.ts'

const IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg', 'heic'])

class CoverModal extends FuzzySuggestModal<TFile> {
  private readonly plugin: NotillaPlugin
  private readonly work: Work

  constructor(plugin: NotillaPlugin, work: Work) {
    super(plugin.app)
    this.plugin = plugin
    this.work = work
    this.setPlaceholder('Bild aus dem Tresor wählen …')
  }

  getItems(): TFile[] {
    return this.app.vault.getFiles().filter((f) => IMAGE.has(f.extension.toLowerCase()))
      .sort((a, b) => b.stat.mtime - a.stat.mtime)
  }

  getItemText(f: TFile): string { return f.path }

  onChooseItem(f: TFile): void {
    void writeWork(this.plugin, this.work.path, (doc) => setCoverDoc(doc, `[[${f.path}]]`), { what: 'Das Cover', key: 'cover' })
  }
}

/** „Cover ändern …“: Coverlink (Entwurf L1) mit Reiter „Aus dem Tresor“. */
export function pickCover(plugin: NotillaPlugin, w: Work): void {
  new CoverLinkModal(plugin, w).open()
}

class CoverLinkModal extends Modal {
  private readonly plugin: NotillaPlugin
  private readonly work: Work
  private result: CoverResult | null = null
  private preview: string | null = null
  private run = 0
  private takeTitle = false
  private takeAuthor = false
  private timer = 0
  private closed = false

  constructor(plugin: NotillaPlugin, work: Work) {
    super(plugin.app)
    this.plugin = plugin
    this.work = work
  }

  override onOpen(): void {
    this.setTitle('Cover ändern')
    this.modalEl.addClass('notilla-coverlink')
    const el = this.contentEl
    const tabs = el.createDiv({ cls: 'notilla-coverlink-tabs', attr: { role: 'tablist' } })
    tabs.createEl('button', { cls: 'is-active', text: 'Aus Link', attr: { role: 'tab', 'aria-selected': 'true' } })
    const vault = tabs.createEl('button', { text: 'Aus dem Tresor', attr: { role: 'tab', 'aria-selected': 'false' } })
    vault.addEventListener('click', () => { this.close(); new CoverModal(this.plugin, this.work).open() })

    const input = el.createEl('input', { type: 'url', cls: 'notilla-coverlink-input', attr: { placeholder: 'Link zu Bild, Video, Webseite oder PDF', 'aria-label': 'Link' } })
    const status = el.createDiv({ cls: 'notilla-coverlink-status', attr: { 'aria-live': 'polite' } })
    const box = el.createDiv({ cls: 'notilla-coverlink-result' })
    const folder = this.plugin.store.data.settings.attachmentFolder
    el.createDiv({ cls: 'notilla-coverlink-note', text: `Wird in „${folder}“ gespeichert, höchstens 1600 px` })
    const buttons = el.createDiv({ cls: 'modal-button-container' })
    buttons.createEl('button', { text: 'Abbrechen' }).addEventListener('click', () => this.close())
    const ok = buttons.createEl('button', { cls: 'mod-cta', text: 'Cover übernehmen' })
    ok.disabled = true
    ok.addEventListener('click', () => void this.save(ok))

    const go = (): void => {
      window.clearTimeout(this.timer)
      const value = input.value.trim()
      if (value === '') { this.show(box, status, ok, null, ''); return }
      const id = ++this.run
      status.setText('Lädt …')
      status.removeClass('is-error')
      ok.disabled = true
      fetchCover(value).then(
        (r) => { if (id === this.run) this.show(box, status, ok, r, '') },
        (e: unknown) => { if (id === this.run) this.show(box, status, ok, null, e instanceof CoverError ? e.message : 'Der Link ließ sich nicht laden.') },
      )
    }
    input.addEventListener('input', () => {
      // altes Ergebnis gilt nicht mehr: sonst speichert Enter das Bild des vorigen Links
      window.clearTimeout(this.timer)
      this.run++
      this.result = null
      ok.disabled = true
      this.timer = window.setTimeout(go, 600)
    })
    input.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' || ev.isComposing) return
      ev.preventDefault()
      if (this.result !== null && !ok.disabled) void this.save(ok)
      else go()
    })
    window.setTimeout(() => input.focus(), 0)
  }

  private show(box: HTMLElement, status: HTMLElement, ok: HTMLButtonElement, r: CoverResult | null, error: string): void {
    if (this.closed) return
    this.result = r
    if (this.preview !== null) { URL.revokeObjectURL(this.preview); this.preview = null }
    box.empty()
    status.setText(error)
    status.toggleClass('is-error', error !== '')
    ok.disabled = r === null
    if (r === null) return
    status.setText('Bild gefunden')
    this.preview = URL.createObjectURL(new Blob([r.image.data], { type: r.image.ext === 'png' ? 'image/png' : 'image/jpeg' }))
    const fig = box.createDiv({ cls: 'notilla-coverlink-preview' })
    fig.createEl('img', { attr: { src: this.preview, alt: 'Vorschaubild' } })
    fig.createDiv({ cls: 'notilla-coverlink-caption', text: coverCaption(r) })
    this.takeTitle = false
    this.takeAuthor = false
    if (r.title === undefined && r.author === undefined) return
    const extra = box.createDiv({ cls: 'notilla-coverlink-extra' })
    extra.createDiv({ cls: 'notilla-coverlink-extra-head', text: 'Gefunden auch:' })
    const check = (label: string, set: (v: boolean) => void): void => {
      const row = extra.createEl('label', { cls: 'notilla-coverlink-check' })
      const cb = row.createEl('input', { type: 'checkbox' })
      row.createSpan({ text: label })
      cb.addEventListener('change', () => set(cb.checked))
    }
    if (r.title !== undefined && r.title !== this.work.title) check(`Titel übernehmen: „${r.title}“`, (v) => { this.takeTitle = v })
    const who = r.source === 'youtube' || r.source === 'vimeo' ? 'Kanal' : 'Autor'
    if (r.author !== undefined && r.author !== this.work.author) check(`${who} übernehmen: „${r.author}“`, (v) => { this.takeAuthor = v })
  }

  private async save(ok: HTMLButtonElement): Promise<void> {
    const r = this.result
    if (r === null) return
    const takeTitle = this.takeTitle && r.title !== undefined
    const author = this.takeAuthor ? r.author : undefined
    ok.disabled = true
    const vault = this.app.vault
    const folder = normalizePath(this.plugin.store.data.settings.attachmentFolder)
    try {
      if (!vault.getAbstractFileByPath(folder)) await vault.createFolder(folder).catch(() => undefined)
      const title = takeTitle && r.title !== undefined ? r.title : this.work.title
      const name = this.freeName(coverFileName(title, r.image.ext))
      const image = await vault.createBinary(normalizePath(`${folder}/${name}`), r.image.data)
      const written = await writeWork(this.plugin, this.work.path, (doc) => {
        const withCover = setCoverDoc(doc, `[[${image.path}]]`)
        return author === undefined ? withCover : setTextDoc(withCover, 'autor', author)
      }, { what: 'Das Cover', key: 'cover' })
      if (!written) { await this.app.fileManager.trashFile(image); ok.disabled = false; return }
      if (takeTitle && r.title !== undefined) {
        // Das Cover ist da; scheitert nur das Umbenennen, nicht noch einmal speichern lassen
        await this.rename(r.title).catch((e: unknown) => {
          new Notice(`Cover gespeichert, aber der Titel ließ sich nicht ändern: ${e instanceof Error ? e.message : String(e)}`)
        })
      }
      this.close()
    } catch (e) {
      ok.disabled = false
      new Notice(`Das Cover ließ sich nicht speichern: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  /** Name, den es im Tresor noch nicht gibt (das Cover steht nur mit Namen in der Notiz). */
  private freeName(name: string): string {
    const dot = name.lastIndexOf('.')
    const stem = name.slice(0, dot)
    const ext = name.slice(dot)
    const taken = new Set(this.app.vault.getFiles().map((f) => f.name.normalize('NFC').toLowerCase()))
    let candidate = name
    for (let i = 2; taken.has(candidate.normalize('NFC').toLowerCase()); i++) candidate = `${stem} ${i}${ext}`
    return candidate
  }

  private async rename(raw: string): Promise<void> {
    // kein Punkt am Anfang (versteckte Datei), nicht zu lang für das Dateisystem
    const title = [...cleanTitle(raw).replace(/^\.+/, '')].slice(0, 120).join('').trim()
    const file = this.app.vault.getFileByPath(this.work.path)
    if (!file || title === '' || title === this.work.title) return
    const parent = file.parent?.path ?? ''
    const target = normalizePath(parent === '' || parent === '/' ? `${title}.md` : `${parent}/${title}.md`)
    if (this.app.vault.getFiles().some((f) => f.path.normalize('NFC').toLowerCase() === target.normalize('NFC').toLowerCase())) { new Notice(`„${title}“ gibt es schon. Der Titel bleibt.`); return }
    await this.app.fileManager.renameFile(file, target)
  }

  override onClose(): void {
    this.closed = true
    window.clearTimeout(this.timer)
    this.run++
    if (this.preview !== null) URL.revokeObjectURL(this.preview)
    this.contentEl.empty()
  }
}

class LinkNoteModal extends FuzzySuggestModal<TFile> {
  private readonly plugin: NotillaPlugin
  private readonly work: Work

  constructor(plugin: NotillaPlugin, work: Work) {
    super(plugin.app)
    this.plugin = plugin
    this.work = work
    this.setPlaceholder('Notiz suchen')
  }

  getItems(): TFile[] {
    const lit = this.plugin.literature
    return this.app.vault.getMarkdownFiles().filter((f) => !lit.isWork(f.path)).sort((a, b) => b.stat.mtime - a.stat.mtime)
  }

  getItemText(f: TFile): string { return f.basename }

  /** Kürzester eindeutiger Link aufs Werk, wie Obsidian ihn bildet (gleichnamige Notizen anderswo: mit Pfad). */
  private linkTo(from: string): string | undefined {
    const work = this.app.vault.getFileByPath(this.work.path)
    return work ? this.app.metadataCache.fileToLinktext(work, from, true) : undefined
  }

  onChooseItem(f: TFile): void {
    void writeWork(this.plugin, f.path, (doc) => addQuelleDoc(doc, this.work.path, this.linkTo(f.path)), { what: 'Die Verbindung' })
  }
}

/** „Notiz verlinken …“: setzt `quelle` in einer vorhandenen Notiz; sie bleibt, wo sie ist. */
export function linkNote(plugin: NotillaPlugin, w: Work): void {
  new LinkNoteModal(plugin, w).open()
}

/** Ein Feld mit Übernehmen (Fundstelle, Fortschritt, Plattform „Andere …“). */
export class TextPrompt extends Modal {
  private readonly label: string
  private readonly value: string
  private readonly placeholder: string
  private readonly onDone: (v: string) => boolean | Promise<boolean>
  private readonly prefix: string

  constructor(plugin: NotillaPlugin, o: { title: string; value: string; placeholder?: string; prefix?: string; onDone: (v: string) => boolean | Promise<boolean> }) {
    super(plugin.app)
    this.label = o.title
    this.value = o.value
    this.placeholder = o.placeholder ?? ''
    this.prefix = o.prefix ?? ''
    this.onDone = o.onDone
  }

  override onOpen(): void {
    this.setTitle(this.label)
    const row = this.contentEl.createDiv({ cls: 'notilla-prompt-row' })
    if (this.prefix !== '') row.createSpan({ cls: 'notilla-prompt-prefix', text: this.prefix })
    const input = row.createEl('input', { type: 'text', value: this.value, attr: { placeholder: this.placeholder } })
    const foot = this.contentEl.createDiv({ cls: 'modal-button-container' })
    foot.createEl('button', { text: 'Abbrechen' }).addEventListener('click', () => this.close())
    const ok = foot.createEl('button', { cls: 'mod-cta', text: 'Übernehmen' })
    const done = async (): Promise<void> => { if (await this.onDone(input.value)) this.close() }
    ok.addEventListener('click', () => void done())
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void done() } })
    window.setTimeout(() => { input.focus(); input.select() }, 0)
  }
}
