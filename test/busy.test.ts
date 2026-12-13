import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BusySet } from '../src/core/busy.ts'

test('BusySet: Kennung bleibt belegt, bis die Arbeit fertig ist', async () => {
  const busy = new BusySet()
  let release!: () => void
  const gate = new Promise<void>((res) => { release = res })
  let runs = 0
  const first = busy.run('a', async () => { runs++; await gate })
  assert.equal(busy.has('a'), true)
  const second = await busy.run('a', async () => { runs++ })
  assert.equal(second, false)
  release()
  assert.equal(await first, true)
  assert.equal(busy.has('a'), false)
  assert.equal(runs, 1)
})

test('BusySet: nach einem Fehler wieder frei', async () => {
  const busy = new BusySet()
  await assert.rejects(busy.run('a', async () => { throw new Error('x') }))
  assert.equal(busy.has('a'), false)
})
