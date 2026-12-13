import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultSelection, paletteSections, type PaletteSource } from '../src/core/search/palette.ts'

const DAY = 86_400_000
const now = new Date(2026, 11, 9, 15).getTime()
const src: PaletteSource = {
  now,
  recentSearches: ['früher'],
  notes: [
    { path: 'A/Schlag.md', title: 'Schlag', mtime: now - 1000 },
    { path: 'Schlagwort Ideen.md', title: 'Schlagwort Ideen', mtime: now - 3 * DAY },
    { path: 'Text.md', title: 'Text', mtime: now - 2 * DAY },
    { path: 'Mein Schlagwort.md', title: 'Mein Schlagwort', mtime: now - 4 * DAY },
  ],
  fullText: () => ['Text.md', 'Schlagwort Ideen.md'],
  textHits: () => ['Text.md'],
  keywords: [{ name: 'Schlagwort', count: 2 }, { name: 'Ablage', count: 1 }, { name: 'Schlag 2', count: 0 }, { name: 'Schlag 3', count: 0 }, { name: 'Schlag 4', count: 0 }],
  folders: ['A', 'Schlagwerk'],
  tasks: [{ path: 'Text.md', line: 3, text: 'Schlagwort prüfen', done: false }],
  attachments: ['Anhänge/schlag.pdf'],
}
const kinds = (s: ReturnType<typeof paletteSections>) => s.map((x) => x.title ?? '-')

test('leeres Feld: letzte Suchanfragen, Heute, Älter', () => {
  const s = paletteSections('', null, src)
  assert.deepEqual(kinds(s), ['Letzte Suchanfragen', 'Heute', 'Älter'])
  assert.deepEqual(s[1]!.rows, [{ kind: 'note', path: 'A/Schlag.md' }])
  assert.deepEqual(s[2]!.rows.map((r) => (r.kind === 'note' ? r.path : '')), ['Text.md', 'Schlagwort Ideen.md', 'Mein Schlagwort.md'])
  assert.equal(defaultSelection(s), 1)
})

test('mit Text: Schlagwörter und Ordner je höchstens 3, dann Notizen', () => {
  const s = paletteSections('schlag', null, src)
  assert.deepEqual(kinds(s), ['Stichworte', 'Ordner', 'Notizen'])
  assert.equal(s[0]!.rows.length, 3)
  assert.deepEqual(s[1]!.rows, [{ kind: 'folder', path: 'Schlagwerk' }])
  assert.deepEqual(s[2]!.rows.map((r) => ('path' in r ? `${r.kind}:${r.path}` : '')), [
    'note:A/Schlag.md', 'hit:Schlagwort Ideen.md', 'hit:Text.md', 'note:Mein Schlagwort.md',
  ])
  assert.equal(defaultSelection(s), 4)
})

test('Neue Notiz ganz unten, wenn es den Titel nicht gibt', () => {
  const s = paletteSections('Ganz neu', null, src)
  assert.deepEqual(s.at(-1), { rows: [{ kind: 'create', title: 'Ganz neu' }] })
})

test('Neue Notiz fehlt, wenn es den Titel schon gibt', () => {
  const s = paletteSections('SCHLAG', null, src)
  assert.equal(s.some((x) => x.rows.some((r) => r.kind === 'create')), false)
})

test('Bereich Im Text: Zahl der Treffer als Überschrift', () => {
  const s = paletteSections('notiz', 'text', src)
  assert.deepEqual(kinds(s), ['1 Treffer im Text'])
  assert.deepEqual(s[0]!.rows, [{ kind: 'hit', path: 'Text.md' }])
  assert.deepEqual(paletteSections('', 'text', src), [])
})

test('Bereiche Schlagwörter, Aufgaben und Anhänge', () => {
  assert.equal(paletteSections('', 'keywords', src)[0]!.rows.length, 5)
  assert.deepEqual(paletteSections('prüf', 'tasks', src)[0]!.rows, [{ kind: 'task', path: 'Text.md', line: 3, text: 'Schlagwort prüfen', done: false }])
  assert.deepEqual(paletteSections('schl', 'attachments', src)[0]!.rows, [{ kind: 'attachment', path: 'Anhänge/schlag.pdf' }])
})

test('Bereich Notizen ohne Schlagwörter und Ordner', () => {
  assert.deepEqual(kinds(paletteSections('schlag', 'notes', src)), ['Notizen'])
})

test('Satz ohne genaue Wortfolge: Neue Notiz zuerst und vorgewählt, darunter Ähnliche Notizen', () => {
  const s = paletteSections('das ist eine neue notiz', null, { ...src, fullText: () => ['Text.md'], phraseHits: () => [] }, true)
  assert.deepEqual(s[0], { rows: [{ kind: 'create', title: 'das ist eine neue notiz' }] })
  assert.equal(s[1]!.title, 'Ähnliche Notizen')
  assert.equal(defaultSelection(s), 0)
})

test('Satz mit genauer Wortfolge: diese Notizen zuerst, Neue Notiz unten', () => {
  const s = paletteSections('das ist eine neue notiz', null, { ...src, fullText: () => ['Text.md', 'Mein Schlagwort.md'], phraseHits: () => ['Mein Schlagwort.md'] }, true)
  assert.equal(s[0]!.title, 'Notizen')
  assert.deepEqual(s.at(-1), { rows: [{ kind: 'create', title: 'das ist eine neue notiz' }] })
})

test('Satz, bevor der Volltext da ist: wie bisher', () => {
  const s = paletteSections('das ist eine neue notiz', null, { ...src, phraseHits: () => [] }, false)
  assert.deepEqual(s.at(-1), { rows: [{ kind: 'create', title: 'das ist eine neue notiz' }] })
})

test('Satz mit genauer Wortfolge: nur diese Notizen, keine übrigen Treffer', () => {
  const s = paletteSections('das ist eine neue notiz', null, { ...src, fullText: () => ['Text.md', 'Mein Schlagwort.md'], phraseHits: () => ['Mein Schlagwort.md'] }, true)
  assert.deepEqual(s[0]!.rows, [{ kind: 'hit', path: 'Mein Schlagwort.md' }])
})

test('Satz ohne Wortfolge: höchstens 5 ähnliche Notizen', () => {
  const many = Array.from({ length: 9 }, (_, i) => `n${i}.md`)
  const s = paletteSections('das ist eine neue notiz', null, { ...src, fullText: () => many, phraseHits: () => [] }, true)
  assert.equal(s.find((x) => x.title === 'Ähnliche Notizen')!.rows.length, 5)
})

test('Satzsuche aus (sentenceWords 0): normale Liste, Neue Notiz unten', () => {
  const s = paletteSections('das ist eine neue notiz', null, { ...src, sentenceWords: 0, fullText: () => ['Text.md'], phraseHits: () => [] }, true)
  assert.equal(s[0]!.title, 'Notizen')
  assert.deepEqual(s.at(-1), { rows: [{ kind: 'create', title: 'das ist eine neue notiz' }] })
})
