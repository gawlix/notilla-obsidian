// Regeln für Zeile 2 und das Werkzeug-Overlay (Notilla: NoteToolsDrawer).
import { TOOL_KINDS } from './data.ts'

export const MIN_DRAWER = 140
export const TOP_FREE = 24

const clampRatio = (r: number) => Math.min(0.8, Math.max(0.2, r))

export function drawerHeight(ratio: number, available: number): number {
  const want = Math.max(Math.round(available * clampRatio(ratio)), MIN_DRAWER)
  return Math.max(Math.min(want, available - TOP_FREE), 0)
}

export function ratioFor(height: number, available: number): number {
  if (available <= 0) return 0.4
  return Math.round(clampRatio(height / available) * 1000) / 1000
}

export type MoveTo = 'left' | 'right' | 'first' | 'last'

export function moveTool(tools: readonly string[], kind: string, to: MoveTo): string[] {
  const i = tools.indexOf(kind)
  if (i < 0) return [...tools]
  const rest = tools.filter((t) => t !== kind)
  const at = to === 'first' ? 0 : to === 'last' ? rest.length : to === 'left' ? Math.max(i - 1, 0) : Math.min(i + 1, rest.length)
  return [...rest.slice(0, at), kind, ...rest.slice(at)]
}

export function hiddenTools(tools: readonly string[]): string[] {
  return TOOL_KINDS.filter((k) => !tools.includes(k))
}

export type RowMode = 'full' | 'activeOnly' | 'icons' | 'scroll'

export function rowMode(width: number, needed: { full: number; activeOnly: number; icons: number }): RowMode {
  if (width >= needed.full) return 'full'
  if (width >= needed.activeOnly) return 'activeOnly'
  if (width >= needed.icons) return 'icons'
  return 'scroll'
}
