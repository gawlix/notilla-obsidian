import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pillKey } from '../src/core/bar-keys.ts'

test('Rücktaste im leeren Feld: erst markieren, dann entfernen', () => {
  const a = pillKey({ selected: null }, 'Backspace', true, 3)
  assert.deepEqual(a, { selected: 2, action: 'none', handled: true })
  const b = pillKey(a, 'Backspace', true, 3)
  assert.deepEqual(b, { selected: null, action: 'remove', index: 2, handled: true })
})

test('Rücktaste mit Text im Feld tut nichts Besonderes', () => {
  assert.deepEqual(pillKey({ selected: null }, 'Backspace', false, 3), { selected: null, action: 'none', handled: false })
})

test('Pfeile wandern über die Pillen', () => {
  let s = pillKey({ selected: null }, 'ArrowLeft', true, 3)
  assert.equal(s.selected, 2)
  s = pillKey(s, 'ArrowLeft', true, 3)
  assert.equal(s.selected, 1)
  s = pillKey({ selected: 0 }, 'ArrowLeft', true, 3)
  assert.equal(s.selected, 0)
  s = pillKey({ selected: 1 }, 'ArrowRight', true, 3)
  assert.equal(s.selected, 2)
  s = pillKey({ selected: 2 }, 'ArrowRight', true, 3)
  assert.deepEqual(s, { selected: null, action: 'none', handled: true })
})

test('Esc: erst Markierung weg, dann Feld verlassen', () => {
  assert.deepEqual(pillKey({ selected: 1 }, 'Escape', true, 3), { selected: null, action: 'none', handled: true })
  assert.deepEqual(pillKey({ selected: null }, 'Escape', true, 3), { selected: null, action: 'blur', handled: true })
})

test('ohne Pillen und bei anderen Tasten keine Markierung', () => {
  assert.deepEqual(pillKey({ selected: null }, 'Backspace', true, 0), { selected: null, action: 'none', handled: false })
  assert.deepEqual(pillKey({ selected: 1 }, 'a', true, 3), { selected: null, action: 'none', handled: false })
})
