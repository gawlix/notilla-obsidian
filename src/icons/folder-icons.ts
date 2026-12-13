// Farbige Icons vor Ordnern und Notizen in Obsidians Dateiliste. Wird nach jedem Neuzeichnen der Liste wieder gesetzt.
import { setIcon, TAbstractFile, TFolder, type Menu } from 'obsidian'
import type { IconChoice } from '../core/data.ts'
import { iconFor } from '../core/icons.ts'
import { PALETTE } from '../core/keywords.ts'
import type NotillaPlugin from '../main.ts'
import { IconPickerModal } from './icon-picker.ts'

const TITLES = '.nav-folder-title[data-path], .nav-file-title[data-path]'

export class FolderIcons {
  private readonly plugin: NotillaPlugin
  private observers = new Map<HTMLElement, MutationObserver>()
  private frame = 0

  constructor(plugin: NotillaPlugin) {
    this.plugin = plugin
  }

  start(): void {
    const p = this.plugin
    p.app.workspace.onLayoutReady(() => { this.watch(); this.apply() })
    p.registerEvent(p.app.workspace.on('layout-change', () => { this.watch(); this.schedule() }))
    p.register(p.store.onChange(() => this.schedule()))
    p.registerEvent(p.app.workspace.on('file-menu', (menu, file) => this.menu(menu, file)))
    p.register(() => {
      for (const o of this.observers.values()) o.disconnect()
      this.observers.clear()
      window.cancelAnimationFrame(this.frame)
      document.querySelectorAll('.notilla-ficon').forEach((el) => el.remove())
      document.querySelectorAll('.has-notilla-icon').forEach((el) => el.removeClass('has-notilla-icon'))
    })
  }

  /** Jede Dateiliste beobachten (nur hinzugefügte/entfernte Zeilen). */
  private watch(): void {
    const live = new Set<HTMLElement>()
    for (const leaf of this.plugin.app.workspace.getLeavesOfType('file-explorer')) {
      // Der Rahmen des Tabs bleibt, auch wenn Obsidian die Dateiliste erst später lädt (verzögerte Ansicht)
      const el = (leaf as unknown as { containerEl?: HTMLElement }).containerEl ?? leaf.view.containerEl
      live.add(el)
      if (this.observers.has(el)) continue
      const o = new MutationObserver(() => this.schedule())
      o.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-path'] })
      this.observers.set(el, o)
    }
    for (const [el, o] of this.observers) if (!live.has(el)) { o.disconnect(); this.observers.delete(el) }
  }

  private schedule(): void {
    if (this.frame) return
    this.frame = window.requestAnimationFrame(() => { this.frame = 0; this.apply() })
  }

  apply(): void {
    const { icons, settings } = this.plugin.store.data
    for (const root of this.observers.keys()) {
      root.querySelectorAll<HTMLElement>(TITLES).forEach((title) => {
        const path = (title.dataset['path'] ?? '').normalize('NFC')
        const folder = title.hasClass('nav-folder-title')
        const choice = settings.icons ? iconFor(path, folder, icons, settings.standardIcons) : null
        let span = title.querySelector<HTMLElement>(':scope > .notilla-ficon')
        if (!choice) { span?.remove(); title.removeClass('has-notilla-icon'); return }
        const key = `${choice.name}|${choice.color ?? ''}|${choice.standard ? 's' : ''}`
        if (span?.dataset['key'] === key) return
        if (!span) {
          span = createSpan({ cls: 'notilla-ficon' })
          const content = title.querySelector(':scope > .nav-folder-title-content, :scope > .nav-file-title-content')
          title.insertBefore(span, content)
        }
        span.dataset['key'] = key
        span.empty()
        setIcon(span, choice.name)
        span.toggleClass('is-standard', choice.standard)
        span.style.color = choice.color ? PALETTE[choice.color] : ''
        title.addClass('has-notilla-icon')
      })
    }
  }

  private menu(menu: Menu, file: TAbstractFile): void {
    if (!this.plugin.store.data.settings.icons || file.path === '/' || (file instanceof TFolder && file.isRoot())) return
    const path = file.path.normalize('NFC')
    menu.addItem((i) => i.setTitle('Icon ändern …').setIcon('smile').setSection('action').onClick(() => {
      const current = this.plugin.store.data.icons[path] ?? null
      new IconPickerModal(this.plugin.app, current, (choice: IconChoice | null) => {
        void this.plugin.store.update((d) => {
          const icons = { ...d.icons }
          if (choice) icons[path] = choice
          else delete icons[path]
          return { ...d, icons }
        })
      }).open()
    }))
  }
}
