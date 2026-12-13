// Projekte-Seite und Projektseite öffnen.
import type NotillaPlugin from '../main.ts'

export const VIEW_PROJECTS = 'notilla-projects'
export const VIEW_PROJECT = 'notilla-project'

/** Vorhandenen Tab zeigen oder im aktuellen bzw. neuen Tab öffnen. */
export async function openProjects(plugin: NotillaPlugin, newTab: boolean): Promise<void> {
  const ws = plugin.app.workspace
  if (!newTab) {
    const existing = ws.getLeavesOfType(VIEW_PROJECTS)[0]
    if (existing) { await ws.revealLeaf(existing); return }
  }
  const leaf = ws.getLeaf(newTab ? 'tab' : false)
  await leaf.setViewState({ type: VIEW_PROJECTS, active: true })
  await ws.revealLeaf(leaf)
}

/** Projektseite zur Hauptnotiz `path` im aktuellen oder einem neuen Tab. */
export async function openProject(plugin: NotillaPlugin, path: string, newTab: boolean): Promise<void> {
  const ws = plugin.app.workspace
  const leaf = ws.getLeaf(newTab ? 'tab' : false)
  await leaf.setViewState({ type: VIEW_PROJECT, active: true, state: { path } })
  await ws.revealLeaf(leaf)
}
