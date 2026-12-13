// Inhalt von `Literatur.base` (Obsidian Bases): alle Werke direkt im Literatur-Ordner ohne Gesetze, Ansichten „Regal“
// (die Ansicht des Plugins) und „Tabelle“ (Obsidians Tabelle).
export const BASE_FILE_NAME = 'Literatur.base'
export const REGAL_VIEW = 'notilla-regal'

const exprString = (s: string): string => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'
const yamlSingle = (s: string): string => "'" + s.replace(/'/g, "''") + "'"

/** `lawKinds`: Kennungen eigener Gesetzes-Arten (z. B. „gesetze“); „gesetz“ ist immer dabei. */
export function baseFileText(folder: string, lawKinds: readonly string[]): string {
  const laws = [...new Set(['gesetz', ...lawKinds])]
  const filters = [
    `file.folder == ${exprString(folder)}`,
    'file.ext == "md"',
    ...laws.map((k) => `note.art != ${exprString(k)}`),
  ]
  const columns = ['file.name', 'note.art', 'note.status', 'note.autor', 'note.jahr', 'note.bewertung', 'note.plattform']
  return [
    'filters:',
    '  and:',
    ...filters.map((f) => `    - ${yamlSingle(f)}`),
    'views:',
    `  - type: ${REGAL_VIEW}`,
    '    name: Regal',
    '    groupBy:',
    '      property: note.art',
    '      direction: ASC',
    '  - type: table',
    '    name: Tabelle',
    '    order:',
    ...columns.map((c) => `      - ${c}`),
    '',
  ].join('\n')
}
