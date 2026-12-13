import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildEntries, fold, groupEntries, isWork, keywordName, keywordsOf, letterOf, normalizeKey, rail, type NoteMeta,
} from '../src/core/keywords.ts'

const note = (path: string, fm: Record<string, unknown> | undefined, mtime = 0): NoteMeta => ({ path, frontmatter: fm, mtime })

test('normalizeKey: NFC, klein, getrimmt; Akzente unterscheiden', () => {
  assert.equal(normalizeKey(' Ärger'), 'ärger')
  assert.equal(normalizeKey('Ärger'), 'ärger')
  assert.notEqual(normalizeKey('Achtsamkeit'), normalizeKey('Ächtsamkeit'))
})

test('fold: ohne Groß/klein und Akzente', () => {
  assert.equal(fold('Ängste'), 'angste')
  assert.equal(fold('Ängste'), 'angste')
})

test('keywordName: Text, alte Links, Müll', () => {
  assert.equal(keywordName('  Denken '), 'Denken')
  assert.equal(keywordName('[[Ordner/Name#Abs]]'), 'Name')
  assert.equal(keywordName('[[Ziel|Alias]]'), 'Alias')
  assert.equal(keywordName(2024), '2024')
  for (const bad of ['  ', null, undefined, { a: 1 }, ['x'], true]) assert.equal(keywordName(bad), null)
})

test('keywordsOf: maps zählt nicht, ohne Doppel, NFD-Schlüssel, Einzelwert', () => {
  assert.deepEqual(keywordsOf({ maps: ['B', 'a'], 'Schlagwörter': ['A'] }), ['A'])
  assert.deepEqual(keywordsOf({ 'Schlagwörter': ['X'] }), ['X'])
  assert.deepEqual(keywordsOf({ schlagwörter: 'Einzel' }), ['Einzel'])
  assert.deepEqual(keywordsOf({ schlagwörter: ['B'], Stichworte: ['A', 'b'] }), ['A', 'b'])
  assert.deepEqual(keywordsOf({ schlagwörter: [['tief'], null, 7] }), ['7'])
  assert.deepEqual(keywordsOf(undefined), [])
})

test('buildEntries: häufigste Schreibweise, NFD gleich NFC, Namen ohne Notiz, Sortierung', () => {
  const entries = buildEntries([
    note('a.md', { schlagwörter: ['denken', 'Ängste'] }),
    note('b.md', { schlagwörter: ['Denken', 'Ängste'] }),
    note('c.md', { schlagwörter: ['Denken', 'Analyse', 'Anpassung'] }),
  ], ['Leer'])
  assert.deepEqual(entries.map((e) => e.name), ['Analyse', 'Ängste', 'Anpassung', 'Denken', 'Leer'])
  const denken = entries.find((e) => e.name === 'Denken')!
  assert.deepEqual(denken.paths, ['a.md', 'b.md', 'c.md'])
  assert.equal(entries.find((e) => e.id === 'ängste')!.paths.length, 2)
  assert.deepEqual(entries.find((e) => e.name === 'Leer')!.paths, [])
})

test('buildEntries: Gleichstand nimmt die alphabetisch kleinere Schreibweise', () => {
  const [e] = buildEntries([note('a.md', { schlagwörter: ['denken'] }), note('b.md', { schlagwörter: ['Denken'] })], [])
  assert.equal(e!.name, 'Denken')
})

test('letterOf und groupEntries: Akzent weg, Ziffern unter # am Ende, Suche ohne Akzente', () => {
  assert.equal(letterOf('Ärger'), 'A')
  assert.equal(letterOf('3D'), '#')
  const entries = buildEntries([note('a.md', { schlagwörter: ['3D', 'Ängste', 'Bau'] })], [])
  assert.deepEqual(groupEntries(entries, '').map((g) => g.letter), ['A', 'B', '#'])
  const hit = groupEntries(entries, 'angs')
  assert.deepEqual(hit.map((g) => g.entries.map((e) => e.name)), [['Ängste']])
})

test('rail: A–Z immer, Sonderbuchstaben und # nur wenn vorhanden, aktiv nur gezeigte', () => {
  const entries = buildEntries([note('a.md', { schlagwörter: ['Øl', '1x', 'Bau'] })], [])
  const all = groupEntries(entries, '')
  const r = rail(all, groupEntries(entries, 'bau'))
  assert.equal(r.length, 28)
  assert.deepEqual(r.slice(-2).map((l) => l.letter), ['Ø', '#'])
  assert.equal(r.find((l) => l.letter === 'B')!.enabled, true)
  assert.equal(r.find((l) => l.letter === 'A')!.enabled, false)
  assert.equal(rail(groupEntries([], ''), []).length, 26)
})

test('isWork: .md unter Literatur/', () => {
  assert.equal(isWork('Literatur/Buch.md'), true)
  assert.equal(isWork('Literatur/Sub/Buch.md'), true)
  assert.equal(isWork('Zettelkasten/x.md'), false)
  assert.equal(isWork('Literatur/cover.png'), false)
})

test('isWork folgt dem eingestellten Literatur-Ordner', async () => {
  const { isWork, setLiteratureFolder } = await import('../src/core/keywords.ts')
  setLiteratureFolder('Bücher')
  assert.equal(isWork('Bücher/x.md'), true)
  assert.equal(isWork('Literatur/x.md'), false)
  setLiteratureFolder('Literatur')
  assert.equal(isWork('Literatur/x.md'), true)
})
