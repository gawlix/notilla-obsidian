import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addPin, isPinId, morePins, movePin, pinIcon, pinLabel, removePin, renamePinFolder, visiblePins, withInboxPin,
} from '../src/core/sidebar-pins.ts'

test('isPinId', () => {
  assert.equal(isPinId('graph'), true)
  assert.equal(isPinId('folder:A/B'), true)
  assert.equal(isPinId('folder:'), false)
  assert.equal(isPinId('trash'), false)
})

test('pinLabel und pinIcon', () => {
  assert.equal(pinLabel('keywords'), 'Stichworte')
  assert.equal(pinLabel('bookmarks'), 'Lesezeichen')
  assert.equal(pinLabel('folder:Arbeit/Projekte'), 'Projekte')
  assert.equal(pinIcon('literature'), 'library')
  assert.equal(pinIcon('folder:X'), 'folder')
})

test('morePins: Rest in fester Reihenfolge, ohne Literatur wenn aus', () => {
  assert.deepEqual(morePins(['keywords', 'folder:X'], true), ['literature', 'projects', 'tasks', 'attachments', 'graph', 'canvas', 'bookmarks'])
  assert.deepEqual(morePins([], false), ['keywords', 'projects', 'tasks', 'attachments', 'graph', 'canvas', 'bookmarks'])
})

test('visiblePins: fehlender Ordner und abgeschaltete Literatur fallen weg', () => {
  const pins = ['literature', 'keywords', 'folder:Projekte', 'attachments']
  assert.deepEqual(visiblePins(pins, true, () => false), ['literature', 'keywords', 'attachments'])
  assert.deepEqual(visiblePins(pins, false, (p) => p === 'Projekte'), ['keywords', 'folder:Projekte', 'attachments'])
})

test('addPin, removePin', () => {
  assert.deepEqual(addPin(['graph'], 'graph'), ['graph'])
  assert.deepEqual(addPin(['graph'], 'folder:Über'), ['graph', 'folder:Über'])
  assert.deepEqual(removePin(['graph', 'canvas'], 'graph'), ['canvas'])
})

test('movePin: verschiebt, außerhalb ändert nichts', () => {
  assert.deepEqual(movePin(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a'])
  assert.deepEqual(movePin(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b'])
  assert.deepEqual(movePin(['a', 'b'], 5, 0), ['a', 'b'])
  assert.deepEqual(movePin(['a', 'b'], 0, -1), ['a', 'b'])
})

test('renamePinFolder: Ordner und Unterordner, Nachbar bleibt', () => {
  assert.deepEqual(renamePinFolder(['folder:A', 'folder:A/B', 'folder:AB', 'graph'], 'A', 'C'), ['folder:C', 'folder:C/B', 'folder:AB', 'graph'])
})

test('folderPath: NFC-Pin findet NFD-Ordner auf der Platte', async () => {
  const { folderPath } = await import('../src/core/sidebar-pins.ts')
  const folders = ['Projekte', 'Übungen', 'A/B']
  assert.equal(folderPath('Übungen', folders), 'Übungen')
  assert.equal(folderPath('Projekte', folders), 'Projekte')
  assert.equal(folderPath('Fehlt', folders), null)
})

test('Bereiche Projekte und Aufgaben', () => {
  assert.equal(isPinId('projects'), true)
  assert.equal(isPinId('tasks'), true)
  assert.equal(pinLabel('tasks'), 'Aufgaben')
  assert.equal(pinLabel('projects'), 'Projekte')
  assert.equal(pinIcon('projects'), 'folder-kanban')
})

test('withInboxPin: Inbox vorne, nur einmal', () => {
  assert.deepEqual(withInboxPin(['literature']), ['inbox', 'literature'])
  assert.deepEqual(withInboxPin(['inbox', 'literature']), ['inbox', 'literature'])
  assert.equal(pinLabel('inbox'), 'Inbox')
  assert.equal(pinIcon('inbox'), 'inbox')
  assert.equal(isPinId('inbox'), true)
})

test('morePins und visiblePins: Inbox nur, wenn sie an ist', () => {
  assert.equal(morePins([], true).includes('inbox'), false)
  assert.equal(morePins([], true, true)[0], 'inbox')
  assert.deepEqual(visiblePins(['inbox', 'keywords'], true, () => true), ['keywords'])
  assert.deepEqual(visiblePins(['inbox', 'keywords'], true, () => true, true), ['inbox', 'keywords'])
})
