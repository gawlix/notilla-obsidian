// Kontextmenü eines Stichworts (Übersicht, Widget, Seite): Öffnen, Umbenennen, Farbe, Löschen.
import type { Menu } from 'obsidian'
import { colorFor, setColor } from '../core/data.ts'
import { COLOR_NAMES, PALETTE, type ColorId } from '../core/keywords.ts'
import type NotillaPlugin from '../main.ts'
import { DeleteKeywordModal, RenameKeywordModal } from './keyword-dialogs.ts'
import { submenuOf, tint } from './menu-util.ts'
import { openKeywordPage } from './open.ts'

const COLORS = Object.keys(PALETTE) as ColorId[]

export function keywordMenu(menu: Menu, plugin: NotillaPlugin, name: string): void {
  menu.addItem((i) => i.setTitle('Stichwort öffnen').setIcon('tag').onClick(() => void openKeywordPage(plugin, name, false)))
  menu.addItem((i) => i.setTitle('In neuem Tab öffnen').setIcon('file-plus').onClick(() => void openKeywordPage(plugin, name, true)))

  colorItems(menu, plugin, name)

  menu.addSeparator()
  menu.addItem((i) => i.setTitle('Umbenennen …').setIcon('pencil').onClick(() => new RenameKeywordModal(plugin, name).open()))
  menu.addItem((i) => i.setTitle('Stichwort löschen').setIcon('trash-2').setWarning(true).onClick(() => new DeleteKeywordModal(plugin, name).open()))
}

/** „Farbe“ mit Standard und den 8 Farben, als Untermenü wenn möglich. */
export function colorItems(menu: Menu, plugin: NotillaPlugin, name: string): void {
  const current = colorFor(plugin.store.data, name)
  const pick = (c: ColorId | null) => void plugin.store.update((d) => setColor(d, name, c))
  const fill = (m: Menu, prefix: string) => {
    m.addItem((i) => i.setTitle(`${prefix}Standard`).setIcon('circle-off').setChecked(current === undefined).onClick(() => pick(null)))
    for (const c of COLORS) {
      m.addItem((i) => {
        i.setTitle(`${prefix}${COLOR_NAMES[c]}`).setIcon('circle').setChecked(current === c).onClick(() => pick(c))
        tint(i, PALETTE[c])
      })
    }
  }
  let sub: Menu | null = null
  menu.addItem((i) => {
    i.setTitle('Farbe').setIcon('palette')
    sub = submenuOf(i)
  })
  if (sub) fill(sub, '')
  else { menu.addSeparator(); fill(menu, 'Farbe: ') }

}
