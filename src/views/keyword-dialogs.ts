// Dialoge „Stichwort umbenennen“ und „Stichwort löschen“.
import { Modal, Notice, Setting } from 'obsidian'
import { countLabel } from '../core/labels.ts'
import { normalizeKey } from '../core/keywords.ts'
import type NotillaPlugin from '../main.ts'
import { deleteKeyword, renameKeyword, type OpResult } from '../services/keyword-ops.ts'

function report(done: string, r: OpResult): void {
  const skipped = r.skipped.length
  new Notice(skipped === 0 ? done : `${done} ${countLabel(skipped)} nicht geändert, weil das Stichwort dort von Hand gepflegt ist.`, skipped ? 8000 : 4000)
}

export class RenameKeywordModal extends Modal {
  private readonly plugin: NotillaPlugin
  private readonly oldName: string
  private value: string

  constructor(plugin: NotillaPlugin, name: string) {
    super(plugin.app)
    this.plugin = plugin
    this.oldName = name
    this.value = name
  }

  override onOpen(): void {
    this.setTitle('Stichwort umbenennen')
    const n = this.plugin.index.entry(this.oldName)?.paths.length ?? 0
    const hint = this.contentEl.createEl('p', { cls: 'setting-item-description' })
    const update = () => {
      const other = this.plugin.index.entry(this.value.trim())
      const merge = other !== undefined && other.id !== normalizeKey(this.oldName)
      hint.setText(merge
        ? `„${other.name}“ gibt es schon. Beide werden zu einem Stichwort zusammengeführt.`
        : n === 0 ? 'Steht in keiner Notiz.' : `Ändert sich in ${countLabel(n)} mit.`)
    }
    let button: HTMLButtonElement | null = null
    new Setting(this.contentEl).setName('Neuer Name').addText((t) => {
      t.setValue(this.oldName).onChange((v) => {
        this.value = v
        if (button) button.disabled = v.trim() === '' || v.trim().normalize('NFC') === this.oldName
        update()
      })
      t.inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!button?.disabled) void this.run() }
      })
      window.setTimeout(() => { t.inputEl.focus(); t.inputEl.select() }, 0)
    })
    this.contentEl.appendChild(hint)
    update()
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText('Abbrechen').onClick(() => this.close()))
      .addButton((b) => {
        b.setButtonText('Umbenennen').setCta().onClick(() => void this.run())
        button = b.buttonEl
        button.disabled = true
      })
  }

  private async run(): Promise<void> {
    const name = this.value.trim().normalize('NFC')
    if (name === '') return
    this.close()
    const r = await renameKeyword(this.plugin, this.oldName, name)
    report(`„${this.oldName}“ heißt jetzt „${name}“.`, r)
  }

  override onClose(): void { this.contentEl.empty() }
}

export class DeleteKeywordModal extends Modal {
  private readonly plugin: NotillaPlugin
  private readonly name: string

  constructor(plugin: NotillaPlugin, name: string) {
    super(plugin.app)
    this.plugin = plugin
    this.name = name
  }

  override onOpen(): void {
    this.setTitle('Stichwort löschen')
    const n = this.plugin.index.entry(this.name)?.paths.length ?? 0
    this.contentEl.createEl('p', {
      text: n === 0
        ? `„${this.name}“ steht in keiner Notiz und wird aus der Liste entfernt.`
        : `„${this.name}“ wird aus ${countLabel(n)} entfernt. Die Notizen selbst bleiben.`,
    })
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText('Abbrechen').onClick(() => this.close()))
      .addButton((b) => b.setButtonText('Löschen').setWarning().onClick(() => void this.run()))
  }

  private async run(): Promise<void> {
    this.close()
    const r = await deleteKeyword(this.plugin, this.name)
    report(`„${this.name}“ ist gelöscht.`, r)
  }

  override onClose(): void { this.contentEl.empty() }
}
