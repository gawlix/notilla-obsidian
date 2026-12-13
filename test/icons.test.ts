import assert from 'node:assert/strict'
import { test } from 'node:test'
import { iconFor } from '../src/core/icons.ts'

const icons = { 'Ausbildung': { name: 'book', color: 'blue' as const }, 'a.md': { name: 'star' } }

test('eigenes Icon geht vor, mit Farbe', () => {
  assert.deepEqual(iconFor('Ausbildung', true, icons, true), { name: 'book', color: 'blue', standard: false })
  assert.deepEqual(iconFor('a.md', false, icons, true), { name: 'star', standard: false })
})

test('Standard-Icons: Ordner, Notiz, Bild, Canvas, sonstige Datei', () => {
  assert.deepEqual(iconFor('Projekte', true, icons, true), { name: 'folder', standard: true })
  assert.deepEqual(iconFor('Projekte/b.md', false, icons, true), { name: 'file-text', standard: true })
  assert.equal(iconFor('Anhänge/x.PNG', false, icons, true)?.name, 'image')
  assert.equal(iconFor('Plan.canvas', false, icons, true)?.name, 'layout-dashboard')
  assert.equal(iconFor('doc.pdf', false, icons, true)?.name, 'file')
})

test('ohne Standard-Icons nur eigene', () => {
  assert.equal(iconFor('Projekte', true, icons, false), null)
  assert.equal(iconFor('Ausbildung', true, icons, false)?.name, 'book')
})

test('NFD-Pfad findet das eigene Icon', () => {
  assert.equal(iconFor('Bücher', true, { 'Bücher': { name: 'book' } }, false)?.name, 'book')
})
