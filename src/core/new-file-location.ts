// Entscheidung, ob und wie Obsidians „Standardort für neue Notizen“ geändert wird (ohne Obsidian, testbar).
import type { Settings } from './data.ts'

export interface Want { location: 'root' | 'folder'; folder: string }
/** Obsidians Wert vor dem ersten Überschreiben. */
export interface Prev { location: string; folder: string }
export interface Current { location: unknown; folder: unknown }

export function wantFor(s: Pick<Settings, 'inboxFolder' | 'newNotesIn' | 'newNotesFolder'>): Want {
  if (s.newNotesIn === 'root') return { location: 'root', folder: '' }
  const folder = s.newNotesIn === 'inbox' ? s.inboxFolder : s.newNotesFolder
  return folder.trim() === '' ? { location: 'root', folder: '' } : { location: 'folder', folder }
}

function same(c: Current, w: Want): boolean {
  if (c.location !== w.location) return false
  return w.location === 'root' || c.folder === w.folder
}

function asPrev(c: Current): Prev {
  return { location: typeof c.location === 'string' ? c.location : 'current', folder: typeof c.folder === 'string' ? c.folder : '' }
}

/** Auf `want` setzen; beim ersten Mal den bisherigen Wert merken. */
export function planLocation(current: Current, prev: Prev | null, want: Want): { set: Want | null; prev: Prev | null } {
  if (same(current, want)) return { set: null, prev }
  return { set: want, prev: prev ?? asPrev(current) }
}

/** Den gemerkten Wert zurückstellen, aber nur, wenn noch unser Wert eingestellt ist. */
export function planLocationRestore(current: Current, prev: Prev | null, want: Want): { set: Prev | null } {
  if (prev === null || !same(current, want)) return { set: null }
  return { set: prev }
}
