// Ordner im Obsidian-Ordnerbaum per Stilregel ausblenden. Dateien und Obsidians Einstellungen bleiben unberührt.
import { TFolder, type App, type Menu, type TAbstractFile } from 'obsidian'
import { hiddenRoots, hideCss, isVisible, renameChoice, specialFolders, type SpecialFolder } from '../core/folder-visibility.ts'
import type NotillaPlugin from '../main.ts'

const STYLE_ID = 'notilla-hidden-folders'

interface DailyNotesApp {
  internalPlugins?: { getPluginById?: (id: string) => { enabled?: boolean; instance?: { options?: { folder?: unknown } } } | null }
}

/** Ordner der Tagesnotizen aus Obsidians Kern-Plugin; '' wenn keiner eingestellt ist. */
export function dailyFolder(app: App): string {
  const p = (app as unknown as DailyNotesApp).internalPlugins?.getPluginById?.('daily-notes')
  if (p?.enabled === false) return ''
  const folder = p?.instance?.options?.folder
  return typeof folder === 'string' ? folder : ''
}

export class FolderVisibility {
  private readonly plugin: NotillaPlugin
  private style: HTMLStyleElement | null = null
  private lastCss = ''

  constructor(plugin: NotillaPlugin) {
    this.plugin = plugin
  }

  start(): void {
    const p = this.plugin
    this.style = document.head.createEl('style', { attr: { id: STYLE_ID } })
    p.register(() => { this.style?.remove(); this.style = null })
    const apply = (): void => this.apply()
    p.register(p.store.onChange(apply))
    // „create“ kommt beim Laden für jeden vorhandenen Ordner; erst nach dem Laden zuhören
    p.app.workspace.onLayoutReady(() => p.registerEvent(p.app.vault.on('create', (f) => { if (f instanceof TFolder) apply() })))
    p.registerEvent(p.app.vault.on('delete', (f) => { if (f instanceof TFolder) apply() }))
    p.registerEvent(p.app.vault.on('rename', (f, oldPath) => {
      if (!(f instanceof TFolder)) return
      const next = renameChoice(p.store.data.folderChoices, oldPath, f.path)
      if (JSON.stringify(next) !== JSON.stringify(p.store.data.folderChoices)) {
        void p.store.update((d) => ({ ...d, folderChoices: renameChoice(d.folderChoices, oldPath, f.path) }))
      } else apply()
    }))
    p.registerEvent(p.app.workspace.on('file-menu', (menu, file) => this.folderMenu(menu, file)))
    // Tagesnotiz-Ordner und Ordnerliste sind erst nach dem Laden des Tresors sicher da
    p.app.workspace.onLayoutReady(apply)
    apply()
  }

  special(): SpecialFolder[] {
    return specialFolders(this.plugin.store.data.settings, dailyFolder(this.plugin.app))
  }

  isVisible(path: string): boolean {
    return isVisible(path, this.plugin.store.data.folderChoices, this.special())
  }

  set(path: string, visible: boolean): Promise<void> {
    const key = path.normalize('NFC')
    return this.plugin.store.update((d) => ({ ...d, folderChoices: { ...d.folderChoices, [key]: visible } }))
  }

  private apply(): void {
    if (!this.style) return
    const folders = this.plugin.app.vault.getAllFolders(false).map((f) => f.path)
    const css = hideCss(hiddenRoots(folders, this.plugin.store.data.folderChoices, this.special()))
    if (css === this.lastCss) return
    this.lastCss = css
    this.style.textContent = css
  }

  /** Rechtsklick auf einen Ordner im Baum: ausblenden. */
  private folderMenu(menu: Menu, file: TAbstractFile): void {
    if (!(file instanceof TFolder) || file.isRoot()) return
    menu.addItem((i) => i.setTitle('Im Ordnerbaum ausblenden').setIcon('eye-off').setSection('action')
      .onClick(() => void this.set(file.path, false)))
  }
}
