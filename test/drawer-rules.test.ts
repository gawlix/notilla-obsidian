import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawerHeight, hiddenTools, moveTool, ratioFor, rowMode } from '../src/core/drawer-rules.ts'

test('drawerHeight', () => {
  assert.equal(drawerHeight(0.4, 1000), 400)
  assert.equal(drawerHeight(0.9, 1000), 800)
  assert.equal(drawerHeight(0.1, 1000), 200)
  assert.equal(drawerHeight(0.4, 200), 140)
  assert.equal(drawerHeight(0.4, 150), 126)
  assert.equal(drawerHeight(0.4, 10), 0)
})

test('ratioFor: gezogene Höhe → Anteil 0,2–0,8', () => {
  assert.equal(ratioFor(500, 1000), 0.5)
  assert.equal(ratioFor(950, 1000), 0.8)
  assert.equal(ratioFor(50, 1000), 0.2)
  assert.equal(ratioFor(100, 0), 0.4)
})

test('moveTool in alle vier Richtungen', () => {
  const t = ['a', 'b', 'c']
  assert.deepEqual(moveTool(t, 'b', 'left'), ['b', 'a', 'c'])
  assert.deepEqual(moveTool(t, 'b', 'right'), ['a', 'c', 'b'])
  assert.deepEqual(moveTool(t, 'c', 'first'), ['c', 'a', 'b'])
  assert.deepEqual(moveTool(t, 'a', 'last'), ['b', 'c', 'a'])
  assert.deepEqual(moveTool(t, 'a', 'left'), ['a', 'b', 'c'])
  assert.deepEqual(moveTool(t, 'x', 'left'), ['a', 'b', 'c'])
})

test('hiddenTools in der Reihenfolge der Spec', () => {
  assert.deepEqual(hiddenTools(['connections', 'toc', 'randnotiz']), ['outlinks', 'unlinked', 'backlinks', 'localGraph', 'noteTasks', 'noteInfo'])
})

test('rowMode: erst alles, dann nur der offene Reiter mit Namen, dann Icons, dann scrollen', () => {
  const need = { full: 500, activeOnly: 300, icons: 200 }
  assert.equal(rowMode(600, need), 'full')
  assert.equal(rowMode(400, need), 'activeOnly')
  assert.equal(rowMode(250, need), 'icons')
  assert.equal(rowMode(100, need), 'scroll')
})
