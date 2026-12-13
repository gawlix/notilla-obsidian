// Obsidians Dateiliste im Notilla-Stil (Entwurf Variante C): Knopfleiste oben, Obsidians Symbolreihe hinter „⋯“.
// Die Dateiliste selbst bleibt Obsidians; das Plugin hängt nur eigene Teile davor und dahinter und räumt sie beim
// Abschalten wieder weg.
import { Menu, setIcon, setTooltip, type WorkspaceLeaf } from 'obsidian'
import type NotillaPlugin from '../main.ts'
import { fillSortMenu, newFolder, newNote, revealActive, setCollapsedAll } from './explorer-actions.ts'

const SKINNED = 'notilla-skinned'

/** Teile einer umgebauten Dateiliste. */
export interface SkinParts {
  leaf: WorkspaceLeaf
  top: HTMLElement
  bottom: HTMLElement
}

export class ExplorerSkin {
  private readonly plugin: NotillaPlugin
  private readonly parts = new Map<HTMLElement, SkinParts>()
  private readonly observers = new Map<HTMLElement, MutationObserver>()
  private frame = 0
  /** Für Task 8: zeichnet Pins, Stichworte und „Mehr“ in die Teile. */
  onBuild: ((parts: SkinParts) => void) | null = null
  onRemove: ((parts: SkinParts) => void) | null = null
  /** „Seitenleiste anpassen …“ im Menü „⋯“, wenn gesetzt. */
  onCustomize: (() => void) | null = null

  constructor(plugin: NotillaPlugin) {
    this.plugin = plugin
  }

  start(): void {
    const p = this.plugin
    p.app.workspace.onLayoutReady(() => this.sync())
    p.registerEvent(p.app.workspace.on('layout-change', () => this.schedule()))
    p.register(p.store.onChange(() => this.schedule()))
    p.register(() => {
      window.cancelAnimationFrame(this.frame)
      for (const o of this.observers.values()) o.disconnect()
      this.observers.clear()
      for (const host of [...this.parts.keys()]) this.remove(host)
    })
  }

  /** Alle Teile, z. B. zum Neuzeichnen der Pins. */
  all(): SkinParts[] {
    return [...this.parts.values()]
  }

  private schedule(): void {
    window.cancelAnimationFrame(this.frame)
    this.frame = window.requestAnimationFrame(() => this.sync())
  }

  private sync(): void {
    const on = this.plugin.store.data.settings.sidebar
    const live = new Set<HTMLElement>()
    for (const leaf of this.plugin.app.workspace.getLeavesOfType('file-explorer')) {
      // Der Rahmen bleibt, auch wenn Obsidian die Dateiliste erst später lädt (verzögerte Ansicht)
      const host = (leaf as unknown as { containerEl?: HTMLElement }).containerEl ?? leaf.view.containerEl
      live.add(host)
      if (!on) { this.remove(host); continue }
      if (!this.observers.has(host)) {
        const o = new MutationObserver(() => { if (!this.intact(host)) this.schedule() })
        o.observe(host, { childList: true, subtree: true })
        this.observers.set(host, o)
      }
      this.ensure(leaf, host)
    }
    for (const [host, o] of this.observers) {
      if (live.has(host) && on) continue
      o.disconnect()
      this.observers.delete(host)
      this.remove(host)
    }
  }

  /** Stehen unsere Teile noch an ihrem Platz? */
  private intact(host: HTMLElement): boolean {
    const parts = this.parts.get(host)
    if (!parts) return host.querySelector('.nav-files-container') === null
    return parts.top.isConnected && parts.bottom.isConnected
  }

  private ensure(leaf: WorkspaceLeaf, host: HTMLElement): void {
    const files = host.querySelector<HTMLElement>('.nav-files-container')
    const content = files?.parentElement
    if (!files || !content) return
    const old = this.parts.get(host)
    if (old && old.top.isConnected && old.bottom.isConnected && old.leaf === leaf) return
    if (old) this.remove(host)
    host.addClass(SKINNED)
    const top = createDiv({ cls: 'notilla-skin-top' })
    const bottom = createDiv({ cls: 'notilla-skin-bottom' })
    content.insertBefore(top, files)
    files.after(bottom)
    const parts: SkinParts = { leaf, top, bottom }
    this.parts.set(host, parts)
    this.buildBar(parts)
    this.onBuild?.(parts)
  }

  private remove(host: HTMLElement): void {
    const parts = this.parts.get(host)
    host.removeClass(SKINNED)
    if (!parts) return
    this.onRemove?.(parts)
    parts.top.remove()
    parts.bottom.remove()
    this.parts.delete(host)
  }

  private buildBar(parts: SkinParts): void {
    const app = this.plugin.app
    const bar = parts.top.createDiv({ cls: 'notilla-skin-bar', attr: { role: 'toolbar', 'aria-label': 'Dateiliste' } })
    const button = (cls: string, icon: string, label: string, run: (ev: MouseEvent) => void) => {
      const b = bar.createEl('button', { cls: `notilla-skin-btn ${cls}`, attr: { 'aria-label': label } })
      setIcon(b, icon)
      setTooltip(b, label, { placement: 'bottom' })
      b.addEventListener('click', run)
      return b
    }
    button('is-note', 'square-pen', 'Neue Notiz', () => newNote(app, parts.leaf))
    button('is-folder', 'folder-plus', 'Neuer Ordner', () => newFolder(parts.leaf))
    bar.createDiv({ cls: 'notilla-skin-sep' })
    button('is-more', 'more-horizontal', 'Weitere Befehle', (ev) => this.moreMenu(parts.leaf).showAtMouseEvent(ev))
  }

  private moreMenu(leaf: WorkspaceLeaf): Menu {
    const menu = new Menu()
    menu.addItem((i) => {
      i.setTitle('Sortieren nach …').setIcon('arrow-up-narrow-wide')
      const sub = (i as unknown as { setSubmenu?: () => Menu }).setSubmenu?.call(i)
      if (!sub || !fillSortMenu(sub, leaf)) i.setDisabled(true)
    })
    menu.addItem((i) => i.setTitle('Alle ausklappen').setIcon('chevrons-up-down').onClick(() => setCollapsedAll(leaf, false)))
    menu.addItem((i) => i.setTitle('Alle zuklappen').setIcon('chevrons-down-up').onClick(() => setCollapsedAll(leaf, true)))
    menu.addItem((i) => i.setTitle('Aktuelle Notiz zeigen').setIcon('locate').onClick(() => revealActive(this.plugin.app)))
    const customize = this.onCustomize
    if (customize) {
      menu.addSeparator()
      menu.addItem((i) => i.setTitle('Seitenleiste anpassen …').setIcon('sliders-horizontal').onClick(customize))
    }
    return menu
  }
}
