// Einsortieren aus der Inbox: verschieben (mit Rückgängig), Stichwort setzen, löschen.
import { normalizePath, Notice, type TFile, type TFolder } from 'obsidian'
import { pushRecent, targetPath } from '../core/inbox.ts'
import { ensureKeywordChange } from '../core/write.ts'
import type NotillaPlugin from '../main.ts'
import { trashSafely } from '../services/trash.ts'
import { applyToFile } from '../services/writer.ts'

const UNDO_MS = 8000

/** Meldung „verschoben“ mit Knopf „Rückgängig“, der die Dateien zurück in die Inbox holt. */
export function movedNotice(plugin: NotillaPlugin, moved: TFile[], folderName: string): void {
  if (moved.length === 0) return
  const frag = document.createDocumentFragment()
  const text = moved.length === 1 ? `„${moved[0]!.basename}“ verschoben nach ${folderName}` : `${moved.length} Notizen verschoben nach ${folderName}`
  frag.createSpan({ text })
  const undo = frag.createEl('button', { cls: 'notilla-notice-undo', text: 'Rückgängig' })
  const notice = new Notice(frag, UNDO_MS)
  undo.addEventListener('click', (ev) => {
    ev.stopPropagation()
    notice.hide()
    void moveBack(plugin, moved)
  })
}

/** Gibt es im Ordner schon eine Datei mit diesem Namen (NFC verglichen)? */
function taken(folder: TFolder, name: string): boolean {
  const n = name.normalize('NFC')
  return folder.children.some((c) => c.name.normalize('NFC') === n)
}

/** Der echte Inbox-Ordner (kann auf der Platte NFD heißen). */
export function inboxFolder(plugin: NotillaPlugin): TFolder | null {
  const want = normalizePath(plugin.store.data.settings.inboxFolder).normalize('NFC')
  return plugin.app.vault.getAllFolders(false).find((f) => f.path.normalize('NFC') === want) ?? null
}

async function moveBack(plugin: NotillaPlugin, files: TFile[]): Promise<void> {
  const inbox = inboxFolder(plugin)
  if (!inbox) { new Notice('Der Inbox-Ordner fehlt.'); return }
  for (const f of files) {
    if (!plugin.app.vault.getFileByPath(f.path)) continue
    if (f.parent === inbox) continue
    const back = targetPath(f.path, inbox.path)
    if (taken(inbox, f.name)) { new Notice(`„${f.basename}“ liegt schon in der Inbox.`); continue }
    try { await plugin.app.fileManager.renameFile(f, back) } catch (e) {
      new Notice(`Zurückholen ging nicht: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
}

export async function moveNotes(plugin: NotillaPlugin, files: readonly TFile[], folder: TFolder): Promise<void> {
  const moved: TFile[] = []
  const dest = folder.isRoot() ? '' : folder.path
  for (const f of files) {
    if (f.parent === folder) continue
    const target = targetPath(f.path, dest)
    if (taken(folder, f.name)) {
      new Notice(`Dort gibt es schon eine Notiz mit diesem Namen: „${f.basename}“`)
      continue
    }
    try {
      await plugin.app.fileManager.renameFile(f, target)
      moved.push(f)
    } catch (e) {
      new Notice(`Verschieben ging nicht: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  if (moved.length === 0) return
  await plugin.store.update((d) => ({ ...d, inboxTargets: pushRecent(d.inboxTargets, dest.normalize('NFC')) }))
  movedNotice(plugin, moved, folder.isRoot() ? 'Tresor' : folder.name)
}

export async function trashNotes(plugin: NotillaPlugin, files: readonly TFile[]): Promise<void> {
  // Immer in einen Papierkorb, auch wenn in Obsidian „Endgültig löschen“ eingestellt ist
  for (const f of files) await trashSafely(plugin.app, f)
}

export async function addKeyword(plugin: NotillaPlugin, files: readonly TFile[], name: string): Promise<void> {
  for (const f of files) {
    const ok = await applyToFile(plugin.app, f, (doc) => ensureKeywordChange(doc, name))
    if (!ok) new Notice(`Stichwort ging bei „${f.basename}“ nicht.`)
  }
}
