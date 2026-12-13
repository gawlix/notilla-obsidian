import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  againDoc, newWorkDoc, setFinishesDoc, setKindDoc, setLinkDoc, setProgressDoc, setRatingDoc, setStatusDoc, setTextDoc,
  setUnitDoc, setYearDoc, stepProgressDoc, yearHint, setCoverDoc, setTotalDoc,
} from '../src/core/literature/edit.ts'
import { readWork, type Work } from '../src/core/literature/work.ts'
import { parseProps } from '../src/vendor/props.ts'

const OSCAR = '---\ndatum: 2026-10-15\nart: buch\nstatus: vorgemerkt\nautor: Bonnie Ware\njahr: 2011\ncover: "Cover 5 Dinge.jpg"\n---\nText\n'
const TODAY = '2026-12-09'

function workOf(doc: string): Work {
  const fm: Record<string, unknown> = {}
  for (const p of parseProps(doc)) fm[p.key] = p.list ? p.values : p.values[0]
  return readWork('Literatur/X.md', fm, 0, [])
}

const lines = (s: string): string[] => s.split('\n')

test('Status fertig: Zeile ändern, Datum an beendet, Rest byte-gleich', () => {
  const out = setStatusDoc(OSCAR, workOf(OSCAR), 'fertig', TODAY, [])
  assert.ok(out.includes('status: fertig\n'))
  assert.ok(out.includes('beendet:\n  - 2026-12-09\n'))
  for (const l of lines(OSCAR)) if (!l.startsWith('status')) assert.ok(out.includes(l), l)
  assert.ok(out.endsWith('---\nText\n'))
})

test('Status fertig zweimal am selben Tag: ein Datum', () => {
  const once = setStatusDoc(OSCAR, workOf(OSCAR), 'fertig', TODAY, [])
  const back = setStatusDoc(once, workOf(once), 'dabei', TODAY, [])
  const twice = setStatusDoc(back, workOf(back), 'fertig', TODAY, [])
  assert.equal(twice.match(/2026-12-09/g)?.length, 1)
})

test('Status entfernen', () => {
  assert.ok(!setStatusDoc(OSCAR, workOf(OSCAR), null, TODAY, []).includes('status:'))
})

test('Bewertung, Jahr, Link: Grenzen', () => {
  assert.ok(setRatingDoc(OSCAR, 4).includes('bewertung: 4\n'))
  assert.equal(setRatingDoc(OSCAR, 6), OSCAR)
  assert.equal(setYearDoc(OSCAR, '20190'), null)
  assert.equal(setYearDoc(OSCAR, 'ab'), null)
  assert.ok(setYearDoc(OSCAR, '2019')!.includes('jahr: 2019\n'))
  assert.ok(!setYearDoc(OSCAR, '')!.includes('jahr:'))
  assert.equal(setLinkDoc(OSCAR, 'link', 'javascript:alert(1)'), null)
  assert.ok(setLinkDoc(OSCAR, 'kaufen', 'example.com/buch')!.includes('kaufen: "https://example.com/buch"\n'))
  assert.ok(setLinkDoc(OSCAR, 'link', 'http://a.de')!.includes('link: "http://a.de"\n'))
  assert.equal(yearHint('ab'), 'Nur Ziffern, z. B. 2019')
  assert.equal(yearHint('20190'), 'Höchstens vier Ziffern, z. B. 2019')
  assert.equal(yearHint('2019'), null)
})

test('Text, Art, Cover, Einheit', () => {
  assert.ok(setTextDoc(OSCAR, 'autor', '  Bronnie Ware ').includes('autor: Bronnie Ware\n'))
  assert.ok(!setTextDoc(OSCAR, 'autor', '').includes('autor:'))
  assert.ok(setKindDoc(OSCAR, 'hörbuch').includes('art: hörbuch\n'))
  assert.ok(!setCoverDoc(OSCAR, null).includes('cover:'))
  assert.ok(setCoverDoc(OSCAR, 'Neu.jpg').includes('cover: Neu.jpg\n'))
  assert.ok(setUnitDoc(OSCAR, workOf(OSCAR), 'seiten', []).includes('einheit: seiten\n'))
  assert.equal(setUnitDoc(OSCAR, workOf(OSCAR), 'kapitel', []), OSCAR)
})

test('Fortschritt: eine Zahl behält Gesamtzahl, Schritte begrenzt', () => {
  const doc = OSCAR.replace('jahr: 2011\n', 'jahr: 2011\nkapitel: 4/12\n')
  assert.ok(setProgressDoc(doc, workOf(doc), '5', [])!.includes('kapitel: 5/12\n'))
  assert.ok(setProgressDoc(doc, workOf(doc), '5 von 20', [])!.includes('kapitel: 5/20\n'))
  assert.equal(setProgressDoc(doc, workOf(doc), 'quatsch', []), null)
  assert.ok(!setProgressDoc(doc, workOf(doc), '', [])!.includes('kapitel:'))
  const full = doc.replace('kapitel: 4/12', 'kapitel: 12/12')
  assert.equal(stepProgressDoc(full, workOf(full), 1, []), full)
  assert.ok(stepProgressDoc(doc, workOf(doc), -1, []).includes('kapitel: 3/12\n'))
  assert.ok(stepProgressDoc(OSCAR, workOf(OSCAR), 1, []).includes('kapitel: 1\n'))
  const zero = doc.replace('kapitel: 4/12', 'kapitel: 0/12')
  assert.equal(stepProgressDoc(zero, workOf(zero), -1, []), zero)
})

test('Erneut: Serie wieder dabei ab Staffel 1, Film nur Datum', () => {
  const serie = '---\nart: serie\nstatus: fertig\nstaffel: 6/6\nbeendet:\n  - 2026-01-01\n---\n'
  const out = againDoc(serie, workOf(serie), TODAY, [])
  assert.ok(out.includes('status: dabei\n'))
  assert.ok(out.includes('staffel: 1/6\n'))
  assert.ok(out.includes('  - 2026-01-01\n'))
  const film = '---\nart: film\nstatus: fertig\n---\n'
  const f = againDoc(film, workOf(film), TODAY, [])
  assert.ok(f.includes('status: fertig\n'))
  assert.ok(f.includes('beendet:\n  - 2026-12-09\n'))
  const seiten = '---\nart: buch\nstatus: fertig\nfortschritt: 230/230\n---\n'
  assert.ok(againDoc(seiten, workOf(seiten), TODAY, []).includes('fortschritt: 0/230\n'))
})

test('Durchgänge schreiben: sortiert, leer entfernt', () => {
  const out = setFinishesDoc(OSCAR, ['2026-02-01', '2025-01-01', '2026-02-01'])
  assert.ok(out.includes('beendet:\n  - 2025-01-01\n  - 2026-02-01\n'))
  assert.ok(!setFinishesDoc(out, []).includes('beendet'))
})

test('neues Werk wie Oscars Dateien', () => {
  const doc = newWorkDoc({ kind: 'buch', status: 'vorgemerkt', author: 'Bonnie Ware', year: '2011', today: TODAY })
  assert.equal(doc, '---\ndatum: 2026-12-09\nart: buch\nstatus: vorgemerkt\nautor: Bonnie Ware\njahr: 2011\n---\n')
  assert.equal(newWorkDoc({ kind: null, status: null, author: '', year: '', today: TODAY }), '---\ndatum: 2026-12-09\n---\n')
})

// Prüfung 09.12., Punkt 1: die Werte kommen aus dem Dokument, nicht aus dem beim Zeichnen gemerkten Werk.
test('stepProgressDoc: alter Stand im Werk, neue Gesamtzahl im Dokument bleibt erhalten', () => {
  const stale = workOf('---\nart: buch\nstatus: dabei\nkapitel: 3\n---\n')
  const doc = '---\nart: buch\nstatus: dabei\nkapitel: 3/12\n---\n'
  assert.match(stepProgressDoc(doc, stale, 1, []), /kapitel: 4\/12/)
})

test('stepProgressDoc: dreimal schnell hintereinander zählt dreimal', () => {
  const stale = workOf('---\nart: buch\nstatus: dabei\nkapitel: 3/12\n---\n')
  let doc = '---\nart: buch\nstatus: dabei\nkapitel: 3/12\n---\n'
  for (let i = 0; i < 3; i++) doc = stepProgressDoc(doc, stale, 1, [])
  assert.match(doc, /kapitel: 6\/12/)
})

test('setStatusDoc fertig: ein gerade von Hand ergänztes Datum in beendet bleibt', () => {
  const stale = workOf('---\nart: buch\nstatus: dabei\n---\n')
  const doc = '---\nart: buch\nstatus: dabei\nbeendet: [2025-05-05]\n---\n'
  const out = setStatusDoc(doc, stale, 'fertig', TODAY, [])
  assert.match(out, /2025-05-05/)
  assert.match(out, new RegExp(TODAY))
})

test('setTotalDoc: Stand kommt aus dem Dokument', () => {
  const stale = workOf('---\nart: buch\nstatus: dabei\nkapitel: 3\n---\n')
  const doc = '---\nart: buch\nstatus: dabei\nkapitel: 5\n---\n'
  assert.match(setTotalDoc(doc, stale, '12', []) ?? '', /kapitel: 5\/12/)
})

test('isNested: nur von Hand verschachtelte Angaben gelten als gesperrt', async () => {
  const { isNested } = await import('../src/core/literature/edit.ts')
  assert.equal(isNested('---\nstatus: dabei\n---\n', 'status'), false)
  assert.equal(isNested('---\nstatus:\n  a: b\n---\n', 'status'), true)
  assert.equal(isNested('---\nart: buch\n---\n', 'status'), false)
})

test('setCoverDoc schreibt einen Link in Anführungszeichen (Obsidian zieht ihn beim Umbenennen nach)', async () => {
  const { setCoverDoc } = await import('../src/core/literature/edit.ts')
  const out = setCoverDoc('---\nart: buch\n---\n', '[[Anhänge/x.jpg]]')
  assert.match(out, /^cover: "\[\[Anhänge\/x\.jpg\]\]"$/m)
})
