import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readWork, type Work } from '../src/core/literature/work.ts'
import { dayLabel } from '../src/core/literature/page.ts'
import { heroCoverWidth, runsLabel, sortZettel, zettelName } from '../src/core/literature/work-page.ts'

const w = (title: string, fm: Record<string, unknown>): Work => readWork(`Literatur/${title}.md`, fm, 0, [])

test('runsLabel: ohne Durchgang null, einer mit Datum, mehrere mit Zahl und Verb der Art', () => {
  assert.equal(runsLabel(w('A', { art: 'buch' }), []), null)
  assert.equal(runsLabel(w('A', { art: 'buch', beendet: ['2026-10-14'] }), []), `Gelesen am ${dayLabel('2026-10-14')}`)
  assert.equal(runsLabel(w('F', { art: 'film', beendet: ['2026-01-02', '2026-03-04'] }), []), '2× gesehen')
  assert.equal(runsLabel(w('H', { art: 'hörbuch', beendet: ['2026-01-02', '2026-03-04', '2026-05-06'] }), []), '3× gehört')
})

test('heroCoverWidth: Buch 132, quadratisch 170, Video 260', () => {
  assert.equal(heroCoverWidth(w('A', { art: 'buch' }), []), 132)
  assert.equal(heroCoverWidth(w('P', { art: 'podcast' }), []), 170)
  assert.equal(heroCoverWidth(w('V', { art: 'video' }), []), 260)
  assert.equal(heroCoverWidth(w('O', {}), []), 132)
})

test('zettelName: Titel bereinigt, leer „Zettel aus …“, belegte Namen bekommen eine Zahl', () => {
  assert.equal(zettelName('Gewohnheit: Identität', 'Atomic Habits', new Set()), 'Gewohnheit Identität')
  assert.equal(zettelName('  ', 'Atomic Habits', new Set()), 'Zettel aus Atomic Habits')
  assert.equal(zettelName('Idee', 'X', new Set(['idee'])), 'Idee 2')
  assert.equal(zettelName('Idee', 'X', new Set(['idee', 'idee 2'])), 'Idee 3')
})

test('sortZettel: nach Fundstelle (Zahl aufsteigend), Rest neueste zuerst; nach Datum alle neueste zuerst', () => {
  const items = [
    { path: 'a', place: 'S. 40', mtime: 1 },
    { path: 'b', place: '', mtime: 5 },
    { path: 'c', place: 'S. 9', mtime: 2 },
    { path: 'd', place: '', mtime: 9 },
  ]
  const byPlace = sortZettel(items, 'place')
  assert.deepEqual(byPlace.placed.map((x) => x.path), ['c', 'a'])
  assert.deepEqual(byPlace.rest.map((x) => x.path), ['d', 'b'])
  const byDate = sortZettel(items, 'date')
  assert.deepEqual(byDate.placed.map((x) => x.path), ['d', 'b', 'c', 'a'])
  assert.deepEqual(byDate.rest, [])
})

test('zettelName: belegte Namen in anderer Unicode-Form (iCloud, NFD) zählen als belegt', () => {
  assert.equal(zettelName('Über', 'X', new Set(['über'.normalize('NFD')])), 'Über 2')
})
