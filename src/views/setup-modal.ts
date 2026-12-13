// Frage beim ersten Start in einem neuen Tresor: Was darf das Plugin an Obsidian ändern? (Oscar, 10.12.)
import { Modal, Notice, Setting } from 'obsidian'
import { applySetup, type SetupChoice } from '../core/data.ts'
import type NotillaPlugin from '../main.ts'

const ROWS: { key: keyof SetupChoice; name: string; desc: string }[] = [
  { key: 'attachmentsFixed', name: 'Anhänge in einen festen Ordner',
    desc: 'Neue Bilder und Dateien landen im Ordner „Anhänge“. Dafür stellt das Plugin Obsidians „Ordner für neue Anhänge“ um.' },
  { key: 'sidebar', name: 'Dateiliste im Notilla-Stil', desc: 'Die Dateiliste links bekommt Symbole, Pins und Stichworte.' },
  { key: 'hideFolders', name: 'Plugin-Ordner ausblenden',
    desc: 'Literatur, Projekte, Canvas, Anhänge und Tagesnotizen verschwinden aus dem Ordnerbaum. Du öffnest sie über ihr Symbol.' },
  { key: 'singleOpen', name: 'Jede Notiz nur einmal offen', desc: 'Ist eine Notiz schon offen, springst du zu ihrem Tab.' },
]

export class SetupModal extends Modal {
  private readonly plugin: NotillaPlugin
  private readonly choice: SetupChoice

  constructor(plugin: NotillaPlugin) {
    super(plugin.app)
    this.plugin = plugin
    const d = plugin.store.data
    // Erster Start: alles vorgeschlagen; später (Befehl „Einrichten“): der aktuelle Stand
    this.choice = d.setup === 'ask'
      ? { attachmentsFixed: true, sidebar: true, hideFolders: true, singleOpen: true }
      : { attachmentsFixed: d.settings.attachmentsFixed, sidebar: d.settings.sidebar, hideFolders: d.settings.hideFolders, singleOpen: d.settings.singleOpen }
  }

  override onOpen(): void {
    this.setTitle('Notilla einrichten')
    const el = this.contentEl
    el.createEl('p', { text: 'Was darf das Plugin in diesem Tresor ändern? Alles lässt sich später in den Einstellungen umschalten. Schaltest du das Plugin ab, stellt es Obsidians Einstellungen zurück.' })
    for (const row of ROWS) {
      new Setting(el).setName(row.name).setDesc(row.desc)
        .addToggle((t) => t.setValue(this.choice[row.key]).onChange((v) => { this.choice[row.key] = v }))
    }
    new Setting(el)
      .addButton((b) => b.setButtonText('Später fragen').onClick(() => this.close()))
      .addButton((b) => b.setButtonText('Übernehmen').setCta().onClick(() => {
        b.setDisabled(true)
        void this.save()
          .catch((e: unknown) => new Notice(`Einrichten fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`))
          .finally(() => this.close())
      }))
  }

  private async save(): Promise<void> {
    const p = this.plugin
    if (p.store.data.setup === 'done') {
      await p.store.update((d) => applySetup(d, this.choice)) // später über den Befehl „Einrichten“
    } else if (!await p.store.finishSetup(this.choice)) {
      new Notice('Die Einstellungen von deinem anderen Gerät sind inzwischen angekommen. Sie gelten.')
      return
    }
    const attach = await import('../services/attachment-folder.ts')
    await (this.choice.attachmentsFixed ? attach.applyAttachmentFolder(p) : attach.restoreAttachmentFolder(p))
    ;(await import('../services/keyword-migrate.ts')).registerKeywordType(p.app)
  }

  override onClose(): void {
    this.contentEl.empty()
  }
}
