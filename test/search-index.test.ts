import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SearchIndex } from '../src/core/search/search-index.ts'

function make(): SearchIndex {
  const ix = new SearchIndex()
  ix.add('Text.md', 'Allerlei', 'Hier steht etwas über Schlagwort und Ordner.')
  ix.add('Schlagwort.md', 'Schlagwort', 'Kurz.')
  ix.add('Paragraf.md', 'Paragraf', '§ 150 EStG und mehr')
  ix.add('Fünfzehn.md', 'Fünfzehn', '§ 15 EStG')
  return ix
}
const paths = (ix: SearchIndex, q: string) => ix.search(q).map((h) => h.path)

test('Titel-Treffer steht vor Text-Treffer', () => {
  assert.deepEqual(paths(make(), 'schlagwort'), ['Schlagwort.md', 'Text.md'])
})

test('Präfix trifft den Wortanfang', () => {
  assert.deepEqual(paths(make(), 'schlag').sort(), ['Schlagwort.md', 'Text.md'])
})

test('alle Wörter müssen vorkommen', () => {
  assert.deepEqual(paths(make(), 'schlagwort ordner'), ['Text.md'])
})

test('Zahlen nur als ganze Zahl', () => {
  assert.deepEqual(paths(make(), '15 estg'), ['Fünfzehn.md'])
})

test('Akzente egal, NFD in der Datei', () => {
  const ix = new SearchIndex()
  ix.add('b.md', 'B', 'Bücher lesen')
  assert.deepEqual(paths(ix, 'Bücher'), ['b.md'])
})

test('Tippfehler trifft, wenn kein Wort mit dem Begriff anfängt', () => {
  assert.deepEqual(paths(make(), 'schlagwrot'), ['Schlagwort.md', 'Text.md'])
})

test('kein Tippfehler-Ersatz, wenn ein Wort mit dem Begriff anfängt', () => {
  const ix = new SearchIndex()
  ix.add('a.md', 'A', 'estg')
  ix.add('b.md', 'B', 'ustg')
  assert.deepEqual(paths(ix, 'estg'), ['a.md'])
})

test('add ersetzt dieselbe Datei, remove entfernt sie', () => {
  const ix = make()
  ix.add('Text.md', 'Allerlei', 'Nichts mehr davon.')
  assert.deepEqual(paths(ix, 'ordner'), [])
  ix.remove('Schlagwort.md')
  assert.deepEqual(paths(ix, 'schlagwort'), [])
  assert.equal(ix.has('Schlagwort.md'), false)
  assert.equal(ix.size, 3)
})

test('Eingabe nur aus Sonderzeichen gibt nichts', () => {
  assert.deepEqual(make().search('§§ --'), [])
})

test('limit begrenzt die Treffer', () => {
  const ix = new SearchIndex()
  for (let i = 0; i < 10; i++) ix.add(`n${i}.md`, `N${i}`, 'gleich')
  assert.equal(ix.search('gleich', 4).length, 4)
})

test('matchedWords liefert die Wörter, die für die Suche zählen', () => {
  const ix = make()
  assert.deepEqual([...ix.matchedWords('schlagwrot')].sort(), ['schlagwort'])
  assert.deepEqual([...ix.matchedWords('ord 15')].sort(), ['15', 'ordner'])
})

test('Füllwörter zählen nicht, solange es andere Wörter gibt', () => {
  const ix = new SearchIndex()
  ix.add('a.md', 'A', 'eine neue Notiz')
  ix.add('b.md', 'B', 'das ist eine Sache und das ist es')
  assert.deepEqual(paths(ix, 'das ist eine neue Notiz'), ['a.md'])
  assert.deepEqual(paths(ix, 'das ist').sort(), ['b.md'])
  assert.deepEqual([...ix.matchedWords('das neue')], ['neue'])
})

test('Optionen: ohne Tippfehler und ohne Füllwort-Regel', () => {
  const ix = make()
  ix.options = { fuzzy: false, stopwords: true }
  assert.deepEqual(paths(ix, 'schlagwrot'), [])
  ix.options = { fuzzy: true, stopwords: false }
  const b = new SearchIndex()
  b.options = { fuzzy: true, stopwords: false }
  b.add('a.md', 'A', 'eine neue Notiz')
  assert.deepEqual(paths(b, 'das neue'), [])
})

test('neue Wörter sind nach add sofort per Präfix findbar, entfernte verschwinden', () => {
  const ix = make()
  assert.deepEqual(paths(ix, 'schlag').length, 2)
  ix.add('neu.md', 'Neu', 'Zauberwürfel')
  assert.deepEqual(paths(ix, 'zauber'), ['neu.md'])
  ix.remove('neu.md')
  assert.deepEqual(paths(ix, 'zauber'), [])
  assert.deepEqual(paths(ix, 'zauberwurfle'), [])
})

test('vocabRebuilds: Hinzufügen einzelner Wörter baut das Vokabular nicht jedes Mal neu', () => {
  const ix = make()
  ix.search('schlag')
  const before = ix.vocabRebuilds
  assert.equal(typeof before, 'number')
  for (let i = 0; i < 20; i++) { ix.add(`x${i}.md`, 'X', `wort${i}neu`); ix.search('wort') }
  assert.equal(ix.vocabRebuilds, before)
})
