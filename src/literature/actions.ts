// Schreib-Aktionen an Werken und das gemeinsame Werk-Menü (Notilla: WorkMenu, LiteratureView.swift:706).
import { Menu, Notice, TFile } from 'obsidian'
import { isLawKind, KIND_ORDER, kindInfo, statusChoices, statusLabel, UNIT_PLURAL, type Status } from '../core/literature/kinds.ts'
import { isNested, normalizeLink, setCoverDoc, setKindDoc, setStatusDoc, setUnitDoc } from '../core/literature/edit.ts'
import { progressUnit, type Work } from '../core/literature/work.ts'
import type NotillaPlugin from '../main.ts'
import { applyDoc } from '../services/writer.ts'
import { submenuOf } from '../views/menu-util.ts'
import { ConfirmTrashModal } from '../services/trash.ts'

export function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function fileOf(plugin: NotillaPlugin, path: string): TFile | null {
  const v = plugin.app.vault
  return v.getFileByPath(path) ?? v.getFileByPath(path.normalize('NFD')) ?? null
}

/** Link aus dem Frontmatter öffnen: nur http/https (von Hand eingetragene `file://` o. Ä. nicht; Prüfung 09.12., Punkt 4). */
export function openLink(raw: string): void {
  const url = normalizeLink(raw)
  if (url === null || url === '') { new Notice('Dieser Link lässt sich nicht öffnen: nur Adressen mit http oder https.'); return }
  window.open(url, '_blank')
}

/**
 * Werk-Datei ändern. `key`: blieb das Dokument gleich und ist diese Angabe von Hand verschachtelt, sagt ein Hinweis,
 * dass sie hier nicht geändert werden kann (sonst war sie einfach schon so, z. B. Doppelklick; Prüfung 09.12., Punkt 8).
 * Gibt zurück, ob geschrieben wurde.
 */
export async function writeWork(plugin: NotillaPlugin, path: string, make: (doc: string) => string | null,
  opts: { what?: string; invalid?: string; key?: string } = {}): Promise<boolean> {
  const file = fileOf(plugin, path)
  if (!file) { new Notice('Diese Quelle gibt es nicht mehr.'); return false }
  try {
    const r = await applyDoc(plugin.app, file, make)
    if (r === 'invalid') { if (opts.invalid) new Notice(opts.invalid); return false }
    if (r === 'same' && opts.key !== undefined && isNested(await plugin.app.vault.cachedRead(file), opts.key)) {
      new Notice(`${opts.what ?? 'Diese Angabe'} kann hier nicht geändert werden: das Frontmatter ist von Hand verschachtelt.`)
      return false
    }
    return r === 'written'
  } catch (e) {
    new Notice(`${opts.what ?? 'Die Änderung'} konnte nicht gespeichert werden: ${e instanceof Error ? e.message : String(e)}`)
    return false
  }
}

export function setStatus(plugin: NotillaPlugin, w: Work, status: Status | null): void {
  if (w.status === status) return
  void writeWork(plugin, w.path, (doc) => setStatusDoc(doc, w, status, today(), plugin.literature.custom()),
    { what: 'Der Status', key: 'status' })
}

export function setKind(plugin: NotillaPlugin, w: Work, kind: string | null): void {
  if (w.kind === kind) return
  void writeWork(plugin, w.path, (doc) => setKindDoc(doc, kind), { what: 'Die Art', key: 'art' })
}

/** Arten zur Wahl: feste ohne Gesetz, dann eigene ohne Gesetzes-Arten. */
export function kindChoices(plugin: NotillaPlugin): string[] {
  const custom = plugin.literature.custom()
  return [...KIND_ORDER, ...custom.map((c) => c.id)].filter((id) => !isLawKind(id, custom))
}

export interface WorkMenuHooks { onDeleted?: () => void; openPage?: boolean }

/** Kontextmenü und „⋯“ eines Werks. */
export function workMenu(plugin: NotillaPlugin, w: Work, hooks: WorkMenuHooks = {}): Menu {
  const custom = plugin.literature.custom()
  const menu = new Menu()
  const statusItem = (sub: Menu): void => {
    for (const s of statusChoices(w.kind, w.status, custom)) {
      sub.addItem((i) => i.setTitle(statusLabel(s, w.kind, custom)).setChecked(w.status === s).onClick(() => setStatus(plugin, w, s)))
    }
    sub.addItem((i) => i.setTitle('Ohne Status').setChecked(w.status === null).onClick(() => setStatus(plugin, w, null)))
  }
  menu.addItem((i) => { i.setTitle('Status setzen').setIcon('circle-dot'); statusItem(submenuOf(i) ?? menu) })
  menu.addItem((i) => {
    i.setTitle('Art setzen').setIcon('shapes')
    const sub = submenuOf(i) ?? menu
    for (const id of kindChoices(plugin)) {
      sub.addItem((x) => x.setTitle(kindInfo(id, custom)?.singular ?? id).setChecked(w.kind === id).onClick(() => setKind(plugin, w, id)))
    }
    sub.addItem((x) => x.setTitle('Ohne Art').setChecked(w.kind === null).onClick(() => setKind(plugin, w, null)))
  })
  const info = w.kind === null ? null : kindInfo(w.kind, custom)
  if (info && info.units.length > 1) {
    const now = progressUnit(w, custom)
    menu.addItem((i) => {
      i.setTitle('Fortschritt in').setIcon('ruler')
      const sub = submenuOf(i) ?? menu
      for (const u of info.units) {
        sub.addItem((x) => x.setTitle(UNIT_PLURAL[u]).setChecked(now === u).onClick(() => {
          void writeWork(plugin, w.path, (doc) => setUnitDoc(doc, w, u, custom), { what: 'Die Einheit' })
        }))
      }
    })
  }
  menu.addSeparator()
  menu.addItem((i) => i.setTitle('Cover ändern …').setIcon('image').onClick(() => void import('./work-dialogs.ts').then((m) => m.pickCover(plugin, w))))
  if (w.cover !== '') {
    menu.addItem((i) => i.setTitle('Cover entfernen').setIcon('image-off').onClick(() => {
      void writeWork(plugin, w.path, (doc) => setCoverDoc(doc, null), { what: 'Das Cover', key: 'cover' })
    }))
  }
  if (w.link !== '') menu.addItem((i) => i.setTitle('Link öffnen ↗').setIcon('external-link').onClick(() => openLink(w.link)))
  menu.addItem((i) => i.setTitle('Notiz bearbeiten').setIcon('file-pen').onClick(() => void import('./redirect.ts').then((m) => m.openRaw(plugin, w.path, false))))
  if (hooks.openPage) {
    menu.addItem((i) => i.setTitle('Seite der Quelle öffnen').setIcon('book-open').onClick(() => void import('./open.ts').then((m) => m.openWork(plugin, w.path, false))))
  }
  menu.addSeparator()
  menu.addItem((i) => i.setTitle('Löschen …').setIcon('trash').setWarning(true).onClick(() => {
    const file = fileOf(plugin, w.path)
    if (!file) return
    new ConfirmTrashModal(plugin.app, file, `„${w.title}“ löschen?`,
      'Die Notiz der Quelle geht mit allem, was darin steht. Deine Zettel bleiben.', () => hooks.onDeleted?.()).open()
  }))
  return menu
}
