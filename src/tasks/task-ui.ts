// Gemeinsames für Schnelleingabe (F1) und Aufgabe (F2): Datum wählen, Tageswort, Eingangsnotiz, Schreiben mit Hinweis.
import { Menu, normalizePath, Notice, TFile, type App } from 'obsidian'
import { isoAdd } from '../core/tasks/dates.ts'
import type { EditResult } from '../core/tasks/edit.ts'
import { today } from '../literature/actions.ts'
import type NotillaPlugin from '../main.ts'

/** „Heute“, „Morgen“ oder „Fr., 11. Dez.“. */
export function dayLabel(iso: string): string {
  const now = today()
  if (iso === now) return 'Heute'
  if (iso === isoAdd(now, 1)) return 'Morgen'
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
  const opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }
  if (y !== Number(now.slice(0, 4))) opts.year = 'numeric'
  return date.toLocaleDateString('de-DE', opts)
}

/** Menü Heute / Morgen / Nächste Woche / Datum wählen … / Entfernen. `set(null)` entfernt. */
export function dateMenu(anchor: HTMLElement, current: string | null, set: (iso: string | null) => void): void {
  const now = today()
  const monday = isoAdd(now, ((1 - new Date(`${now}T12:00:00`).getDay() + 7) % 7) || 7)
  const menu = new Menu()
  const item = (title: string, icon: string, iso: string) =>
    menu.addItem((i) => i.setTitle(title).setIcon(icon).setChecked(current === iso).onClick(() => set(iso)))
  item('Heute', 'star', now)
  item('Morgen', 'sunrise', isoAdd(now, 1))
  item('Nächste Woche', 'calendar-range', monday)
  menu.addItem((i) => i.setTitle('Datum wählen …').setIcon('calendar').onClick(() => pickDate(anchor, current, set)))
  if (current !== null) {
    menu.addSeparator()
    menu.addItem((i) => i.setTitle('Entfernen').setIcon('x').onClick(() => set(null)))
  }
  const r = anchor.getBoundingClientRect()
  menu.showAtPosition({ x: r.left, y: r.bottom + 4 })
}

/** Eingebauter Datumswähler des Systems (Mac und iPhone). */
function pickDate(anchor: HTMLElement, current: string | null, set: (iso: string) => void): void {
  // nicht in den Knopf hängen: ein Klick darauf ginge sonst an den Knopf weiter und öffnete das Menü erneut
  const host = anchor.closest('.modal') ?? anchor.ownerDocument.body
  const input = host.createEl('input', { type: 'date', cls: 'notilla-date-input' })
  const r = anchor.getBoundingClientRect()
  input.style.left = `${r.left}px`
  input.style.top = `${r.bottom}px`
  input.value = current ?? today()
  input.addEventListener('change', () => { if (/^\d{4}-\d{2}-\d{2}$/.test(input.value)) set(input.value) })
  input.addEventListener('blur', () => window.setTimeout(() => input.remove(), 300))
  input.focus()
  const picker = input as HTMLInputElement & { showPicker?: () => void }
  try { picker.showPicker?.() } catch { input.click() }
}

/** Eingangsnotiz; fehlt sie, wird sie (samt Ordner) angelegt. */
export async function ensureInboxNote(plugin: NotillaPlugin): Promise<string> {
  const path = normalizePath(plugin.store.data.settings.inboxNote)
  const vault = plugin.app.vault
  const found = vault.getMarkdownFiles().find((f) => f.path.normalize('NFC') === path.normalize('NFC'))
  if (found) return found.path
  const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  if (folder !== '' && !vault.getAbstractFileByPath(folder)) await vault.createFolder(folder).catch(() => undefined)
  const file = await vault.create(path, '')
  return file.path
}

export function isInboxPath(plugin: NotillaPlugin, path: string): boolean {
  return normalizePath(plugin.store.data.settings.inboxNote).normalize('NFC') === path.normalize('NFC')
}

/** Änderung schreiben und bei Misserfolg Bescheid geben. true: geschrieben. */
export async function writeTask(plugin: NotillaPlugin, path: string, make: (doc: string) => EditResult): Promise<boolean> {
  let result: EditResult = { ok: false, reason: 'moved' }
  const found = await plugin.projects.write(path, (doc) => {
    result = make(doc)
    return result.ok ? result.change : null
  })
  if (result.ok) return true
  if (!found && plugin.app.vault.getAbstractFileByPath(path) === null) new Notice('Die Notiz gibt es nicht mehr.')
  else if (result.reason === 'recurring') new Notice('Wiederkehrende Aufgabe: bitte in der Notiz abhaken.')
  else if (result.reason === 'moved') new Notice('Die Notiz hat sich geändert, bitte noch einmal.')
  return false
}

export function openTaskLine(app: App, path: string, line: number, newTab: boolean): void {
  const f = app.vault.getAbstractFileByPath(path)
  if (!(f instanceof TFile)) return
  void app.workspace.getLeaf(newTab ? 'tab' : false).openFile(f, { eState: { line } })
}
