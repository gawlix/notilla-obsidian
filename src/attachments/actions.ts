// Anhänge sammeln und löschen (immer in einen Papierkorb, nie endgültig).
import { Modal, Setting, type App, type TFile } from 'obsidian'
import { backlinkIndex, coverUsers, isAttachment, usersOf, type AttachmentRow } from '../core/attachments.ts'
import { trashSafely } from '../services/trash.ts'
import type NotillaPlugin from '../main.ts'

export function collectAttachments(plugin: NotillaPlugin): AttachmentRow[] {
  const { vault, metadataCache } = plugin.app
  const exclude = plugin.store.data.settings.excludeFolders
  const covers = coverUsers(plugin.literature.works(), (cover, from) => metadataCache.getFirstLinkpathDest(cover, from)?.path ?? null)
  const backlinks = backlinkIndex(metadataCache.resolvedLinks)
  const rows: AttachmentRow[] = []
  for (const f of vault.getFiles()) {
    if (!isAttachment(f.path, f.extension, exclude)) continue
    rows.push({
      path: f.path,
      name: f.name,
      ext: f.extension,
      mtime: f.stat.mtime,
      size: f.stat.size,
      usedIn: usersOf(backlinks, f.path, covers.get(f.path) ?? []),
    })
  }
  return rows
}

class DeleteModal extends Modal {
  private readonly row: AttachmentRow
  private readonly onYes: () => void

  constructor(app: App, row: AttachmentRow, onYes: () => void) {
    super(app)
    this.row = row
    this.onYes = onYes
  }

  override onOpen(): void {
    this.setTitle(`„${this.row.name}“ löschen?`)
    const n = this.row.usedIn.length
    const text = n > 0
      ? `Er wird in ${n === 1 ? '1 Notiz' : `${n} Notizen`} verwendet; dort steht dann „nicht gefunden“. Er kommt in den Papierkorb.`
      : 'Er kommt in den Papierkorb.'
    this.contentEl.createEl('p', { text })
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText('Abbrechen').onClick(() => this.close()))
      .addButton((b) => b.setButtonText('Löschen').setWarning().onClick(() => { this.close(); this.onYes() }))
  }
}

export function deleteAttachment(plugin: NotillaPlugin, row: AttachmentRow): void {
  const { vault } = plugin.app
  const file = vault.getFileByPath(row.path)
  if (!file) return
  new DeleteModal(plugin.app, row, () => void trashSafely(plugin.app, file)).open()
}
