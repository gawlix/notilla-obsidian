// „Seitenleiste anpassen …“: was oben angepinnt ist (Schalter) und in welcher Reihenfolge (Ziehen).
import { Modal, setIcon, Setting } from 'obsidian'
import { addPin, movePin, PIN_KINDS, pinIcon, pinLabel, removePin } from '../core/sidebar-pins.ts'
import type NotillaPlugin from '../main.ts'

export class CustomizeModal extends Modal {
  private readonly plugin: NotillaPlugin
  private dragFrom: number | null = null

  constructor(plugin: NotillaPlugin) {
    super(plugin.app)
    this.plugin = plugin
  }

  override onOpen(): void {
    this.setTitle('Seitenleiste anpassen')
    this.modalEl.addClass('notilla-customize')
    this.draw()
  }

  private get pins(): string[] { return this.plugin.store.data.sidebarPins }

  private update(change: (pins: string[]) => string[]): void {
    void this.plugin.store.update((d) => ({ ...d, sidebarPins: change(d.sidebarPins) })).then(() => this.draw())
  }

  private draw(): void {
    const el = this.contentEl
    el.empty()
    el.createEl('p', { cls: 'setting-item-description', text: 'Angepinntes steht oben unter den Knöpfen, alles andere unter „Mehr“. Ziehen ändert die Reihenfolge. Ordner pinnst du per Rechtsklick im Ordnerbaum an.' })

    el.createEl('h4', { text: 'Oben angepinnt' })
    const list = el.createDiv({ cls: 'notilla-customize-list' })
    if (this.pins.length === 0) list.createDiv({ cls: 'notilla-customize-empty', text: 'Nichts angepinnt.' })
    this.pins.forEach((id, index) => {
      const row = list.createDiv({ cls: 'notilla-customize-row', attr: { draggable: 'true' } })
      setIcon(row.createSpan({ cls: 'notilla-customize-grip', attr: { 'aria-hidden': 'true' } }), 'grip-vertical')
      setIcon(row.createSpan({ cls: 'notilla-customize-icon' }), pinIcon(id))
      row.createSpan({ cls: 'notilla-customize-name', text: pinLabel(id), attr: { title: id.startsWith('folder:') ? id.slice(7) : '' } })
      const up = row.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': `${pinLabel(id)} nach oben` } })
      setIcon(up, 'arrow-up')
      up.disabled = index === 0
      up.addEventListener('click', () => this.update((p) => movePin(p, index, index - 1)))
      const off = row.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': `${pinLabel(id)} in Mehr verschieben` } })
      setIcon(off, 'x')
      off.addEventListener('click', () => this.update((p) => removePin(p, id)))
      row.addEventListener('dragstart', (ev) => { this.dragFrom = index; ev.dataTransfer?.setData('text/plain', id) })
      row.addEventListener('dragover', (ev) => { ev.preventDefault(); row.addClass('is-over') })
      row.addEventListener('dragleave', () => row.removeClass('is-over'))
      row.addEventListener('drop', (ev) => {
        ev.preventDefault()
        const from = this.dragFrom
        this.dragFrom = null
        if (from !== null) this.update((p) => movePin(p, from, index))
      })
    })

    el.createEl('h4', { text: 'Bereiche' })
    for (const kind of PIN_KINDS) {
      if (kind === 'literature' && !this.plugin.store.data.settings.literature) continue
      if (kind === 'inbox' && !this.plugin.store.data.settings.inbox) continue
      new Setting(el)
        .setName(pinLabel(kind))
        .addToggle((t) => t.setValue(this.pins.includes(kind)).setTooltip('Oben anpinnen')
          .onChange((v) => this.update((p) => (v ? addPin(p, kind) : removePin(p, kind)))))
    }
  }
}
