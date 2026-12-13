import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countLine, filterNotes, narrowChips, previewText, sortNotes } from '../src/core/keyword-page.ts'

const notes = [
  { path: 'a.md', title: 'Alpha', mtime: 30, preview: 'über Mut', keywords: ['Angst', 'Mut', 'Psyche'] },
  { path: 'b.md', title: 'beta', mtime: 10, preview: '', keywords: ['angst', 'Psyche'] },
  { path: 'c.md', title: 'Gamma', mtime: 20, preview: 'Café', keywords: ['Angst', 'Mut', 'Psyche', 'Zorn'] },
]

test('narrowChips: andere Schlagwörter, viele zuerst, dann A–Z, ohne das eigene', () => {
  assert.deepEqual(narrowChips('ANGST', notes), [
    { id: 'psyche', name: 'Psyche', count: 3 },
    { id: 'mut', name: 'Mut', count: 2 },
    { id: 'zorn', name: 'Zorn', count: 1 },
  ])
})

test('filterNotes: Chips UND-verknüpft, Suche ohne Groß/klein und Akzente', () => {
  assert.deepEqual(filterNotes(notes, ['mut', 'zorn'], '').map((n) => n.path), ['c.md'])
  assert.deepEqual(filterNotes(notes, [], 'cafe').map((n) => n.path), ['c.md'])
  assert.deepEqual(filterNotes(notes, [], 'UBER').map((n) => n.path), ['a.md'])
  assert.deepEqual(filterNotes(notes, [], 'zorn').map((n) => n.path), ['c.md'])
  assert.deepEqual(filterNotes(notes, ['mut'], 'gam').map((n) => n.path), ['c.md'])
})

test('sortNotes: zuletzt bearbeitet, Titel, älteste', () => {
  assert.deepEqual(sortNotes(notes, 'recent').map((n) => n.path), ['a.md', 'c.md', 'b.md'])
  assert.deepEqual(sortNotes(notes, 'title').map((n) => n.path), ['a.md', 'b.md', 'c.md'])
  assert.deepEqual(sortNotes(notes, 'oldest').map((n) => n.path), ['b.md', 'c.md', 'a.md'])
})

test('countLine', () => {
  assert.equal(countLine(24, 24, [], 'X'), '24 von 24 Notizen')
  assert.equal(countLine(9, 24, ['A', 'B'], 'Name'), '9 von 24 Notizen · Name, A und B')
  assert.equal(countLine(1, 3, ['A'], 'Name'), '1 von 3 Notizen · Name und A')
})

test('previewText: ohne Frontmatter und Markdown-Zeichen, eine Zeile, gekürzt', () => {
  const doc = '---\nschlagwörter:\n  - X\n---\n# Titel\n\nDas ist **fett** und [[Ziel|Text]] und [[Nur]].\n- Punkt *eins*\n'
  assert.equal(previewText(doc, 'Titel'), 'Das ist fett und Text und Nur. Punkt eins')
  const long = 'wort '.repeat(60)
  const p = previewText(long, '')
  assert.ok(p.length <= 146 && p.length > 140)
  assert.ok(p.endsWith('…'))
  assert.equal(previewText('```js\ncode\n```\n> Zitat [Link](http://x)', ''), 'Zitat Link')
})
