// Entscheidung, ob und wie Obsidians „Ordner für neue Anhänge“ geändert wird (ohne Obsidian, testbar).

export interface AttachPlan { set: string | null; prev: string | null }

/** Auf `folder` setzen; beim ersten Mal den bisherigen Wert merken. */
export function planAttach(current: unknown, prev: string | null, folder: string): AttachPlan {
  if (current === folder) return { set: null, prev }
  return { set: folder, prev: prev ?? (typeof current === 'string' ? current : '') }
}

/** Den gemerkten Wert zurückstellen, aber nur, wenn noch unser Ordner eingestellt ist. */
export function planRestore(current: unknown, prev: string | null, folder: string): { set: string | null; prev: null } {
  if (prev === null || current !== folder) return { set: null, prev: null }
  return { set: prev, prev: null }
}
