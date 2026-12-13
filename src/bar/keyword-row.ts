// Zeile 1 der unteren Leiste: Stichwort-Pillen, Tags, „+n“ und das Feld „Stichwort hinzufügen …“ mit Vorschlägen.
import { Keymap, Menu, Notice, setIcon, type App, type TFile } from 'obsidian'
import { longPressMenu } from '../views/menu-util.ts'
import { pillKey } from '../core/bar-keys.ts'
import { colorFor } from '../core/data.ts'
import { PALETTE } from '../core/keywords.ts'
import { countLabel } from '../core/labels.ts'
import { resolveTyped, suggest, type Suggestion } from '../core/suggest.ts'
import { addKeywordChange, fileKeywords, fileTags, keywordsLocked, removeKeywordChange, removeTagChange, tagsLocked } from '../core/write.ts'
import type NotillaPlugin from '../main.ts'
import { applyToFile } from '../services/writer.ts'
import { colorItems } from '../views/keyword-menu.ts'
import { openKeywordPage } from '../views/open.ts'

interface Pill { kind: 'keyword' | 'tag'; name: string }

const LOCKED_HINT = 'Stichworte dieser Notiz sind von Hand gepflegt und hier nur lesbar.'

function openTagSearch(app: App, tag: string): void {
  const search = (app as unknown as { internalPlugins?: { getPluginById?: (id: string) => { instance?: { openGlobalSearch?: (q: string) => void } } | null } })
    .internalPlugins?.getPluginById?.('global-search')?.instance
  if (search?.openGlobalSearch) search.openGlobalSearch(`tag:#${tag}`)
  else new Notice(`#${tag}`)
}

export class KeywordRow {
  readonly el: HTMLElement
  private readonly plugin: NotillaPlugin
  private readonly getFile: () => TFile | null
  private readonly pillsEl: HTMLElement
  private readonly moreBtn: HTMLButtonElement
  private readonly input: HTMLInputElement
  private readonly suggestEl: HTMLElement
  private pills: Pill[] = []
  private pillEls: HTMLElement[] = []
  private locked = { keywords: false, tags: false }
  private selected: number | null = null
  private suggestions: Suggestion[] = []
  private active = 0
  private expanded = false
  private resize: ResizeObserver

  constructor(parent: HTMLElement, plugin: NotillaPlugin, getFile: () => TFile | null) {
    this.plugin = plugin
    this.getFile = getFile
    this.el = parent.createDiv({ cls: 'notilla-krow' })
    const icon = this.el.createEl('button', { cls: 'notilla-krow-icon clickable-icon', attr: { 'aria-label': 'Stichwort hinzufügen' } })
    setIcon(icon, 'tag')
    icon.addEventListener('click', () => this.focus())
    this.pillsEl = this.el.createDiv({ cls: 'notilla-krow-pills' })
    this.moreBtn = this.el.createEl('button', { cls: 'notilla-krow-more is-hidden' })
    this.moreBtn.addEventListener('click', () => { this.expanded = !this.expanded; this.layout() })
    const field = this.el.createDiv({ cls: 'notilla-krow-field' })
    this.input = field.createEl('input', { type: 'text', placeholder: 'Stichwort hinzufügen …', attr: { 'aria-label': 'Stichwort hinzufügen', autocomplete: 'off', spellcheck: 'false' } })
    this.suggestEl = field.createDiv({ cls: 'notilla-suggest is-hidden', attr: { role: 'listbox' } })
    this.input.addEventListener('input', () => { this.setSelected(null); this.updateSuggestions() })
    this.input.addEventListener('keydown', (e) => this.onKey(e))
    this.input.addEventListener('blur', () => window.setTimeout(() => this.hideSuggestions(), 120))
    this.resize = new ResizeObserver(() => this.layout())
    this.resize.observe(this.el)
  }

  destroy(): void { this.resize.disconnect() }

  focus(): void {
    if (this.input.disabled) { new Notice(LOCKED_HINT); return }
    this.input.focus()
  }

  /** Neu zeichnen aus dem aktuellen Text der Notiz. */
  render(doc: string): void {
    this.locked = { keywords: keywordsLocked(doc), tags: tagsLocked(doc) }
    this.pills = [
      ...fileKeywords(doc).map((name): Pill => ({ kind: 'keyword', name: this.plugin.index.entry(name)?.name ?? name })),
      ...fileTags(doc).map((name): Pill => ({ kind: 'tag', name })),
    ]
    this.input.disabled = this.locked.keywords
    this.input.placeholder = this.locked.keywords ? 'Von Hand gepflegt' : 'Stichwort hinzufügen …'
    this.input.title = this.locked.keywords ? LOCKED_HINT : ''
    this.pillsEl.empty()
    this.pillEls = this.pills.map((p, i) => this.renderPill(p, i))
    this.setSelected(null)
    this.layout()
  }

  private renderPill(p: Pill, index: number): HTMLElement {
    const el = this.pillsEl.createDiv({ cls: `notilla-bpill is-${p.kind}`, attr: { tabindex: '-1' } })
    if (p.kind === 'keyword') {
      const color = colorFor(this.plugin.store.data, p.name)
      if (color) el.createSpan({ cls: 'notilla-dot', attr: { style: `background:${PALETTE[color]}` } })
    }
    el.createSpan({ cls: 'notilla-bpill-name', text: p.kind === 'tag' ? `#${p.name}` : p.name })
    const canRemove = p.kind === 'keyword' ? !this.locked.keywords : !this.locked.tags
    if (canRemove) {
      const x = el.createEl('button', { cls: 'notilla-bpill-x', attr: { 'aria-label': `${p.name} entfernen` } })
      setIcon(x, 'x')
      x.addEventListener('click', (ev) => { ev.stopPropagation(); void this.remove(index) })
    }
    el.addEventListener('click', (ev) => {
      if (p.kind === 'tag') openTagSearch(this.plugin.app, p.name)
      else void openKeywordPage(this.plugin, p.name, Keymap.isModEvent(ev) !== false)
    })
    longPressMenu(el)
    el.addEventListener('contextmenu', (ev) => {
      ev.preventDefault()
      const menu = new Menu()
      if (p.kind === 'keyword') {
        menu.addItem((i) => i.setTitle('Stichwort öffnen').setIcon('tag').onClick(() => void openKeywordPage(this.plugin, p.name, false)))
        colorItems(menu, this.plugin, p.name)
      } else {
        menu.addItem((i) => i.setTitle('Nach Tag suchen').setIcon('search').onClick(() => openTagSearch(this.plugin.app, p.name)))
      }
      if (canRemove) {
        menu.addSeparator()
        menu.addItem((i) => i.setTitle('Entfernen').setIcon('x').onClick(() => void this.remove(index)))
      }
      menu.showAtMouseEvent(ev)
    })
    return el
  }

  /** Pillen, die nicht in eine Zeile passen, werden zu „+n“ (Klick zeigt alle). */
  private layout(): void {
    this.el.toggleClass('is-expanded', this.expanded)
    for (const el of this.pillEls) el.removeClass('is-hidden')
    this.moreBtn.addClass('is-hidden')
    if (this.expanded || this.pillEls.length === 0) {
      if (this.expanded && this.pillEls.length) { this.moreBtn.removeClass('is-hidden'); this.moreBtn.setText('Weniger') }
      return
    }
    const room = this.pillsEl.clientWidth
    if (room === 0) return
    const widths = this.pillEls.map((el) => el.offsetWidth + 6)
    const total = widths.reduce((a, b) => a + b, 0)
    if (total <= room) return
    let used = 0
    let shown = 0
    const reserve = 44
    for (const w of widths) {
      if (used + w > room - reserve) break
      used += w
      shown++
    }
    shown = Math.max(shown, 1)
    if (shown >= this.pillEls.length) return
    this.pillEls.forEach((el, i) => el.toggleClass('is-hidden', i >= shown))
    this.moreBtn.removeClass('is-hidden')
    this.moreBtn.setText(`+${this.pillEls.length - shown}`)
    this.moreBtn.setAttr('aria-label', 'Alle Stichworte zeigen')
  }

  private setSelected(i: number | null): void {
    this.selected = i
    this.pillEls.forEach((el, j) => el.toggleClass('is-selected', j === i))
    if (i !== null && this.pillEls[i]?.hasClass('is-hidden')) { this.expanded = true; this.layout() }
  }

  // ---------- Vorschläge ----------

  private updateSuggestions(): void {
    const own = this.pills.filter((p) => p.kind === 'keyword').map((p) => p.name)
    this.suggestions = suggest(this.input.value, this.plugin.index.entries(), own)
    this.active = 0
    this.drawSuggestions()
  }

  private drawSuggestions(): void {
    this.suggestEl.empty()
    this.suggestEl.toggleClass('is-hidden', this.suggestions.length === 0)
    this.suggestions.forEach((s, i) => {
      const item = this.suggestEl.createDiv({ cls: 'notilla-suggest-item' + (i === this.active ? ' is-active' : ''), attr: { role: 'option', 'aria-selected': String(i === this.active) } })
      if (s.isNew) {
        setIcon(item.createSpan({ cls: 'notilla-suggest-icon' }), 'plus')
        item.createSpan({ cls: 'notilla-suggest-name', text: `„${s.name}“ neu anlegen` })
      } else {
        item.createSpan({ cls: 'notilla-suggest-name', text: s.name })
        item.createSpan({ cls: 'notilla-suggest-count', text: countLabel(s.count) })
      }
      // pointerdown statt mousedown: am iPhone kommt mousedown erst nach dem blur, der die Liste schon geschlossen hat
      item.addEventListener('pointerdown', (ev) => { ev.preventDefault(); void this.take(s) })
    })
  }

  private hideSuggestions(): void {
    this.suggestions = []
    this.drawSuggestions()
  }

  private onKey(e: KeyboardEvent): void {
    if (e.isComposing) return
    const list = this.suggestions.length > 0
    if (list && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      const n = this.suggestions.length
      this.active = (this.active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n
      this.drawSuggestions()
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      const pick = list ? this.suggestions[this.active] : undefined
      if (pick) void this.take(pick)
      else void this.addTyped()
      return
    }
    if (e.key === 'Escape' && list) { e.preventDefault(); this.hideSuggestions(); return }
    const r = pillKey({ selected: this.selected }, e.key, this.input.value === '', this.pills.length)
    if (r.handled) e.preventDefault()
    if (r.action === 'remove' && r.index !== undefined) void this.remove(r.index)
    if (r.action === 'blur') this.input.blur()
    this.setSelected(r.selected)
  }

  private async take(s: Suggestion): Promise<void> {
    if (s.isNew) await this.add(resolveTyped(this.input.value, this.plugin.index.entries()) ?? s.name)
    else await this.add(s.name)
  }

  private async addTyped(): Promise<void> {
    const name = resolveTyped(this.input.value, this.plugin.index.entries())
    if (name !== null) await this.add(name)
  }

  private async add(name: string): Promise<void> {
    const file = this.getFile()
    if (!file) return
    this.input.value = ''
    this.hideSuggestions()
    const ok = await applyToFile(this.plugin.app, file, (doc) => addKeywordChange(doc, name))
    if (!ok && keywordsLocked(await this.plugin.app.vault.cachedRead(file))) new Notice(LOCKED_HINT)
    this.onChanged?.()
  }

  private async remove(index: number): Promise<void> {
    const p = this.pills[index]
    const file = this.getFile()
    if (!p || !file) return
    await applyToFile(this.plugin.app, file, (doc) => p.kind === 'keyword' ? removeKeywordChange(doc, p.name) : removeTagChange(doc, p.name))
    this.onChanged?.()
  }

  /** Die Leiste setzt das, um nach dem Schreiben neu zu zeichnen. */
  onChanged: (() => void) | null = null
}
