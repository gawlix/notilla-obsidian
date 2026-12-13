// „Verschieben nach …“: Ordnersuche, zuletzt benutzte Ziele oben.
import { FuzzySuggestModal, TFolder, type FuzzyMatch } from 'obsidian'
import type NotillaPlugin from '../main.ts'

export class MoveModal extends FuzzySuggestModal<TFolder> {
  private readonly plugin: NotillaPlugin
  private readonly onPick: (folder: TFolder) => void

  constructor(plugin: NotillaPlugin, onPick: (folder: TFolder) => void) {
    super(plugin.app)
    this.plugin = plugin
    this.onPick = onPick
    this.setPlaceholder('Ordner suchen')
    this.setTitle?.('Verschieben nach')
  }

  getItems(): TFolder[] {
    const inbox = this.plugin.store.data.settings.inboxFolder.normalize('NFC')
    const all = this.plugin.app.vault.getAllFolders(true)
      .filter((f) => f.path.normalize('NFC') !== inbox && !f.path.split('/').some((p) => p.startsWith('.')))
    const recent = this.plugin.store.data.inboxTargets
    const rank = (f: TFolder): number => {
      const p = f.isRoot() ? '' : f.path.normalize('NFC')
      const i = recent.indexOf(p)
      return i === -1 ? recent.length : i
    }
    return all.sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path, 'de'))
  }

  getItemText(f: TFolder): string { return f.isRoot() ? 'Tresor (oberste Ebene)' : f.path }

  override renderSuggestion(m: FuzzyMatch<TFolder>, el: HTMLElement): void {
    super.renderSuggestion(m, el)
    const p = m.item.isRoot() ? '' : m.item.path.normalize('NFC')
    if (this.inputEl.value === '' && this.plugin.store.data.inboxTargets.includes(p)) el.addClass('notilla-move-recent')
  }

  onChooseItem(f: TFolder): void { this.onPick(f) }
}
