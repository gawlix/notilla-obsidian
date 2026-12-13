import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planLocation, planLocationRestore, wantFor } from '../src/core/new-file-location.ts'

const INBOX = { location: 'folder' as const, folder: 'Inbox' }

test('wantFor: Inbox, Wurzel, anderer Ordner', () => {
  assert.deepEqual(wantFor({ inboxFolder: 'Inbox', newNotesIn: 'inbox', newNotesFolder: '' }), INBOX)
  assert.deepEqual(wantFor({ inboxFolder: 'Inbox', newNotesIn: 'root', newNotesFolder: 'X' }), { location: 'root', folder: '' })
  assert.deepEqual(wantFor({ inboxFolder: 'Inbox', newNotesIn: 'folder', newNotesFolder: 'X' }), { location: 'folder', folder: 'X' })
  assert.deepEqual(wantFor({ inboxFolder: 'Inbox', newNotesIn: 'folder', newNotesFolder: '' }), { location: 'root', folder: '' })
})

test('planLocation: setzt und merkt den alten Wert einmal', () => {
  assert.deepEqual(planLocation({ location: 'current', folder: '' }, null, INBOX), { set: INBOX, prev: { location: 'current', folder: '' } })
  assert.deepEqual(planLocation({ location: 'folder', folder: 'Inbox' }, null, INBOX), { set: null, prev: null })
  const prev = { location: 'current', folder: '' }
  assert.deepEqual(planLocation({ location: 'root', folder: '' }, prev, INBOX), { set: INBOX, prev })
  assert.deepEqual(planLocation({ location: undefined, folder: undefined }, null, INBOX), { set: INBOX, prev: { location: 'current', folder: '' } })
})

test('planLocationRestore: nur zurück, wenn noch unser Wert steht', () => {
  const prev = { location: 'current', folder: '' }
  assert.deepEqual(planLocationRestore({ location: 'folder', folder: 'Inbox' }, prev, INBOX), { set: prev })
  assert.deepEqual(planLocationRestore({ location: 'folder', folder: 'Anderes' }, prev, INBOX), { set: null })
  assert.deepEqual(planLocationRestore({ location: 'folder', folder: 'Inbox' }, null, INBOX), { set: null })
})
