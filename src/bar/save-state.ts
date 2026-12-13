// Rechts in Zeile 1: Speicherstand und „Bearbeitet …“.
import { setIcon } from 'obsidian'
import { editedLabel, fullDate } from '../core/labels.ts'

export class SaveState {
  readonly el: HTMLElement
  private readonly stateEl: HTMLElement
  private readonly iconEl: HTMLElement
  private readonly textEl: HTMLElement
  private readonly editedEl: HTMLElement
  private saving = false
  private mtime = 0
  private stage: 0 | 1 | 2 = 0

  constructor(parent: HTMLElement) {
    this.el = parent.createDiv({ cls: 'notilla-status' })
    this.stateEl = this.el.createDiv({ cls: 'notilla-save', attr: { 'aria-live': 'polite' } })
    this.iconEl = this.stateEl.createSpan({ cls: 'notilla-save-icon' })
    this.textEl = this.stateEl.createSpan({ cls: 'notilla-save-text' })
    this.editedEl = this.el.createDiv({ cls: 'notilla-edited' })
    this.draw()
  }

  setSaving(saving: boolean): void {
    if (saving === this.saving) return
    this.saving = saving
    this.draw()
  }

  setMtime(mtime: number): void {
    this.mtime = mtime
    this.drawEdited()
  }

  /** 0: alles, 1: „Gespeichert“, 2: nur Häkchen (und kein „Bearbeitet“). */
  setStage(stage: 0 | 1 | 2): void {
    if (stage === this.stage) return
    this.stage = stage
    this.draw()
  }

  tick(): void { this.drawEdited() }

  private draw(): void {
    setIcon(this.iconEl, this.saving ? 'loader' : 'check')
    this.stateEl.toggleClass('is-saving', this.saving)
    const full = this.saving ? 'Speichert …' : 'Alle Änderungen gespeichert'
    const text = this.stage === 0 ? full : this.stage === 1 ? (this.saving ? 'Speichert …' : 'Gespeichert') : ''
    this.textEl.setText(text)
    this.stateEl.setAttr('aria-label', full)
    this.editedEl.toggleClass('is-hidden', this.stage === 2)
    this.drawEdited()
  }

  private drawEdited(): void {
    if (this.mtime === 0) { this.editedEl.setText(''); return }
    this.editedEl.setText(editedLabel(this.mtime, new Date()))
    this.editedEl.setAttr('title', fullDate(this.mtime))
  }
}
