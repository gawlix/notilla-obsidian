// Gemeinsames für die Kanban-Ansichten: Ziehen am Mac, langes Drücken am iPhone, Umschalter Liste/Kanban.
import type { BoardView } from '../core/data.ts'

const MIME = 'application/x-notilla-card'

/** Karte ziehbar machen; `id` wandert beim Ablegen mit. */
export function draggableCard(card: HTMLElement, id: string): void {
  card.draggable = true
  card.addEventListener('dragstart', (e) => {
    e.dataTransfer?.setData(MIME, id)
    e.dataTransfer?.setData('text/plain', id)
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
    card.addClass('is-dragging')
  })
  card.addEventListener('dragend', () => card.removeClass('is-dragging'))
}

/** Spalte nimmt Karten an; `drop` bekommt die id der Karte. */
export function dropLane(lane: HTMLElement, drop: (id: string) => void): void {
  let depth = 0
  lane.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer?.types.includes(MIME)) return
    depth++
    lane.addClass('is-over')
  })
  lane.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1)
    if (depth === 0) lane.removeClass('is-over')
  })
  lane.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types.includes(MIME)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  })
  lane.addEventListener('drop', (e) => {
    depth = 0
    lane.removeClass('is-over')
    const id = e.dataTransfer?.getData(MIME)
    if (!id) return
    e.preventDefault()
    drop(id)
  })
}

/** Langes Drücken mit dem Finger (500 ms) ruft `open` auf; der Klick danach wird verschluckt. */
export function longPress(el: HTMLElement, open: (x: number, y: number) => void): void {
  let timer = 0
  let start: { x: number; y: number } | null = null
  let fired = false
  const cancel = () => { window.clearTimeout(timer); start = null }
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return
    fired = false
    start = { x: e.clientX, y: e.clientY }
    timer = window.setTimeout(() => {
      if (start === null) return
      fired = true
      open(start.x, start.y)
      start = null
    }, 500)
  })
  el.addEventListener('pointermove', (e) => {
    if (start !== null && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) cancel()
  })
  el.addEventListener('pointerup', cancel)
  el.addEventListener('pointercancel', cancel)
  el.addEventListener('click', (e) => {
    if (!fired) return
    fired = false
    e.preventDefault()
    e.stopPropagation()
  }, true)
}

/** Umschalter Liste/Kanban wie in den Entwürfen. */
export function viewSwitch(parent: HTMLElement, current: BoardView, change: (v: BoardView) => void): void {
  const box = parent.createDiv({ cls: 'notilla-seg', attr: { role: 'group', 'aria-label': 'Ansicht' } })
  for (const [v, text] of [['list', 'Liste'], ['kanban', 'Kanban']] as const) {
    const b = box.createEl('button', { text, attr: { type: 'button', 'aria-pressed': String(v === current) } })
    b.toggleClass('is-active', v === current)
    b.addEventListener('click', () => { if (v !== current) change(v) })
  }
}
