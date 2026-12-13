import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RenderGate } from '../src/core/render-gate.ts'

test('RenderGate: gleicher Inhalt wird nicht neu gezeichnet', () => {
  const g = new RenderGate()
  assert.equal(g.changed('a'), true)
  assert.equal(g.changed('a'), false)
  assert.equal(g.changed('b'), true)
  g.reset()
  assert.equal(g.changed('b'), true)
})

test('RenderGate: während die Maus gedrückt ist, wartet das Zeichnen bis zum Loslassen', () => {
  const g = new RenderGate()
  let runs = 0
  g.press()
  g.run(() => runs++)
  g.run(() => runs++)
  assert.equal(runs, 0)
  g.release()
  assert.equal(runs, 1, 'nur einmal nachholen')
  g.run(() => runs++)
  assert.equal(runs, 2)
  g.release()
  assert.equal(runs, 2, 'Loslassen ohne Wartendes tut nichts')
})
