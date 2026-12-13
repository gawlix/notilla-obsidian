import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findDates, isoAdd } from '../src/core/tasks/dates.ts'

const D = '2026-12-09' // Mittwoch
const one = (s: string) => findDates(s, D).map((h) => [s.slice(h.from, h.to), h.iso, h.kind])

test('Grundwörter', () => {
  assert.deepEqual(one('Steuer abgeben heute'), [['heute', '2026-12-09', 'when']])
  assert.deepEqual(one('Morgen anrufen'), [['Morgen', '2026-12-10', 'when']])
  assert.deepEqual(one('übermorgen'), [['übermorgen', '2026-12-11', 'when']])
})

test('Wochentage, gleicher Tag = nächste Woche', () => {
  assert.equal(findDates('freitag', D)[0]?.iso, '2026-12-11')
  assert.equal(findDates('mittwoch', D)[0]?.iso, '2026-12-16')
  assert.equal(findDates('nächste woche', D)[0]?.iso, '2026-12-14')
})

test('in N Tagen/Wochen', () => {
  assert.equal(findDates('in 3 tagen', D)[0]?.iso, '2026-12-12')
  assert.equal(findDates('in 1 tag', D)[0]?.iso, '2026-12-10')
  assert.equal(findDates('in 2 wochen', D)[0]?.iso, '2026-12-23')
})

test('Daten mit und ohne Jahr, vergangene ins nächste Jahr', () => {
  assert.equal(findDates('15.12.', D)[0]?.iso, '2026-12-15')
  assert.equal(findDates('15.12.2027', D)[0]?.iso, '2027-12-15')
  assert.equal(findDates('3.1.', D)[0]?.iso, '2027-01-03')
  assert.equal(findDates('15. dezember', D)[0]?.iso, '2026-12-15')
  assert.equal(findDates('9.12.', D)[0]?.iso, '2026-12-09')
})

test('bis = Frist, nur ganze Wörter', () => {
  assert.deepEqual(one('fertig bis freitag'), [['bis freitag', '2026-12-11', 'due']])
  assert.deepEqual(one('Heute-Show anschauen'), [])
  assert.deepEqual(one('Morgenroutine'), [])
  assert.deepEqual(one('heute, dann'), [['heute', '2026-12-09', 'when']])
})

test('mehrere Treffer der Reihe nach', () => {
  assert.deepEqual(one('heute bis 15.12.').map((x) => x[2]), ['when', 'due'])
})

test('ungültiges Datum', () => { assert.deepEqual(one('31.2.'), []) })

test('isoAdd über Monats- und Jahreswechsel', () => {
  assert.equal(isoAdd('2026-12-31', 1), '2027-01-01')
  assert.equal(isoAdd('2026-03-28', 2), '2026-03-30')
})
