import type { Menu, MenuItem } from 'obsidian'
import { longPress } from '../projects/board.ts'

/** Obsidian hat Untermenüs, nennt sie aber nicht in den Typen. null: nicht vorhanden. */
export function submenuOf(item: MenuItem): Menu | null {
  const fn = (item as unknown as { setSubmenu?: () => Menu }).setSubmenu
  return typeof fn === 'function' ? fn.call(item) : null
}

export function tint(item: MenuItem, color: string): void {
  const dom = (item as unknown as { dom?: HTMLElement }).dom
  const icon = dom?.querySelector<HTMLElement>('.menu-item-icon')
  if (icon) icon.style.color = color
}

/**
 * Am iPhone kommt beim langen Drücken kein Rechtsklick (`contextmenu`). Dann löst langes Drücken mit dem Finger den
 * Rechtsklick selbst aus, an der Stelle des Fingers, damit dieselben Menüs wie am Mac aufgehen.
 */
export function longPressMenu(el: HTMLElement): void {
  longPress(el, (x, y) => {
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }))
  })
}

/** Zeile per Tastatur erreichbar: Tab hält an, Enter oder Leertaste löst `open` aus (nicht auf Knöpfen darin). */
export function keyboardRow(row: HTMLElement, open: () => void): void {
  row.tabIndex = 0
  row.setAttr('role', 'button')
  row.addEventListener('keydown', (ev) => {
    if (ev.target !== row || (ev.key !== 'Enter' && ev.key !== ' ')) return
    ev.preventDefault()
    open()
  })
}
