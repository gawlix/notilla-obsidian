import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCustomKinds } from '../src/core/literature/kinds.ts'
import {
  coverName, isWorkFile, parseFinishes, parseProgress, progressKey, progressUnit, readWork, shownProgress,
} from '../src/core/literature/work.ts'

const GESETZE = parseCustomKinds('{"version":1,"arten":[{"id":"gesetze","name":"Gesetze","wie":"buch","fundstelle":"§"}]}')

test('isWorkFile: nur direkt im Ordner und nur mit Art (Oscar, 10.12.)', () => {
  assert.ok(isWorkFile('Literatur/A.md', 'Literatur', { art: 'buch' }, []))
  assert.ok(isWorkFile('Literatur/A.md', 'Literatur', { Art: 'Roman', autor: 'X' }, []))
  assert.ok(!isWorkFile('Literatur/A.md', 'Literatur', { status: 'dabei' }, []))
  assert.ok(!isWorkFile('Literatur/A.md', 'Literatur', { Autor: 'X' }, []))
  assert.ok(!isWorkFile('Literatur/A.md', 'Literatur', { art: '  ', autor: 'X' }, []))
  assert.ok(!isWorkFile('Literatur/A.md', 'Literatur', {}, []))
  assert.ok(!isWorkFile('Literatur/A.md', 'Literatur', undefined, []))
  assert.ok(!isWorkFile('Literatur/A.md', 'Literatur', { status: '  ' }, []))
  assert.ok(!isWorkFile('Literatur/UStG/§ 1 UStG.md', 'Literatur', { art: 'buch' }, []))
  assert.ok(!isWorkFile('Notizen/A.md', 'Literatur', { art: 'buch' }, []))
  assert.ok(!isWorkFile('Literatur/A.png', 'Literatur', { art: 'buch' }, []))
  assert.ok(isWorkFile('Literatur/Über.md'.normalize('NFD'), 'Literatur', { art: 'buch' }, []))
  assert.ok(isWorkFile('Literatur/Über.md', 'Literatur'.normalize('NFD'), { art: 'buch' }, []))
})

test('isWorkFile: Zettel mit quelle nur bei bekannter Art', () => {
  assert.ok(!isWorkFile('Literatur/Z.md', 'Literatur', { quelle: '[[X]]', autor: 'Y' }, []))
  assert.ok(isWorkFile('Literatur/Z.md', 'Literatur', { quelle: '[[X]]', art: 'buch' }, []))
})

test('isWorkFile: Gesetze zählen nie', () => {
  assert.ok(!isWorkFile('Literatur/UStG.md', 'Literatur', { art: 'gesetze', status: 'dabei' }, GESETZE))
  assert.ok(!isWorkFile('Literatur/BGB.md', 'Literatur', { art: 'gesetz' }, []))
  assert.ok(isWorkFile('Literatur/Kurs.md', 'Literatur', { art: 'kurse' }, parseCustomKinds('{"arten":[{"id":"kurse","name":"Kurse","wie":"video"}]}')))
})

test('readWork: Oscars Better Call Saul', () => {
  const w = readWork('Literatur/Better Call Saul.md', {
    datum: '2026-10-24', art: 'serie', status: 'fertig', plattform: 'Netflix', cover: 'Better Call Saul.jpg',
    bewertung: 5, jahr: 2015, staffel: '0/6', schlagwörter: ['Drama'],
  }, 42, [])
  assert.equal(w.title, 'Better Call Saul')
  assert.equal(w.kind, 'serie')
  assert.equal(w.status, 'fertig')
  assert.equal(w.platform, 'Netflix')
  assert.equal(w.rating, 5)
  assert.equal(w.year, '2015')
  assert.deepEqual(w.seasons, { current: 0, total: 6 })
  assert.deepEqual(w.keywords, ['Drama'])
  assert.equal(w.cover, 'Better Call Saul.jpg')
  assert.equal(w.mtime, 42)
  assert.equal(progressUnit(w, []), 'staffeln')
  assert.deepEqual(shownProgress(w, []), { current: 0, total: 6 })
  assert.equal(progressKey(w, []), 'staffel')
})

test('readWork: Grenzen', () => {
  const w = readWork('Literatur/X.md', { bewertung: 7, jahr: 'abc', art: 'film', fortschritt: '3/9', Autor: ' Ware ' }, 0, [])
  assert.equal(w.rating, null)
  assert.equal(w.author, 'Ware')
  assert.equal(progressUnit(w, []), null)
  assert.equal(shownProgress(w, []), null)
  const b = readWork('Literatur/B.md', { art: 'buch' }, 0, [])
  assert.equal(progressUnit(b, []), 'kapitel')
  const old = readWork('Literatur/C.md', { art: 'buch', fortschritt: '142/230' }, 0, [])
  assert.equal(progressUnit(old, []), 'seiten')
  const chosen = readWork('Literatur/D.md', { art: 'buch', einheit: 'seiten', kapitel: '2/9' }, 0, [])
  assert.equal(progressUnit(chosen, []), 'seiten')
  assert.equal(readWork('Literatur/E.md'.normalize('NFD'), { art: 'Bücher' }, 0, []).kind, 'buch')
})

test('parseProgress', () => {
  assert.deepEqual(parseProgress('142 von 230'), { current: 142, total: 230 })
  assert.deepEqual(parseProgress('142 / 230'), { current: 142, total: 230 })
  assert.deepEqual(parseProgress('142'), { current: 142, total: null })
  assert.deepEqual(parseProgress(7), { current: 7, total: null })
  assert.deepEqual(parseProgress('4/'), { current: 4, total: null })
  assert.equal(parseProgress('abc'), null)
  assert.equal(parseProgress(''), null)
})

test('parseFinishes: sortiert, ohne Doppel, Einzelwert wird Liste', () => {
  assert.deepEqual(parseFinishes(['2026-10-14', '2025-01-02', '2026-10-14']), ['2025-01-02', '2026-10-14'])
  assert.deepEqual(parseFinishes('2026-01-01'), ['2026-01-01'])
  assert.deepEqual(parseFinishes(null), [])
})

test('coverName', () => {
  assert.equal(coverName('![[Cover X.jpg]]'), 'Cover X.jpg')
  // Den Pfad behalten: zwei Bilder mit gleichem Namen in verschiedenen Ordnern dürfen nicht verwechselt werden
  assert.equal(coverName('[[Anhänge/Cover X.jpg|Bild]]'), 'Anhänge/Cover X.jpg')
  assert.equal(coverName('Anhänge/Cover X.jpg'), 'Anhänge/Cover X.jpg')
  assert.equal(coverName(' Cover X.jpg '), 'Cover X.jpg')
})

test('readWork: Cover als Link ohne Anführungszeichen (YAML macht daraus eine Liste in einer Liste)', () => {
  const w = readWork('Literatur/X.md', { art: 'buch', cover: [['Anhänge/x.jpg']] }, 1, [])
  assert.equal(w.cover, 'Anhänge/x.jpg')
})
