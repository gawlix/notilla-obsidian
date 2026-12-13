// Anhänge-Seite öffnen.
import type NotillaPlugin from '../main.ts'

export const VIEW_ATTACHMENTS = 'notilla-attachments'

/** Vorhandenen Tab zeigen oder im aktuellen bzw. neuen Tab öffnen. */
export async function openAttachments(plugin: NotillaPlugin, newTab: boolean): Promise<void> {
  const ws = plugin.app.workspace
  if (!newTab) {
    const existing = ws.getLeavesOfType(VIEW_ATTACHMENTS)[0]
    if (existing) { await ws.revealLeaf(existing); return }
  }
  const leaf = ws.getLeaf(newTab ? 'tab' : false)
  await leaf.setViewState({ type: VIEW_ATTACHMENTS, active: true })
  await ws.revealLeaf(leaf)
}
