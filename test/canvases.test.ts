import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canvasRows, filterCanvases, newCanvasPath, EMPTY_CANVAS } from '../src/core/canvases.ts'

const files = [
  { path: 'Spaces/Alt.canvas', extension: 'canvas', mtime: 1 },
  { path: 'Spaces/Neu.canvas', extension: 'canvas', mtime: 5 },
  { path: 'Notiz.md', extension: 'md', mtime: 9 },
  { path: '.obsidian/x.canvas', extension: 'canvas', mtime: 9 },
  { path: 'Archiv/Weg.canvas', extension: 'canvas', mtime: 9 },
  { path: 'Oben.canvas', extension: 'canvas', mtime: 3 },
]

test('canvasRows: nur Canvas, ohne .obsidian und Ausschlüsse, neueste zuerst', () => {
  const rows = canvasRows(files, ['Archiv'])
  assert.deepEqual(rows.map((r) => r.path), ['Spaces/Neu.canvas', 'Oben.canvas', 'Spaces/Alt.canvas'])
  assert.deepEqual(rows[0], { path: 'Spaces/Neu.canvas', name: 'Neu', folder: 'Spaces', mtime: 5 })
  assert.equal(rows[1]?.folder, '')
})

test('filterCanvases: Name und Ordner, ohne Groß/klein', () => {
  const rows = canvasRows(files, [])
  assert.deepEqual(filterCanvases(rows, 'neu').map((r) => r.name), ['Neu'])
  assert.deepEqual(filterCanvases(rows, 'SPACES').map((r) => r.name), ['Neu', 'Alt'])
  assert.equal(filterCanvases(rows, '  ').length, rows.length)
})

test('newCanvasPath: freier Name im Ordner', () => {
  assert.equal(newCanvasPath('Spaces', new Set()), 'Spaces/Unbenannt.canvas')
  assert.equal(newCanvasPath('Spaces', new Set(['Spaces/Unbenannt.canvas', 'Spaces/Unbenannt 1.canvas'])), 'Spaces/Unbenannt 2.canvas')
  assert.equal(newCanvasPath('', new Set()), 'Unbenannt.canvas')
})

test('EMPTY_CANVAS ist gültiges leeres Canvas', () => {
  assert.deepEqual(JSON.parse(EMPTY_CANVAS), { nodes: [], edges: [] })
})
