// Ansichten öffnen.
import type NotillaPlugin from '../main.ts'

export const VIEW_OVERVIEW = 'notilla-keywords'
export const VIEW_PAGE = 'notilla-keyword'

export async function openOverview(plugin: NotillaPlugin, newTab: boolean): Promise<void> {
  const ws = plugin.app.workspace
  const existing = ws.getLeavesOfType(VIEW_OVERVIEW)[0]
  if (existing && !newTab) {
    await ws.revealLeaf(existing)
    return
  }
  const leaf = ws.getLeaf(newTab ? 'tab' : false)
  await leaf.setViewState({ type: VIEW_OVERVIEW, active: true })
  await ws.revealLeaf(leaf)
}

/** Seite eines Stichworts im aktuellen Tab (Zurück führt zurück) oder in einem neuen. */
export async function openKeywordPage(plugin: NotillaPlugin, name: string, newTab: boolean): Promise<void> {
  const ws = plugin.app.workspace
  const leaf = ws.getLeaf(newTab ? 'tab' : false)
  await leaf.setViewState({ type: VIEW_PAGE, state: { name }, active: true })
  await ws.revealLeaf(leaf)
}
