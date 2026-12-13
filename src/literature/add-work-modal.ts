// „+ Quelle hinzufügen“ in schlicht (Teil 3): Titel, Art, Status, Autor, Jahr. Teil 4 baut es zu Notillas Fenster aus.
import { Modal, normalizePath, Notice } from 'obsidian'
import { newWorkDoc, yearHint } from '../core/literature/edit.ts'
import { kindInfo, statusChoices, statusLabel, type Status } from '../core/literature/kinds.ts'
import type NotillaPlugin from '../main.ts'
import { kindChoices, today } from './actions.ts'
import { openWork } from './open.ts'
import { cleanTitle } from '../core/literature/work-page.ts'

export { cleanTitle }


export class AddWorkModal extends Modal {
  private readonly plugin: NotillaPlugin
  private kind: string | null
  private status: Status | null = 'vorgemerkt'

  constructor(plugin: NotillaPlugin, kind: string | null) {
    super(plugin.app)
    this.plugin = plugin
    this.kind = kind
  }

  override onOpen(): void {
    const custom = this.plugin.literature.custom()
    this.modalEl.addClass('notilla-add-work')
    this.setTitle('Quelle hinzufügen')
    const c = this.contentEl
    const title = c.createEl('input', { type: 'text', cls: 'notilla-add-title', attr: { placeholder: this.placeholder(), 'aria-label': 'Titel' } })
    const row = c.createDiv({ cls: 'notilla-add-row' })
    const author = row.createEl('input', { type: 'text', attr: { placeholder: 'Autor', 'aria-label': 'Autor' } })
    const year = row.createEl('input', { type: 'text', attr: { placeholder: 'Jahr', inputmode: 'numeric', 'aria-label': 'Jahr', maxlength: '4' } })
    const hint = c.createDiv({ cls: 'notilla-add-hint' })
    const chips = c.createDiv({ cls: 'notilla-add-chips' })

    const kindSel = chips.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Art' } })
    kindSel.createEl('option', { value: '', text: 'Art wählen' })
    for (const id of kindChoices(this.plugin)) kindSel.createEl('option', { value: id, text: kindInfo(id, custom)?.singular ?? id })
    kindSel.value = this.kind ?? ''
    const statusSel = chips.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Status' } })
    const fillStatus = (): void => {
      statusSel.empty()
      const choices = statusChoices(this.kind, null, custom)
      if (this.status !== null && !choices.includes(this.status)) this.status = choices[0] ?? null
      for (const s of choices) statusSel.createEl('option', { value: s, text: statusLabel(s, this.kind, custom) })
      statusSel.createEl('option', { value: '', text: 'Ohne Status' })
      statusSel.value = this.status ?? ''
    }
    fillStatus()
    kindSel.addEventListener('change', () => {
      this.kind = kindSel.value === '' ? null : kindSel.value
      title.placeholder = this.placeholder()
      fillStatus()
    })
    statusSel.addEventListener('change', () => { this.status = statusSel.value === '' ? null : statusSel.value as Status })
    year.addEventListener('input', () => hint.setText(yearHint(year.value) ?? ''))

    const foot = c.createDiv({ cls: 'notilla-add-foot' })
    foot.createSpan({ cls: 'notilla-add-keys', text: '⌘↩ hinzufügen · Esc abbrechen' })
    const cancel = foot.createEl('button', { text: 'Abbrechen' })
    cancel.addEventListener('click', () => this.close())
    const ok = foot.createEl('button', { cls: 'mod-cta', text: 'Ins Regal stellen' })
    const submit = (): void => void this.submit(title.value, author.value, year.value, hint)
    ok.addEventListener('click', submit)
    c.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing && (e.metaKey || e.ctrlKey || e.target === title)) { e.preventDefault(); submit() }
    })
    window.setTimeout(() => title.focus(), 0)
  }

  private placeholder(): string {
    const info = this.kind === null ? null : kindInfo(this.kind, this.plugin.literature.custom())
    return info ? `Titel ${info.base === 'serie' ? 'der Serie' : `des ${info.singular === 'Buch' ? 'Buchs' : info.singular}`}` : 'Titel'
  }

  private async submit(rawTitle: string, author: string, year: string, hint: HTMLElement): Promise<void> {
    const title = cleanTitle(rawTitle)
    if (title === '') { hint.setText('Bitte einen Titel eingeben.'); return }
    // Ohne Art zählt eine Notiz nicht als Quelle (Oscar, 10.12.)
    if (this.kind === null) { hint.setText('Bitte eine Art wählen.'); return }
    if (yearHint(year) !== null) { hint.setText(yearHint(year) ?? ''); return }
    const folder = normalizePath(this.plugin.store.data.settings.literatureFolder)
    const path = normalizePath(`${folder}/${title}.md`)
    const vault = this.app.vault
    if (vault.getAbstractFileByPath(path) || vault.getAbstractFileByPath(path.normalize('NFD'))) {
      hint.setText(`„${title}“ gibt es schon.`)
      return
    }
    try {
      if (!vault.getFolderByPath(folder)) await vault.createFolder(folder)
      const doc = newWorkDoc({ kind: this.kind, status: this.status, author, year, today: today() })
      await vault.create(path, doc)
      this.close()
      await openWork(this.plugin, path, false)
    } catch (e) {
      new Notice(`Die Quelle konnte nicht angelegt werden: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
}
