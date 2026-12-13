import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  fundstelleOrder, newZettelDoc, placeStored, quelleTargets, quickZettel, quotesOf, refersTo, removeQuelleDoc,
  setFundstelleDoc, splitBody, wayOf, wayVerb, zettelFolder,
} from '../src/core/literature/zettel.ts'

test('quelleTargets: Text oder Liste, Links und Namen', () => {
  assert.deepEqual(quelleTargets({ quelle: '[[Suits]]' }), ['Suits'])
  assert.deepEqual(quelleTargets({ Quelle: ['[[A|x]]', 'B', ''] }), ['A', 'B'])
  assert.deepEqual(quelleTargets({}), [])
  assert.deepEqual(quelleTargets(undefined), [])
})

test('refersTo: Titel oder Pfad, Groß/klein und NFD egal', () => {
  assert.ok(refersTo('[[über geld]]', 'Literatur/Über Geld.md'))
  assert.ok(refersTo('Literatur/Über Geld'.normalize('NFD'), 'Literatur/Über Geld.md'))
  assert.ok(!refersTo('[[Geld]]', 'Literatur/Über Geld.md'))
})

test('placeStored: Präfix davor, nicht doppelt, leer heißt keine', () => {
  assert.equal(placeStored('42', 'S.'), 'S. 42')
  assert.equal(placeStored('S. 42', 'S.'), 'S. 42')
  assert.equal(placeStored('s.42', 'S.'), 'S. 42')
  assert.equal(placeStored('S.', 'S.'), '')
  assert.equal(placeStored('  ', 'S.'), '')
  assert.equal(placeStored('Folge 3', ''), 'Folge 3')
})

test('quickZettel: Fundstelle vorn, Rest Titel', () => {
  assert.deepEqual(quickZettel('S. 42 Kernidee', 'S.'), { place: 'S. 42', title: 'Kernidee' })
  assert.deepEqual(quickZettel('42 Kernidee', 'S.'), { place: 'S. 42', title: 'Kernidee' })
  assert.deepEqual(quickZettel('42', 'S.'), { place: 'S. 42', title: '' })
  assert.deepEqual(quickZettel('Min. 12:30 Gedanke', 'Min.'), { place: 'Min. 12:30', title: 'Gedanke' })
  assert.deepEqual(quickZettel('Kernidee ohne Seite', 'S.'), { place: '', title: 'Kernidee ohne Seite' })
  assert.deepEqual(quickZettel('3 Dinge', ''), { place: '', title: '3 Dinge' })
})

test('newZettelDoc: quelle als Link, Fundstelle falls da, Text', () => {
  assert.equal(newZettelDoc('Suits', '', '', '2026-12-09'), '---\ndatum: 2026-12-09\nquelle: "[[Suits]]"\n---\n')
  assert.equal(newZettelDoc('Atomic Habits', 'S. 42', 'Gedanke', '2026-12-09'),
    '---\ndatum: 2026-12-09\nquelle: "[[Atomic Habits]]"\nfundstelle: S. 42\n---\nGedanke\n')
})

test('removeQuelleDoc: nur das eine Werk', () => {
  const two = '---\nquelle:\n  - "[[A]]"\n  - "[[B]]"\n---\nx'
  assert.equal(removeQuelleDoc(two, 'Literatur/A.md'), '---\nquelle: "[[B]]"\n---\nx')
  const one = '---\ndatum: 1\nquelle: "[[A]]"\n---\nx'
  assert.equal(removeQuelleDoc(one, 'Literatur/A.md'), '---\ndatum: 1\n---\nx')
  assert.equal(removeQuelleDoc(one, 'Literatur/C.md'), one)
  assert.ok(setFundstelleDoc(one, 'S. 9').includes('fundstelle: S. 9\n'))
  assert.ok(!setFundstelleDoc(setFundstelleDoc(one, 'S. 9'), '').includes('fundstelle'))
})

test('fundstelleOrder: Zahlen numerisch, ohne Zahl danach', () => {
  assert.ok(fundstelleOrder('S. 9', 'S. 10') < 0)
  assert.ok(fundstelleOrder('Min. 1:05', 'Min. 50') > 0)
  assert.ok(fundstelleOrder('S. 3', 'Vorwort') < 0)
})

test('quotesOf: Zitat-Blöcke mit Seitenangabe, keine Callouts', () => {
  assert.deepEqual(quotesOf('> Satz eins (S. 12)\n\nText'), [{ text: 'Satz eins', page: 'S. 12' }])
  assert.deepEqual(quotesOf('> Ohne Seite'), [{ text: 'Ohne Seite', page: null }])
  assert.deepEqual(quotesOf('> [!note] Hinweis\n> mehr'), [])
  assert.deepEqual(quotesOf('> Zeile eins\n> Zeile zwei — Seite 7'), [{ text: 'Zeile eins\nZeile zwei', page: 'S. 7' }])
})

test('splitBody: Kopf byte-genau, Leerzeilen gehören zum Kopf', () => {
  assert.deepEqual(splitBody('---\na: 1\n---\n\nText\n'), { head: '---\na: 1\n---\n\n', body: 'Text\n' })
  assert.deepEqual(splitBody('Nur Text'), { head: '', body: 'Nur Text' })
})

test('Dein Weg', () => {
  assert.equal(wayVerb('serie', []), 'Schauen')
  assert.equal(wayVerb('podcast', []), 'Hören')
  assert.equal(wayVerb(null, []), 'Lesen')
  const w = wayOf({ status: 'fertig', progress: null, verb: 'Lesen', quotes: 2, zettel: 0, connected: 0 })
  assert.deepEqual(w.steps.map((s) => s.value), ['erledigt', '2', '0', '0'])
  assert.equal(w.current, 2)
  assert.equal(wayOf({ status: 'dabei', progress: 'Kapitel 4 von 12', verb: 'Lesen', quotes: 0, zettel: 0, connected: 0 }).current, 0)
  assert.equal(wayOf({ status: 'fertig', progress: null, verb: 'Lesen', quotes: 1, zettel: 1, connected: 1 }).current, null)
})

test('zettelFolder', () => {
  assert.equal(zettelFolder(['Notizen', 'Zettelkasten'], 'Literatur', 'Inbox'), 'Zettelkasten')
  assert.equal(zettelFolder(['Mein Zettelkasten', 'A/Zettelkasten'], 'Literatur', ''), 'Mein Zettelkasten')
  assert.equal(zettelFolder(['A'], 'Literatur', 'Inbox'), 'Inbox')
  assert.equal(zettelFolder(['Literatur/Zettelkasten'], 'Literatur', ''), '')
})

test('zettelFolder: eingestellter Ordner geht vor, leer heißt automatisch (Oscar, 10.12.)', () => {
  assert.equal(zettelFolder(['Zettelkasten', 'Ideen'], 'Literatur', '', 'Ideen/Zettel'), 'Ideen/Zettel')
  assert.equal(zettelFolder(['04 Zettelkasten'], 'Literatur', '', ''), '04 Zettelkasten')
})

test('quelleTargets: [[x]] ohne Anführungszeichen (YAML macht daraus eine Liste in der Liste)', () => {
  assert.deepEqual(quelleTargets({ quelle: [['Suits']] }), ['Suits'])
  assert.deepEqual(quelleTargets({ quelle: [['A'], 'B'] }), ['A', 'B'])
})

test('addQuelleDoc: eindeutiger Link mit Pfad, wenn der Titel mehrdeutig ist; erkennt ihn danach wieder', async () => {
  const { addQuelleDoc } = await import('../src/core/literature/zettel.ts')
  const out = addQuelleDoc('---\ndatum: x\n---\n', 'Literatur/Suits.md', 'Literatur/Suits')
  assert.match(out, /quelle: "\[\[Literatur\/Suits\]\]"/)
  assert.equal(addQuelleDoc(out, 'Literatur/Suits.md', 'Literatur/Suits'), out)
  assert.equal(removeQuelleDoc(out, 'Literatur/Suits.md'), '---\ndatum: x\n---\n')
})
