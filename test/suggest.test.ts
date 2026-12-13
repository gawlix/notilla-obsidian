import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildEntries, type NoteMeta } from '../src/core/keywords.ts'
import { resolveTyped, suggest } from '../src/core/suggest.ts'

const notes: NoteMeta[] = [
  { path: '1.md', frontmatter: { schlagwörter: ['Analyse', 'Anpassung', 'Psychoanalyse'] }, mtime: 0 },
  { path: '2.md', frontmatter: { schlagwörter: ['Analyse', 'Anpassung'] }, mtime: 0 },
  { path: '3.md', frontmatter: { schlagwörter: ['Analyse', 'Achtsamkeit'] }, mtime: 0 },
]
const all = buildEntries(notes, [])

test('suggest: erst ab 3 Zeichen ohne # und Leerraum', () => {
  assert.deepEqual(suggest('an', all, []), [])
  assert.deepEqual(suggest('#an ', all, []), [])
  assert.ok(suggest('#ana', all, []).length > 0)
})

test('suggest: Anfang vor Mitte, eigene fehlen, neu anlegen am Ende', () => {
  const list = suggest('anal', all, [])
  assert.deepEqual(list, [
    { name: 'Analyse', count: 3, isNew: false },
    { name: 'Psychoanalyse', count: 1, isNew: false },
    { name: 'anal', count: 0, isNew: true },
  ])
  assert.deepEqual(suggest('anal', all, ['Analyse']).map((s) => s.name), ['Psychoanalyse', 'anal'])
})

test('suggest: exakter Treffer oben, dann kein neu anlegen', () => {
  const list = suggest('anpassung', all, [])
  assert.deepEqual(list.map((s) => s.name), ['Anpassung'])
})

test('suggest: höchstens 8 Vorschläge plus neu anlegen', () => {
  const many = buildEntries(Array.from({ length: 12 }, (_, i) => ({ path: `${i}.md`, frontmatter: { schlagwörter: [`Wort${i}`] }, mtime: 0 })), [])
  const list = suggest('wort', many, [])
  assert.equal(list.length, 9)
  assert.equal(list[8]!.isNew, true)
})

test('suggest: kein neu anlegen, wenn die Notiz es schon hat', () => {
  assert.deepEqual(suggest('Psychoanalyse', all, ['psychoanalyse']), [])
})

test('resolveTyped: # weg, Schreibweise des Vaults, bei # großer Anfang', () => {
  assert.equal(resolveTyped('#achtsamkeit', all), 'Achtsamkeit')
  assert.equal(resolveTyped('achtsamkeit', all), 'Achtsamkeit')
  assert.equal(resolveTyped('#neues wort', all), 'Neues wort')
  assert.equal(resolveTyped('neues wort', all), 'neues wort')
  assert.equal(resolveTyped('  # ', all), null)
})

test('suggest bietet auch selbst angelegte Schlagwörter ohne Notiz an', () => {
  const all = [{ id: 'achtsamkeit', name: 'Achtsamkeit', paths: [] }, { id: 'acht', name: 'Achtung', paths: ['a.md'] }]
  assert.deepEqual(suggest('Acht', all, []).map((s) => [s.name, s.count]), [['Achtung', 1], ['Achtsamkeit', 0], ['Acht', 0]])
})
