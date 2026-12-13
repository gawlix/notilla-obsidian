// Tasten im Feld „Stichwort hinzufügen“ für die Pillen davor (Notilla: NoteBarKeys).

export interface PillState { selected: number | null }
export interface PillResult extends PillState { action: 'none' | 'remove' | 'blur'; index?: number; handled: boolean }

export function pillKey(state: PillState, key: string, inputEmpty: boolean, count: number): PillResult {
  const sel = state.selected !== null && state.selected < count ? state.selected : null
  const none = (selected: number | null, handled: boolean): PillResult => ({ selected, action: 'none', handled })
  if (key === 'Escape') return sel !== null ? none(null, true) : { selected: null, action: 'blur', handled: true }
  if (!inputEmpty || count === 0) return none(null, false)
  switch (key) {
    case 'Backspace':
      return sel === null ? none(count - 1, true) : { selected: null, action: 'remove', index: sel, handled: true }
    case 'ArrowLeft':
      return none(sel === null ? count - 1 : Math.max(sel - 1, 0), true)
    case 'ArrowRight':
      if (sel === null) return none(null, false)
      return none(sel + 1 < count ? sel + 1 : null, true)
    default:
      return none(null, false)
  }
}
