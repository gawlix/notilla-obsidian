// Aufgaben-Seite öffnen.
import type NotillaPlugin from '../main.ts'

export const VIEW_TASKS = 'notilla-tasks'

/** Vorhandenen Tab zeigen oder im aktuellen bzw. neuen Tab öffnen. */
export async function openTasks(plugin: NotillaPlugin, newTab: boolean): Promise<void> {
  const ws = plugin.app.workspace
  if (!newTab) {
    const existing = ws.getLeavesOfType(VIEW_TASKS)[0]
    if (existing) { await ws.revealLeaf(existing); return }
  }
  const leaf = ws.getLeaf(newTab ? 'tab' : false)
  await leaf.setViewState({ type: VIEW_TASKS, active: true })
  await ws.revealLeaf(leaf)
}
