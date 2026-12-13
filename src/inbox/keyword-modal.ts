// „Stichwort hinzufügen“: vorhandene Stichworte vorschlagen, neues Stichwort anlegen.
import { SuggestModal } from 'obsidian'
import { fold } from '../core/keywords.ts'
import type NotillaPlugin from '../main.ts'

interface Choice { name: string; isNew: boolean }

export class KeywordModal extends SuggestModal<Choice> {
  private readonly plugin: NotillaPlugin
  private readonly onPick: (name: string) => void

  constructor(plugin: NotillaPlugin, onPick: (name: string) => void) {
    super(plugin.app)
    this.plugin = plugin
    this.onPick = onPick
    this.setPlaceholder('Stichwort suchen oder neu anlegen')
  }

  getSuggestions(query: string): Choice[] {
    const q = fold(query.trim())
    const names = this.plugin.index.entries().map((e) => e.name)
    const hits = names.filter((n) => q === '' || fold(n).includes(q)).slice(0, 50).map((name) => ({ name, isNew: false }))
    const typed = query.trim()
    if (typed !== '' && !names.some((n) => fold(n) === q)) hits.push({ name: typed, isNew: true })
    return hits
  }

  renderSuggestion(c: Choice, el: HTMLElement): void {
    el.setText(c.isNew ? `„${c.name}“ anlegen` : c.name)
  }

  onChooseSuggestion(c: Choice): void { this.onPick(c.name) }
}
