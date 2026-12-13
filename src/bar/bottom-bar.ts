// Untere Leiste unter jeder Markdown-Notiz (Notilla: NoteBar). Zeile 1 Stichworte und Stand, Zeile 2 Werkzeug-Reiter.
import { navbarOverlap } from '../core/bar-offset.ts'
import { MarkdownView, Platform, type TFile } from 'obsidian'
import type NotillaPlugin from '../main.ts'
import { Drawer } from './drawer.ts'
import { KeywordRow } from './keyword-row.ts'
import { SaveState } from './save-state.ts'
import { ToolsRow } from './tools-row.ts'
import type { ToolContext } from './tools/registry.ts'

export class BottomBar {
  readonly el: HTMLElement
  readonly toolsRow: HTMLElement
  readonly view: MarkdownView
  readonly keywords: KeywordRow
  private readonly save: SaveState
  private readonly plugin: NotillaPlugin
  private readonly resize: ResizeObserver
  readonly drawer: Drawer
  private readonly tools: ToolsRow
  private timer = 0
  private file: TFile | null = null

  constructor(plugin: NotillaPlugin, view: MarkdownView) {
    this.plugin = plugin
    this.view = view
    this.el = createDiv({ cls: 'notilla-bar' })
    view.contentEl.insertAdjacentElement('afterend', this.el)
    const row1 = this.el.createDiv({ cls: 'notilla-bar-row1' })
    this.keywords = new KeywordRow(row1, plugin, () => this.view.file)
    this.keywords.onChanged = () => this.refresh()
    this.save = new SaveState(row1)
    this.toolsRow = this.el.createDiv({ cls: 'notilla-bar-row2' })
    this.drawer = new Drawer(plugin, view, {
      close: () => this.closeTool(),
      move: (kind, to) => void plugin.store.update((d) => {
        const i = d.tools.indexOf(kind)
        const j = to === 'left' ? i - 1 : i + 1
        if (i < 0 || j < 0 || j >= d.tools.length) return d
        const tools = [...d.tools]
        ;[tools[i], tools[j]] = [tools[j] as string, tools[i] as string]
        return { ...d, tools }
      }),
      hide: (kind) => this.tools.hide(kind),
      updateBadges: () => this.tools.updateBadges(),
    })
    this.tools = new ToolsRow(this.toolsRow, plugin, {
      openKind: () => this.drawer.open,
      toggle: (kind) => this.toggleTool(kind),
      context: (kind) => this.context(kind),
    })
    this.resize = new ResizeObserver(() => {
      const w = this.el.clientWidth
      this.save.setStage(w >= 760 ? 0 : w >= 520 ? 1 : 2)
    })
    this.resize.observe(this.el)
    this.timer = window.setInterval(() => this.save.tick(), 60_000)
    this.tools.render()
    this.refresh()
  }

  private context(kind: string): ToolContext | null {
    const file = this.view.file
    if (!file) return null
    return {
      plugin: this.plugin, file, view: this.view,
      style: this.plugin.store.data.toolStyles[kind] ?? this.plugin.store.data.settings.toolStyle,
      updateBadge: () => this.tools.updateBadges(),
      close: () => this.closeTool(),
    }
  }

  toggleTool(kind: string): void {
    if (this.drawer.open === kind) this.closeTool()
    else this.drawer.show(kind)
    this.tools.render()
  }

  closeTool(): void {
    this.drawer.hide()
    this.tools.render()
  }

  /** Store geändert (Reiter, Höhe, Stil). */
  settingsChanged(): void {
    if (this.drawer.open && !this.plugin.store.data.tools.includes(this.drawer.open)) this.drawer.hide()
    this.tools.render()
    this.drawer.heightChanged()
    this.refresh()
  }

  /** Text der Notiz, wie er gerade im Editor steht (auch Ungespeichertes). */
  private doc(): string {
    try { return this.view.getViewData() } catch { return '' }
  }

  fileChangedIfNeeded(): void {
    if (this.view.file !== this.file) this.fileChanged()
  }

  refresh(): void {
    const file = this.view.file
    if (file !== this.file) { this.file = file; this.save.setSaving(false); this.drawer.render() }
    this.el.toggleClass('is-hidden', !file)
    if (!file) return
    this.keywords.render(this.doc())
    this.save.setMtime(file.stat.mtime)
    this.tools.updateBadges()
  }

  /** Andere Notiz im selben Tab: das Werkzeug bleibt offen und zeigt die neue. */
  fileChanged(): void {
    // refresh() zeichnet das Werkzeug bei neuer Datei schon; sonst einmal hier (nie doppelt, jede Zeichnung startet eine Suche)
    const same = this.view.file === this.file
    this.refresh()
    if (same) this.drawer.render()
  }

  edited(): void { this.save.setSaving(true) }

  saved(): void {
    this.save.setSaving(false)
    if (this.view.file) this.save.setMtime(this.view.file.stat.mtime)
  }

  destroy(): void {
    this.drawer.destroy()
    this.tools.destroy()
    window.clearInterval(this.timer)
    this.resize.disconnect()
    this.keywords.destroy()
    this.el.remove()
  }
}

/** Hält je MarkdownView genau eine Leiste. */
export class BarManager {
  private bars = new Map<MarkdownView, BottomBar>()
  private readonly plugin: NotillaPlugin

  constructor(plugin: NotillaPlugin) {
    this.plugin = plugin
  }

  start(): void {
    const ws = this.plugin.app.workspace
    const sync = () => this.sync()
    this.plugin.registerEvent(ws.on('layout-change', sync))
    this.plugin.registerEvent(ws.on('active-leaf-change', sync))
    this.plugin.registerEvent(ws.on('file-open', () => {
      sync()
      for (const bar of this.bars.values()) bar.fileChangedIfNeeded()
    }))
    this.plugin.registerEvent(ws.on('editor-change', (_editor, info) => {
      if (info instanceof MarkdownView) this.bars.get(info)?.edited()
    }))
    this.plugin.registerEvent(this.plugin.app.vault.on('modify', (file) => {
      for (const bar of this.bars.values()) if (bar.view.file?.path === file.path) bar.saved()
    }))
    this.plugin.registerEvent(this.plugin.app.metadataCache.on('changed', (file) => {
      for (const bar of this.bars.values()) if (bar.view.file?.path === file.path) bar.refresh()
    }))
    this.plugin.register(this.plugin.store.onChange(() => { for (const bar of this.bars.values()) bar.settingsChanged() }))
    this.plugin.registerDomEvent(document, 'keydown', (e) => this.onEscape(e))
    if (Platform.isMobile && window.visualViewport) {
      const vv = window.visualViewport
      const check = () => document.body.toggleClass('notilla-keyboard-open', vv.height < window.innerHeight * 0.8)
      vv.addEventListener('resize', check)
      this.plugin.register(() => { vv.removeEventListener('resize', check); document.body.removeClass('notilla-keyboard-open') })
    }
    this.plugin.register(() => { for (const bar of this.bars.values()) bar.destroy(); this.bars.clear() })
    ws.onLayoutReady(() => { sync(); this.measureStatusBar(); this.measureNavbar() })
    this.plugin.registerDomEvent(window, 'resize', () => { this.measureStatusBar(); this.measureNavbar() })
    this.plugin.register(() => document.body.style.removeProperty('--notilla-statusbar'))
    if (Platform.isMobile) {
      this.plugin.registerEvent(ws.on('layout-change', () => this.measureNavbar()))
      window.visualViewport?.addEventListener('resize', this.navbarSoon)
      this.plugin.register(() => {
        window.visualViewport?.removeEventListener('resize', this.navbarSoon)
        this.navbarObserver?.disconnect()
        document.body.style.removeProperty('--notilla-navbar')
      })
    }
  }

  private navbarObserver: ResizeObserver | null = null
  private navbarEl: HTMLElement | null = null
  private readonly navbarSoon = (): void => { window.requestAnimationFrame(() => this.measureNavbar()) }

  /** iPhone: Obsidians schwebende Leiste liegt über dem unteren Rand; unsere Leiste rückt um die verdeckte Höhe hoch. */
  private measureNavbar(): void {
    if (!Platform.isMobile) return
    const nav = document.querySelector<HTMLElement>('.mobile-navbar')
    if (nav !== this.navbarEl) {
      this.navbarObserver?.disconnect()
      this.navbarEl = nav
      if (nav && typeof ResizeObserver === 'function') {
        this.navbarObserver = new ResizeObserver(this.navbarSoon)
        this.navbarObserver.observe(nav)
      }
    }
    const root = document.querySelector<HTMLElement>('.workspace-split.mod-root') ?? document.body
    const box = nav && nav.offsetParent !== null ? nav.getBoundingClientRect() : null
    const h = navbarOverlap(root.getBoundingClientRect().bottom, box ? { top: box.top, height: box.height } : null)
    document.body.style.setProperty('--notilla-navbar', `${h}px`)
  }

  /** Höhe von Obsidians Statuszeile, damit die Leiste nicht darunter liegt. */
  private measureStatusBar(): void {
    const bar = document.querySelector<HTMLElement>('.app-container .status-bar')
    const h = bar && bar.offsetParent !== null ? bar.offsetHeight : 0
    document.body.style.setProperty('--notilla-statusbar', `${h}px`)
  }

  private sync(): void {
    const live = new Set<MarkdownView>()
    for (const leaf of this.plugin.app.workspace.getLeavesOfType('markdown')) {
      const view = leaf.view
      if (!(view instanceof MarkdownView)) continue
      live.add(view)
      const bar = this.bars.get(view)
      if (bar) bar.refresh()
      else this.bars.set(view, new BottomBar(this.plugin, view))
    }
    for (const [view, bar] of this.bars) {
      if (!live.has(view)) { bar.destroy(); this.bars.delete(view) }
    }
  }

  /** Esc schließt das offene Werkzeug, außer ein Textfeld hat den Fokus oder ein Menü ist offen. */
  private onEscape(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || e.defaultPrevented) return
    const bar = this.active()
    if (!bar?.drawer.open) return
    const t = document.activeElement
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return
    if (t instanceof HTMLElement && t.isContentEditable && !t.closest('.cm-editor')) return
    if (document.querySelector('.menu, .modal-container, .suggestion-container')) return
    bar.closeTool()
  }

  /** Leiste der aktiven Notiz (für „Stichwort hinzufügen“). */
  active(): BottomBar | undefined {
    const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView)
    return view ? this.bars.get(view) : undefined
  }
}
