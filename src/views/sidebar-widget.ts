// Stichwort-Widget in der linken Seitenleiste (Entwurf Variante A): Kopf mit Zahl, Suche, Liste A–Z.
import { ItemView, type WorkspaceLeaf } from 'obsidian'
import type NotillaPlugin from '../main.ts'
import { KeywordList } from './keyword-list.ts'

export const VIEW_WIDGET = 'notilla-keyword-widget'

export class KeywordWidget extends ItemView {
  private readonly plugin: NotillaPlugin
  private list: KeywordList | null = null

  constructor(leaf: WorkspaceLeaf, plugin: NotillaPlugin) {
    super(leaf)
    this.plugin = plugin
  }

  getViewType(): string { return VIEW_WIDGET }
  getDisplayText(): string { return 'Stichworte' }
  override getIcon(): string { return 'tags' }

  override async onOpen(): Promise<void> {
    this.contentEl.empty()
    this.contentEl.addClass('notilla-widget-host')
    this.list = new KeywordList(this.plugin, this.contentEl, { showLiterature: true })
  }

  override async onClose(): Promise<void> {
    this.list?.destroy()
    this.list = null
  }
}

/** Beim ersten Start unter Obsidians Dateiliste legen; danach bleibt es, wo Oscar es hinschiebt. */
export async function placeWidget(plugin: NotillaPlugin): Promise<void> {
  const ws = plugin.app.workspace
  if (ws.getLeavesOfType(VIEW_WIDGET).length > 0) {
    if (!plugin.store.data.widgetPlaced) await plugin.store.update((d) => ({ ...d, widgetPlaced: true }))
    return
  }
  if (plugin.store.data.widgetPlaced) return
  const explorer = ws.getLeavesOfType('file-explorer')[0]
  const leaf = explorer ? ws.createLeafBySplit(explorer, 'horizontal') : ws.getLeftLeaf(false)
  if (!leaf) return
  await leaf.setViewState({ type: VIEW_WIDGET, active: false })
  await plugin.store.update((d) => ({ ...d, widgetPlaced: true }))
}
