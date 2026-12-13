// Alte Eigenschaft `schlagwörter` in allen Notizen auf `stichworte` umstellen, nur auf Oscars Klick.
import { Modal, Notice, Setting, type App, type TFile } from 'obsidian'
import { KEYWORD_KEY, KEYWORD_KEYS } from '../core/keywords.ts'
import { migrateKeywordsChange } from '../core/write.ts'
import type NotillaPlugin from '../main.ts'
import { applyToFile } from './writer.ts'

const OLD = new Set(KEYWORD_KEYS.filter((k) => k !== KEYWORD_KEY))
const fold = (k: string) => k.trim().normalize('NFC').toLowerCase()

/** Notizen, deren Kopf noch einen alten Schlüssel hat (laut Obsidians Verzeichnis). */
export function notesWithOldKey(app: App): TFile[] {
  return app.vault.getMarkdownFiles().filter((f) => {
    const fm = app.metadataCache.getFileCache(f)?.frontmatter
    return fm !== undefined && Object.keys(fm).some((k) => OLD.has(fold(k)))
  })
}

/** Obsidian soll die neue Eigenschaft als Liste zeigen (wie die alte). */
export function registerKeywordType(app: App): void {
  const types = (app as unknown as { metadataTypeManager?: { setType?: (k: string, t: string) => void; getAssignedType?: (k: string) => string | null } }).metadataTypeManager
  if (typeof types?.setType !== 'function') return
  if (typeof types.getAssignedType === 'function' && types.getAssignedType(KEYWORD_KEY)) return
  types.setType(KEYWORD_KEY, 'multitext')
}

class MigrateModal extends Modal {
  private readonly files: TFile[]
  private readonly onYes: () => void

  constructor(app: App, files: TFile[], onYes: () => void) {
    super(app)
    this.files = files
    this.onYes = onYes
  }

  override onOpen(): void {
    this.setTitle('Stichworte umstellen')
    const n = this.files.length
    this.contentEl.createEl('p', {
      text: `${n === 1 ? '1 Notiz hat' : `${n} Notizen haben`} die Stichworte noch unter „schlagwörter“. `
        + 'Sie werden unter „stichworte“ zusammengeführt. Die Stichworte selbst bleiben gleich. Notilla liest danach diese Notizen ohne Stichworte.',
    })
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText('Abbrechen').onClick(() => this.close()))
      .addButton((b) => b.setButtonText('Umstellen').setCta().onClick(() => { this.close(); this.onYes() }))
  }
}

export function migrateKeywords(plugin: NotillaPlugin): void {
  const files = notesWithOldKey(plugin.app)
  if (files.length === 0) { new Notice('Alle Notizen nutzen schon „stichworte“.'); return }
  new MigrateModal(plugin.app, files, () => void run(plugin, files)).open()
}

async function run(plugin: NotillaPlugin, files: TFile[]): Promise<void> {
  let done = 0
  let skipped = 0
  for (const f of files) {
    try {
      if (await applyToFile(plugin.app, f, migrateKeywordsChange)) done++
      else skipped++
    } catch (error: unknown) {
      skipped++
      console.error('Notilla: Umstellen fehlgeschlagen', f.path, error)
    }
  }
  new Notice(skipped === 0
    ? `${done} Notizen umgestellt.`
    : `${done} Notizen umgestellt, ${skipped} von Hand gepflegt oder nicht lesbar, die bleiben wie sie sind.`)
}
