// Dialog „Neues Projekt“: legt `<Projektordner>/<Name>/<Name>.md` an und öffnet die Projektseite.
import { Modal, Notice, Setting, TFolder, normalizePath } from 'obsidian'
import { invalidProjectName, newProjectDoc, PROJECT_COLORS, type ProjectColor } from '../core/projects.ts'
import type NotillaPlugin from '../main.ts'
import { openProject } from './open.ts'
import { projectColor } from './ring.ts'

export class NewProjectModal extends Modal {
  private readonly plugin: NotillaPlugin
  private name = ''
  private goal = ''
  private color: ProjectColor = 'akzent'
  private due = ''
  private busy = false

  constructor(plugin: NotillaPlugin) {
    super(plugin.app)
    this.plugin = plugin
  }

  override onOpen(): void {
    this.setTitle('Neues Projekt')
    const el = this.contentEl
    el.addClass('notilla-newproject')
    new Setting(el).setName('Name').addText((t) => {
      t.setPlaceholder('Zum Beispiel Webseite Friseur').onChange((v) => { this.name = v })
      t.inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) void this.create() })
      window.setTimeout(() => t.inputEl.focus(), 0)
    })
    new Setting(el).setName('Ziel').addText((t) => t.setPlaceholder('Was am Ende stehen soll').onChange((v) => { this.goal = v }))
    const colors = new Setting(el).setName('Farbe').controlEl.createDiv({ cls: 'notilla-newproject-colors' })
    const dots: HTMLButtonElement[] = []
    for (const c of PROJECT_COLORS) {
      const dot = colors.createEl('button', { cls: 'notilla-newproject-dot', attr: { 'aria-label': c, type: 'button' } })
      dot.style.setProperty('--dot', projectColor(c))
      dot.toggleClass('is-active', c === this.color)
      dot.addEventListener('click', () => {
        this.color = c
        dots.forEach((d) => d.toggleClass('is-active', d === dot))
      })
      dots.push(dot)
    }
    new Setting(el).setName('Frist').addText((t) => {
      t.inputEl.type = 'date'
      t.onChange((v) => { this.due = v })
    })
    new Setting(el)
      .addButton((b) => b.setButtonText('Abbrechen').onClick(() => this.close()))
      .addButton((b) => b.setButtonText('Projekt anlegen').setCta().onClick(() => void this.create()))
  }

  private async create(): Promise<void> {
    if (this.busy) return
    const name = this.name.trim()
    if (invalidProjectName(name)) {
      new Notice(name === '' ? 'Bitte einen Namen eingeben.' : 'Der Name enthält Zeichen, die nicht gehen.')
      return
    }
    const root = this.plugin.store.data.settings.projectFolder
    const folder = normalizePath(`${root}/${name}`)
    const vault = this.app.vault
    if (vault.getAbstractFileByPath(folder) !== null) { new Notice('Ein Projekt mit diesem Namen gibt es schon.'); return }
    this.busy = true
    try {
      if (!(vault.getAbstractFileByPath(root) instanceof TFolder)) await vault.createFolder(root)
      await vault.createFolder(folder)
      const path = `${folder}/${name}.md`
      await vault.create(path, newProjectDoc({ goal: this.goal, color: this.color, due: /^\d{4}-\d{2}-\d{2}$/.test(this.due) ? this.due : null }))
      this.close()
      await this.plugin.projects.refresh()
      await openProject(this.plugin, path, false)
    } catch (e: unknown) {
      new Notice(`Projekt konnte nicht angelegt werden: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      this.busy = false
    }
  }

  override onClose(): void {
    this.contentEl.empty()
  }
}
