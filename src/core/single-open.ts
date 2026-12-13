// Jede Datei nur einmal offen: welcher andere Tab zeigt dieselbe Datei schon? (ohne Obsidian, testbar)

export interface OpenLeaf {
  id: string
  /** Pfad der gezeigten Datei; null bei leeren Tabs und Seiten ohne Datei. */
  path: string | null
  /** Im Hauptbereich (nicht in einer Seitenleiste). */
  main: boolean
  /** Art der Ansicht (markdown, canvas, pdf …); nur gleiche Arten gelten als Doppel. */
  type: string
}

/** Id des Tabs, der die Datei von `activeId` schon zeigt; null, wenn es keinen gibt. */
export function duplicateOf(activeId: string, leaves: readonly OpenLeaf[]): string | null {
  const active = leaves.find((l) => l.id === activeId)
  if (!active || !active.main || active.path === null) return null
  const p = active.path.normalize('NFC')
  const other = leaves.find((l) => l.id !== activeId && l.main && l.type === active.type && l.path !== null && l.path.normalize('NFC') === p)
  return other?.id ?? null
}
