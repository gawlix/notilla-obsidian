import { test } from 'node:test'
import assert from 'node:assert/strict'
import { duplicateOf, type OpenLeaf } from '../src/core/single-open.ts'

const L = (id: string, path: string | null, main = true, type = 'markdown'): OpenLeaf => ({ id, path, main, type })

test('duplicateOf: anderer Tab mit derselben Datei', () => {
  const leaves = [L('a', 'x.md'), L('b', 'y.md'), L('c', 'x.md')]
  assert.equal(duplicateOf('c', leaves), 'a')
  assert.equal(duplicateOf('b', leaves), null)
})

test('duplicateOf: Seitenleisten und leere Tabs zählen nicht', () => {
  assert.equal(duplicateOf('c', [L('a', 'x.md', false), L('c', 'x.md')]), null)
  assert.equal(duplicateOf('c', [L('a', null), L('c', null)]), null)
  assert.equal(duplicateOf('c', [L('a', 'x.md'), L('c', 'x.md', false)]), null)
})

test('duplicateOf: NFD und NFC sind dieselbe Datei', () => {
  assert.equal(duplicateOf('c', [L('a', 'Bär.md'.normalize('NFD')), L('c', 'Bär.md')]), 'a')
})

test('duplicateOf: andere Ansicht derselben Datei ist kein Doppel (Werkseite und Notiz)', () => {
  assert.equal(duplicateOf('c', [L('a', 'x.md', true, 'notilla-work'), L('c', 'x.md')]), null)
})
