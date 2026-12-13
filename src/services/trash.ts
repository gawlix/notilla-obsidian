// Löschen im ganzen Plugin: immer mit Rückfrage und immer in einen Papierkorb (Obsidians oder den des Systems), nie
// endgültig, auch wenn in Obsidian „Endgültig löschen“ eingestellt ist.
import { Modal, Notice, Setting, type App, type TFile } from 'obsidian'
import { trashToSystem } from '../core/attachments.ts'

export async function trashSafely(app: App, file: TFile): Promise<boolean> {
  const vault = app.vault
  const getConfig = (vault as unknown as { getConfig?: (k: string) => unknown }).getConfig
  const option = typeof getConfig === 'function' ? getConfig.call(vault, 'trashOption') : undefined
  try {
    await vault.trash(file, trashToSystem(option))
    return true
  } catch (err: unknown) {
    new Notice(`Löschen ging nicht: ${err instanceof Error ? err.message : String(err)}`)
    return false
  }
}

/** Rückfrage, dann in den Papierkorb. `text`: was mit weggeht; der Satz zum Papierkorb kommt dazu. */
export class ConfirmTrashModal extends Modal {
  private readonly file: TFile
  private readonly title: string
  private readonly text: string
  private readonly onDone: (() => void) | undefined

  constructor(app: App, file: TFile, title: string, text: string, onDone?: () => void) {
    super(app)
    this.file = file
    this.title = title
    this.text = text
    this.onDone = onDone
  }

  override onOpen(): void {
    this.setTitle(this.title)
    this.contentEl.createEl('p', { text: `${this.text} Es kommt in den Papierkorb.`.trim() })
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText('Abbrechen').onClick(() => this.close()))
      .addButton((b) => b.setButtonText('Löschen').setWarning().onClick(() => {
        this.close()
        void trashSafely(this.app, this.file).then((ok) => { if (ok) this.onDone?.() })
      }))
  }

  override onClose(): void { this.contentEl.empty() }
}
