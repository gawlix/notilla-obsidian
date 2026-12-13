import { test } from 'node:test'
import assert from 'node:assert/strict'
import { disabledByUser } from '../src/core/lifecycle.ts'

test('disabledByUser: nur wenn das Plugin nicht mehr unter den eingeschalteten steht', () => {
  assert.equal(disabledByUser(new Set(['andere']), 'notilla'), true)
  assert.equal(disabledByUser(new Set(['notilla']), 'notilla'), false) // Update oder Neuladen
  assert.equal(disabledByUser(undefined, 'notilla'), false) // unbekannt: lieber nichts tun
  assert.equal(disabledByUser(['notilla'], 'notilla'), false)
})

test('disabledByUser: läuft schon eine neue Instanz (Update), nichts zurückstellen', () => {
  assert.equal(disabledByUser(new Set(), 'notilla', { notilla: {} }), false)
  assert.equal(disabledByUser(new Set(), 'notilla', {}), true)
})
