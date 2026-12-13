// Jede Notiz nur einmal offen (ersetzt das Plugin Mononote): ist die Datei schon in einem anderen Tab offen,
// geht der neue Tab einen Schritt zurück (oder schließt sich, wenn er nichts davor hatte) und der vorhandene Tab kommt nach vorn.
import type { WorkspaceLeaf } from 'obsidian'
import { duplicateOf, type OpenLeaf } from '../core/single-open.ts'
import type NotillaPlugin from '../main.ts'

/** Teile eines Tabs, die nicht in den Typen stehen. */
interface LeafInternals { id?: string; history?: { backHistory?: unknown[]; back?: () => Promise<void> | void } }

function fileOf(leaf: WorkspaceLeaf): string | null {
  const view = leaf.view as unknown as { file?: { path?: unknown } | null }
  if (typeof view.file?.path === 'string') return view.file.path
  // Noch nicht geladene Tabs (seit Obsidian 1.7) kennen ihre Datei nur aus dem gespeicherten Zustand
  const state = leaf.getViewState().state as { file?: unknown } | undefined
  return typeof state?.file === 'string' ? state.file : null
}

export class SingleOpen {
  private readonly plugin: NotillaPlugin
  private busy = false
  private timer = 0

  constructor(plugin: NotillaPlugin) {
    this.plugin = plugin
  }

  start(): void {
    const p = this.plugin
    p.app.workspace.onLayoutReady(() => {
      const check = (): void => {
        window.clearTimeout(this.timer)
        this.timer = window.setTimeout(() => void this.check(), 0)
      }
      p.registerEvent(p.app.workspace.on('active-leaf-change', check))
      p.registerEvent(p.app.workspace.on('file-open', check))
    })
    p.register(() => window.clearTimeout(this.timer))
  }

  /** Tab, der dieselbe Datei in derselben Ansicht schon zeigt (für andere Teile des Plugins). */
  existing(path: string, type = 'markdown', except: WorkspaceLeaf | null = null): WorkspaceLeaf | null {
    const p = path.normalize('NFC')
    let found: WorkspaceLeaf | null = null
    this.plugin.app.workspace.iterateRootLeaves((l) => {
      if (found === null && l !== except && l.view.getViewType() === type && fileOf(l)?.normalize('NFC') === p) found = l
    })
    return found
  }

  private async check(): Promise<void> {
    const ws = this.plugin.app.workspace
    if (this.busy || !this.plugin.store.data.settings.singleOpen) return
    const active = ws.getMostRecentLeaf(ws.rootSplit)
    if (!active) return
    const byId = new Map<string, WorkspaceLeaf>()
    const leaves: OpenLeaf[] = []
    let n = 0
    const idOf = (l: WorkspaceLeaf): string => (l as unknown as LeafInternals).id ?? `leaf-${n++}`
    ws.iterateRootLeaves((l) => {
      const id = idOf(l)
      byId.set(id, l)
      leaves.push({ id, path: fileOf(l), main: true, type: l.view.getViewType() })
    })
    const activeId = [...byId].find(([, l]) => l === active)?.[0]
    if (activeId === undefined) return
    const otherId = duplicateOf(activeId, leaves)
    const other = otherId === null ? undefined : byId.get(otherId)
    if (!other) return
    this.busy = true
    try {
      const history = (active as unknown as LeafInternals).history
      if (history && Array.isArray(history.backHistory) && history.backHistory.length > 0 && typeof history.back === 'function') {
        await history.back()
      } else {
        active.detach()
      }
      ws.setActiveLeaf(other, { focus: true })
    } finally {
      this.busy = false
    }
  }
}
