import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  isLawKind, KIND_ORDER, kindInfo, parseCustomKinds, parseKind, parseStatus, parseUnit, resolveKind, statusChoices, statusLabel,
} from '../src/core/literature/kinds.ts'

test('parseKind: Mehrzahl, Englisch, Groß/klein, NFD', () => {
  assert.equal(parseKind('Bücher'), 'buch')
  assert.equal(parseKind('books'), null)
  assert.equal(parseKind('book'), 'buch')
  assert.equal(parseKind('Hörbuch'.normalize('NFD')), 'hörbuch')
  assert.equal(parseKind(' Serien '), 'serie')
  assert.equal(parseKind('gesetz'), 'gesetz')
  assert.equal(parseKind('x'), null)
  assert.equal(parseKind(3), null)
})

test('parseStatus: alle Schreibweisen aus Notilla', () => {
  assert.equal(parseStatus('am lesen'), 'dabei')
  assert.equal(parseStatus('Gesehen'), 'fertig')
  assert.equal(parseStatus('Leseliste'), 'vorgemerkt')
  assert.equal(parseStatus('am hören'.normalize('NFD')), 'dabei')
  assert.equal(parseStatus('egal'), null)
})

test('parseUnit', () => {
  assert.equal(parseUnit('Staffel'), 'staffeln')
  assert.equal(parseUnit('min'), 'minuten')
  assert.equal(parseUnit('nix'), null)
})

test('statusLabel je Art', () => {
  assert.equal(statusLabel('dabei', 'serie'), 'Am Schauen')
  assert.equal(statusLabel('fertig', 'hörbuch'), 'Gehört')
  assert.equal(statusLabel('vorgemerkt', 'hörbuch'), 'Merkliste')
  assert.equal(statusLabel('vorgemerkt', 'buch'), 'Leseliste')
  assert.equal(statusLabel('vorgemerkt', null), 'Vorgemerkt')
})

test('statusChoices: Film hat zwei Stufen, außer er steht auf dabei', () => {
  assert.deepEqual(statusChoices('film', null), ['vorgemerkt', 'fertig'])
  assert.equal(statusChoices('film', 'dabei').length, 3)
  assert.equal(statusChoices('buch', null).length, 3)
})

test('kindInfo: Einheiten, Format, Präfix, Plattformen', () => {
  assert.deepEqual(kindInfo('serie')!.units, ['staffeln', 'folgen'])
  assert.deepEqual(kindInfo('buch')!.units, ['kapitel', 'seiten'])
  assert.deepEqual(kindInfo('hörbuch')!.units, ['kapitel', 'minuten'])
  assert.equal(kindInfo('film')!.tracksProgress, false)
  assert.equal(kindInfo('podcast')!.aspect, 1)
  assert.equal(kindInfo('video')!.aspect, 9 / 16)
  assert.equal(kindInfo('buch')!.aspect, 1.5)
  assert.equal(kindInfo('buch')!.prefix, 'S.')
  assert.equal(kindInfo('serie')!.prefix, '')
  assert.ok(kindInfo('serie')!.platforms.includes('Netflix'))
  assert.ok(kindInfo('hörbuch')!.platforms.includes('Audible'))
  assert.deepEqual(kindInfo('buch')!.platforms, [])
  assert.equal(kindInfo('film')!.creator, 'Regie')
  assert.equal(kindInfo('video')!.creator, 'Kanal')
  assert.equal(kindInfo('buch')!.plural, 'Bücher')
  assert.equal(kindInfo('buch')!.again, 'Erneut lesen')
  assert.equal(kindInfo('serie')!.again, 'Erneut ansehen')
  assert.equal(kindInfo('serie')!.zettelHeading, 'Zettel aus der Serie')
  assert.equal(kindInfo('nix'), null)
})

test('KIND_ORDER ohne Gesetz', () => {
  assert.ok(!KIND_ORDER.includes('gesetz' as never))
  assert.equal(KIND_ORDER[0], 'buch')
})

test('eigene Arten aus .arten.json, Oscars Datei', () => {
  const json = '{\n  "arten" : [\n    {\n      "fundstelle" : "§",\n      "id" : "gesetze",\n      "name" : "Gesetze",\n      "wie" : "buch"\n    }\n  ],\n  "version" : 1\n}'
  const kinds = parseCustomKinds(json)
  assert.equal(kinds.length, 1)
  assert.equal(kinds[0]!.name, 'Gesetze')
  assert.equal(kinds[0]!.base, 'buch')
  assert.equal(kinds[0]!.prefix, '§')
  assert.deepEqual(parseCustomKinds('kaputt'), [])
  assert.deepEqual(parseCustomKinds('{"arten":[{"id":"buch","name":"B","wie":"buch"}]}'), [])
  const kurs = parseCustomKinds('{"version":1,"arten":[{"id":"kurs","name":"Kurse","einzahl":"Kurs","wie":"video"}]}')
  assert.equal(kindInfo('kurs', kurs)!.plural, 'Kurse')
  assert.equal(kindInfo('kurs', kurs)!.singular, 'Kurs')
  assert.equal(kindInfo('kurs', kurs)!.aspect, 9 / 16)
})

test('resolveKind und isLawKind: Oscars Gesetze sind eigene Art mit §', () => {
  const custom = parseCustomKinds('{"version":1,"arten":[{"id":"gesetze","name":"Gesetze","wie":"buch","fundstelle":"§"}]}')
  assert.equal(resolveKind('gesetze', custom), 'gesetze')
  assert.equal(resolveKind('Bücher', custom), 'buch')
  assert.equal(resolveKind('quatsch', custom), null)
  assert.ok(isLawKind('gesetze', custom))
  assert.ok(isLawKind('gesetz', []))
  assert.ok(!isLawKind('buch', custom))
  const paragraphs = parseCustomKinds('{"version":1,"arten":[{"id":"normen","name":"Normen","wie":"buch","fundstelle":"§"}]}')
  assert.ok(isLawKind('normen', paragraphs))
})

test('kindInfo: Überschrift der eigenen Notizen passt zur Art', () => {
  assert.equal(kindInfo('serie')!.notesHeading, 'Meine Notizen zur Serie')
  assert.equal(kindInfo('film')!.notesHeading, 'Meine Notizen zum Film')
  assert.equal(kindInfo('buch')!.notesHeading, 'Meine Notizen zum Buch')
})
