// Bases: `Literatur.base` anlegen und die Ansicht „Regal“ anmelden. Die Bases-Klassen gibt es erst ab Obsidian 1.10;
// die Ansicht wird deshalb erst gebaut, wenn `registerBasesView` da ist (ältere Versionen: nur die Literatur-Seite).
import * as obsidian from 'obsidian'
import { longPressMenu } from '../views/menu-util.ts'
import { Keymap, normalizePath, Notice, type QueryController } from 'obsidian'
import { BASE_FILE_NAME, baseFileText, REGAL_VIEW } from '../core/literature/base-file.ts'
import { isLawKind, kindInfo } from '../core/literature/kinds.ts'
import type { Work } from '../core/literature/work.ts'
import type NotillaPlugin from '../main.ts'
import { workMenu } from './actions.ts'
import { openWork } from './open.ts'
import { renderGrid, renderShelfRow } from './shelf.ts'

export function basePath(plugin: NotillaPlugin): string {
  return normalizePath(`${plugin.store.data.settings.literatureFolder}/${BASE_FILE_NAME}`)
}

/** Legt `Literatur.base` an, wenn es sie nicht gibt; `overwrite` (Einstellungen, mit Rückfrage) ersetzt sie. */
export async function ensureBaseFile(plugin: NotillaPlugin, overwrite: boolean): Promise<void> {
  const vault = plugin.app.vault
  const folder = normalizePath(plugin.store.data.settings.literatureFolder)
  const path = basePath(plugin)
  const custom = plugin.literature.custom()
  const text = baseFileText(folder, custom.filter((c) => isLawKind(c.id, custom)).map((c) => c.id))
  try {
    const existing = vault.getFileByPath(path)
    if (existing) {
      if (overwrite) await vault.modify(existing, text)
      return
    }
    if (!vault.getFolderByPath(folder)) return
    await vault.create(path, text)
  } catch (e) {
    if (overwrite) new Notice(`Literatur.base konnte nicht geschrieben werden: ${e instanceof Error ? e.message : String(e)}`)
  }
}

interface BasesApi { registerBasesView?: (id: string, reg: unknown) => boolean }

/** Meldet „Regal“ bei Bases an; false, wenn Obsidian zu alt ist oder Bases im Tresor aus ist. */
export function registerRegal(plugin: NotillaPlugin): boolean {
  const api = plugin as unknown as BasesApi
  const Base = (obsidian as unknown as { BasesView?: typeof obsidian.BasesView }).BasesView
  if (typeof api.registerBasesView !== 'function' || Base === undefined) return false
  class RegalView extends Base {
    type = REGAL_VIEW
    private readonly root: HTMLElement

    constructor(controller: QueryController, containerEl: HTMLElement) {
      super(controller)
      this.root = containerEl.createDiv({ cls: 'notilla-regal-bases notilla-lit' })
    }

    onDataUpdated(): void {
      const root = this.root
      root.empty()
      const lit = plugin.literature
      const custom = lit.custom()
      const open = (w: Work, ev: MouseEvent): void => void openWork(plugin, w.path, Keymap.isModEvent(ev) !== false)
      const toWorks = (entries: readonly { file: obsidian.TFile }[]): Work[] =>
        entries.map((e) => lit.work(e.file.path)).filter((w): w is Work => w !== null)
      const groups = this.data.groupedData
      const grouped = groups.length > 1 || (groups.length === 1 && groups[0]!.hasKey())
      if (!grouped) {
        const works = toWorks(this.data.data)
        if (works.length === 0) root.createDiv({ cls: 'notilla-lit-empty', text: 'Hier ist gerade keine Quelle.' })
        else renderGrid(root, plugin.app, works, custom, open)
      } else {
        for (const g of groups) {
          const works = toWorks(g.entries)
          if (works.length === 0) continue
          const key = g.hasKey() ? String(g.key?.toString() ?? '') : ''
          const label = key === '' ? 'Ohne Art' : kindInfo(key, custom)?.plural ?? key
          const sec = root.createDiv({ cls: 'notilla-lit-shelf' })
          const h = sec.createDiv({ cls: 'notilla-lit-shelf-head' })
          h.createSpan({ cls: 'notilla-lit-shelf-name', text: label })
          h.createSpan({ cls: 'notilla-lit-shelf-count', text: String(works.length) })
          renderShelfRow(sec, plugin.app, works, custom, open)
        }
      }
      for (const el of Array.from(root.querySelectorAll<HTMLElement>('.notilla-shelf-item'))) {
        longPressMenu(el)
        el.addEventListener('contextmenu', (ev) => {
          const w = el.dataset['path'] ? lit.work(el.dataset['path']) : null
          if (!w) return
          ev.preventDefault()
          workMenu(plugin, w, { openPage: true }).showAtMouseEvent(ev)
        })
      }
    }
  }
  return api.registerBasesView(REGAL_VIEW, {
    name: 'Regal',
    icon: 'library',
    factory: (controller: QueryController, containerEl: HTMLElement) => new RegalView(controller, containerEl),
  })
}
