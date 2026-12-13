// „Neues Stichwort“: Name eingeben, „Anlegen“. Neu → keywordNames, vorhanden → nur Seite öffnen.
import { Modal, Setting } from 'obsidian'
import type NotillaPlugin from '../main.ts'
import { createKeyword } from '../services/keyword-ops.ts'
import { openKeywordPage } from './open.ts'

export class NewKeywordModal extends Modal {
  private readonly plugin: NotillaPlugin
  private value = ''

  constructor(plugin: NotillaPlugin) {
    super(plugin.app)
    this.plugin = plugin
  }

  override onOpen(): void {
    this.setTitle('Neues Stichwort')
    let button: HTMLButtonElement | null = null
    new Setting(this.contentEl).setName('Name').addText((t) => {
      t.setPlaceholder('Stichwort').onChange((v) => {
        this.value = v
        if (button) button.disabled = v.trim() === ''
      })
      t.inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void this.create() }
      })
      window.setTimeout(() => t.inputEl.focus(), 0)
    })
    new Setting(this.contentEl).addButton((b) => {
      b.setButtonText('Anlegen').setCta().onClick(() => void this.create())
      button = b.buttonEl
      button.disabled = true
    })
  }

  private async create(): Promise<void> {
    if (this.value.trim() === '') return
    this.close()
    const name = await createKeyword(this.plugin, this.value)
    if (name !== null) await openKeywordPage(this.plugin, name, false)
  }

  override onClose(): void {
    this.contentEl.empty()
  }
}
