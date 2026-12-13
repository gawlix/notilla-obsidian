// Canvas-Seite öffnen (Notilla: CanvasArea).
import type NotillaPlugin from '../main.ts'

export const VIEW_CANVASES = 'notilla-canvases'

/** Vorhandenen Tab zeigen oder im aktuellen bzw. neuen Tab öffnen. */
export async function openCanvases(plugin: NotillaPlugin, newTab: boolean): Promise<void> {
  const ws = plugin.app.workspace
  if (!newTab) {
    const existing = ws.getLeavesOfType(VIEW_CANVASES)[0]
    if (existing) { await ws.revealLeaf(existing); return }
  }
  const leaf = ws.getLeaf(newTab ? 'tab' : false)
  await leaf.setViewState({ type: VIEW_CANVASES, active: true })
  await ws.revealLeaf(leaf)
}
