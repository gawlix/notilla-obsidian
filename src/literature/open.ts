// Literatur-Ansichten öffnen.
import type NotillaPlugin from '../main.ts'

export const VIEW_LITERATURE = 'notilla-literature'
export const VIEW_WORK = 'notilla-work'

/** Übersicht (kind null) oder Seite einer Art; im aktuellen Tab (Zurück führt zurück) oder in einem neuen. */
export async function openLiterature(plugin: NotillaPlugin, kind: string | null, newTab: boolean): Promise<void> {
  const ws = plugin.app.workspace
  if (!newTab && kind === null) {
    const existing = ws.getLeavesOfType(VIEW_LITERATURE).find((l) => (l.view.getState() as { kind?: unknown }).kind == null)
    if (existing) { await ws.revealLeaf(existing); return }
  }
  const leaf = ws.getLeaf(newTab ? 'tab' : false)
  await leaf.setViewState({ type: VIEW_LITERATURE, state: { kind }, active: true })
  await ws.revealLeaf(leaf)
}

export async function openWork(plugin: NotillaPlugin, path: string, newTab: boolean): Promise<void> {
  const ws = plugin.app.workspace
  const leaf = ws.getLeaf(newTab ? 'tab' : false)
  await leaf.setViewState({ type: VIEW_WORK, state: { file: path }, active: true })
  await ws.revealLeaf(leaf)
}
