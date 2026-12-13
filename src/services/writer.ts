// Eine Änderung in eine Notiz schreiben: über den Editor, wenn sie offen ist (⌘Z geht), sonst atomar über vault.process.
import { MarkdownView, type App, type TFile } from 'obsidian'
import { applyChange, diffChange, isNoChange, type Change } from '../core/write.ts'

/** false: make lieferte null (Notiz wird nur gelesen, z. B. von Hand gepflegtes Frontmatter). */
export async function applyToFile(app: App, file: TFile, make: (doc: string) => Change | null): Promise<boolean> {
  for (const leaf of app.workspace.getLeavesOfType('markdown')) {
    const view = leaf.view
    if (!(view instanceof MarkdownView) || view.file?.path !== file.path) continue
    const editor = view.editor
    const change = make(editor.getValue())
    if (change === null) return false
    if (!isNoChange(change)) {
      editor.transaction({ changes: [{ from: editor.offsetToPos(change.from), to: editor.offsetToPos(change.to), text: change.insert }] })
    }
    return true
  }
  let ok = true
  await app.vault.process(file, (doc) => {
    const change = make(doc)
    if (change === null) { ok = false; return doc }
    return isNoChange(change) ? doc : applyChange(doc, change)
  })
  return ok
}

export type WriteResult = 'written' | 'same' | 'invalid'

/**
 * Neues Dokument schreiben (Literatur): nur der geänderte Teil, über den Editor, wenn die Notiz offen ist.
 * `make` liefert null bei ungültiger Eingabe; gleiches Dokument heißt nichts zu tun (oder nicht änderbar, z. B.
 * verschachteltes Frontmatter).
 */
export async function applyDoc(app: App, file: TFile, make: (doc: string) => string | null): Promise<WriteResult> {
  let result: WriteResult = 'same'
  const ok = await applyToFile(app, file, (doc) => {
    const next = make(doc)
    if (next === null) return null
    if (next !== doc) result = 'written'
    return diffChange(doc, next)
  })
  return ok ? result : 'invalid'
}
