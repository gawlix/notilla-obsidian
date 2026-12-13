import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planAttach, planRestore } from '../src/core/attachment-folder.ts'

test('planAttach: erster Lauf merkt den alten Wert', () => {
  assert.deepEqual(planAttach('./', null, 'Anhänge'), { set: 'Anhänge', prev: './' })
  assert.deepEqual(planAttach(undefined, null, 'Anhänge'), { set: 'Anhänge', prev: '' })
})

test('planAttach: schon gesetzt → nichts tun, alter Wert bleibt', () => {
  assert.deepEqual(planAttach('Anhänge', './', 'Anhänge'), { set: null, prev: './' })
})

test('planAttach: von Hand geändert → Plugin gewinnt, erster alter Wert bleibt', () => {
  assert.deepEqual(planAttach('Bilder', './', 'Anhänge'), { set: 'Anhänge', prev: './' })
})

test('planRestore: stellt genau den alten Wert her', () => {
  assert.deepEqual(planRestore('Anhänge', './', 'Anhänge'), { set: './', prev: null })
  assert.deepEqual(planRestore('Anhänge', '', 'Anhänge'), { set: '', prev: null })
  assert.deepEqual(planRestore('Bilder', './', 'Anhänge'), { set: null, prev: null })
  assert.deepEqual(planRestore('Anhänge', null, 'Anhänge'), { set: null, prev: null })
})
