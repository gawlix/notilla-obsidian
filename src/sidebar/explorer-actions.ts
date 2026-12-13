// Was die Knöpfe und das Menü „⋯“ in der Dateiliste auslösen. Interne Obsidian-Teile nur nach Prüfung; fehlt etwas,
// passiert still nichts.
import type { App, Menu, View, WorkspaceLeaf } from 'obsidian'

interface ExplorerView extends View {
  sortOrder?: string
  setSortOrder?: (order: string) => void
  tree?: { setCollapseAll?: (collapsed: boolean) => void }
  revealInFolder?: (file: unknown) => void
  fileItems?: Record<string, { setCollapsed?: (collapsed: boolean) => void } | undefined>
}

const explorer = (leaf: WorkspaceLeaf) => leaf.view as ExplorerView

export function runCommand(app: App, id: string): boolean {
  const commands = (app as unknown as { commands?: { executeCommandById?: (id: string) => boolean } }).commands
  return typeof commands?.executeCommandById === 'function' ? commands.executeCommandById(id) : false
}

/** Obsidians eigener Knopf in der versteckten Symbolreihe (0 neue Notiz, 1 neuer Ordner, 2 Sortieren, 3 Ausklappen). */
function original(leaf: WorkspaceLeaf, index: number): HTMLElement | null {
  const buttons = leaf.view.containerEl.querySelectorAll<HTMLElement>('.nav-header .nav-buttons-container > .clickable-icon')
  return buttons[index] ?? null
}

export function newNote(app: App, leaf: WorkspaceLeaf): void {
  if (!runCommand(app, 'file-explorer:new-file')) original(leaf, 0)?.click()
}

export function newFolder(leaf: WorkspaceLeaf): void {
  original(leaf, 1)?.click()
}

const SORTS: ReadonlyArray<[string, string]> = [
  ['alphabetical', 'Dateiname (A bis Z)'],
  ['alphabeticalReverse', 'Dateiname (Z bis A)'],
  ['byModifiedTime', 'Geändert (neu zuerst)'],
  ['byModifiedTimeReverse', 'Geändert (alt zuerst)'],
  ['byCreatedTime', 'Erstellt (neu zuerst)'],
  ['byCreatedTimeReverse', 'Erstellt (alt zuerst)'],
]

/** Die sechs Reihenfolgen der Dateiliste; false, wenn Obsidian das Umstellen nicht anbietet. */
export function fillSortMenu(menu: Menu, leaf: WorkspaceLeaf): boolean {
  const view = explorer(leaf)
  const set = view.setSortOrder
  if (typeof set !== 'function') return false
  for (const [id, title] of SORTS) {
    menu.addItem((i) => i.setTitle(title).setChecked(view.sortOrder === id).onClick(() => set.call(view, id)))
  }
  return true
}

export function setCollapsedAll(leaf: WorkspaceLeaf, collapsed: boolean): void {
  const fn = explorer(leaf).tree?.setCollapseAll
  if (typeof fn === 'function') fn.call(explorer(leaf).tree, collapsed)
  else original(leaf, 3)?.click()
}

export function revealActive(app: App): void {
  runCommand(app, 'file-explorer:reveal-active-file')
}

/** Ordner im Baum zeigen und aufklappen. */
export function revealFolder(app: App, leaf: WorkspaceLeaf, path: string): void {
  const folder = app.vault.getFolderByPath(path)
  if (!folder) return
  const view = explorer(leaf)
  if (typeof view.revealInFolder === 'function') view.revealInFolder(folder)
  const item = view.fileItems?.[path]
  if (typeof item?.setCollapsed === 'function') item.setCollapsed(false)
}
