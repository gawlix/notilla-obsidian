import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readWork, type Work } from '../src/core/literature/work.ts'
import {
  finishedText, kindLine, kindShelves, kindTabs, listGroups, matchesQuery, overviewLine, placeholderColor, progressFraction,
  progressLong, progressText, runsText, sortWorks, statusChips, tableColumns, filterWorks,
} from '../src/core/literature/page.ts'

const w = (title: string, fm: Record<string, unknown>, mtime = 0): Work => readWork(`Literatur/${title}.md`, fm, mtime, [])

const A = w('Atomic Habits', { art: 'buch', status: 'dabei', autor: 'James Clear', jahr: 2018, kapitel: '4/12', schlagwörter: ['Gewohnheit'] }, 30)
const B = w('Über Geld', { art: 'buch', status: 'vorgemerkt', autor: 'Morgan Housel', jahr: 2020 }, 10)
const S = w('Suits', { art: 'serie', status: 'fertig', staffel: '9/9', bewertung: 4, beendet: ['2026-10-14', '2025-01-01'], plattform: 'Netflix' }, 20)
const O = w('Ohne', { status: 'dabei' }, 5)
const ALL = [A, B, S, O]

test('kindTabs: Alle zuerst, dann jede Art mit Zahl (auch leere)', () => {
  const tabs = kindTabs(ALL, [])
  assert.deepEqual(tabs[0], { id: null, label: 'Alle', count: 4 })
  assert.deepEqual(tabs[1], { id: 'buch', label: 'Bücher', count: 2 })
  assert.ok(tabs.some((t) => t.id === 'film' && t.count === 0))
  assert.ok(!tabs.some((t) => t.id === 'gesetz'))
})

test('kindShelves: je Art in Reiter-Reihenfolge, Ohne Art zuletzt, leere weg', () => {
  const shelves = kindShelves(ALL, 'recent', [])
  assert.deepEqual(shelves.map((s) => s.label), ['Bücher', 'Serien', 'Ohne Art'])
  assert.deepEqual(shelves[0]!.works.map((x) => x.title), ['Atomic Habits', 'Über Geld'])
})

test('listGroups: bei Alle je Art, sonst eine Gruppe', () => {
  assert.deepEqual(listGroups(ALL, null, 'title', []).map((g) => g.title), ['Bücher', 'Serien', 'Ohne Art'])
  assert.deepEqual(listGroups(ALL, 'buch', 'title', []).map((g) => g.title), [null])
})

test('overviewLine', () => {
  assert.equal(overviewLine(ALL, 3), '4 Quellen · 2 gerade dabei · 3 Zettel daraus')
  assert.equal(overviewLine([A], 0), '1 Quelle · 1 gerade dabei · 0 Zettel daraus')
})

test('kindLine wie Notilla', () => {
  assert.equal(kindLine('buch', ALL, []), '2 Bücher · 1 auf der Leseliste · 1 am Lesen')
  assert.equal(kindLine('serie', ALL, []), '1 Serie · 1 gesehen')
})

test('statusChips: Alle und die Stufen der Art', () => {
  assert.deepEqual(statusChips('buch', ALL, null, []).map((c) => `${c.label} ${c.count}`), ['Alle 2', 'Leseliste 1', 'Am Lesen 1', 'Gelesen 0'])
  assert.deepEqual(statusChips('film', [], null, []).map((c) => c.label), ['Alle', 'Merkliste', 'Gesehen'])
})

test('matchesQuery: Titel, Autor, Jahr, Schlagwort, ohne Akzente', () => {
  assert.ok(matchesQuery(B, 'uber'))
  assert.ok(matchesQuery(A, 'clear'))
  assert.ok(matchesQuery(A, '2018'))
  assert.ok(matchesQuery(A, 'gewohn'))
  assert.ok(!matchesQuery(A, 'netflix'))
  assert.deepEqual(filterWorks(ALL, { kind: 'buch', status: 'dabei', query: '' }).map((x) => x.title), ['Atomic Habits'])
  assert.deepEqual(filterWorks(ALL, { query: '  ' }).length, 4)
})

test('sortWorks', () => {
  assert.deepEqual(sortWorks(ALL, 'recent').map((x) => x.title), ['Atomic Habits', 'Suits', 'Über Geld', 'Ohne'])
  assert.deepEqual(sortWorks(ALL, 'title').map((x) => x.title), ['Atomic Habits', 'Ohne', 'Suits', 'Über Geld'])
  assert.deepEqual(sortWorks(ALL, 'year').map((x) => x.title).slice(0, 2), ['Über Geld', 'Atomic Habits'])
  assert.deepEqual(sortWorks(ALL, 'creator').map((x) => x.title).slice(0, 2), ['Atomic Habits', 'Über Geld'])
  assert.equal(sortWorks(ALL, 'rating')[0]!.title, 'Suits')
  assert.equal(sortWorks(ALL, 'runs')[0]!.title, 'Suits')
  assert.deepEqual(sortWorks(ALL, 'title', { reverse: true }).map((x) => x.title)[0], 'Über Geld')
  assert.equal(sortWorks(ALL, 'zettel', { zettel: (x) => (x === B ? 5 : 0) })[0]!.title, 'Über Geld')
  assert.equal(sortWorks(ALL, 'status')[0]!.title, 'Über Geld')
})

test('Fortschritt kurz und lang', () => {
  assert.equal(progressText(A, []), 'Kap. 4/12')
  assert.equal(progressText(S, []), 'fertig')
  assert.equal(progressText(B, []), '–')
  assert.equal(progressText(w('F', { art: 'film', status: 'dabei' }), []), '')
  assert.equal(progressLong(A, []), 'Kapitel 4 von 12')
  assert.equal(progressLong(B, []), 'Kapitel eintragen')
  assert.equal(progressLong(O, []), 'Fortschritt eintragen')
  assert.equal(progressFraction(A, []), 4 / 12)
  assert.equal(progressFraction(S, []), 1)
})

test('Durchgänge und Enddatum', () => {
  assert.equal(runsText(S), '2×')
  assert.equal(runsText(A), '–')
  assert.equal(finishedText(S), '14. Okt. 2026')
  assert.equal(finishedText(A), null)
})

test('placeholderColor: fest je Titel, aus der Palette', () => {
  const c = placeholderColor('Breaking Bad')
  assert.equal(c, placeholderColor('breaking bad'))
  assert.match(c, /^#[0-9a-f]{6}$/)
})

test('tableColumns: alles bei breitem Fenster, schmal fallen Spalten weg', () => {
  const wide = tableColumns('serie', 2000, [])
  assert.ok(wide.has('keywords') && wide.has('platform') && wide.has('progress'))
  assert.ok(!tableColumns('buch', 2000, []).has('platform'))
  assert.ok(!tableColumns('film', 2000, []).has('progress'))
  const narrow = tableColumns('serie', 700, [])
  assert.ok(!narrow.has('keywords'))
  assert.ok(narrow.has('rating'))
})
