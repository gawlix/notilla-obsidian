import { test } from 'node:test'
import assert from 'node:assert/strict'
import { insertedLine, insertTaskChange, parseQuick, taskBlock, taskSections } from '../src/core/tasks/quick.ts'
import { applyChange } from '../src/core/write.ts'

const D = '2026-12-09' // Mittwoch
const P = [
  { name: 'Glaube an dein Angebot', sections: ['Auftritt', 'Preis'] },
  { name: 'Glaube', sections: [] },
  { name: 'Projekt Morgen', sections: [] },
]
const q = (s: string, dismissed: string[] = [], picked: string | null = null) => parseQuick(s, D, P, dismissed, picked)

test('Schnelleingabe: Datum fällt aus dem Titel', () => {
  const r = q('Steuer abgeben heute')
  assert.equal(r.title, 'Steuer abgeben')
  assert.equal(r.when, D)
  assert.equal(r.due, null)
  assert.deepEqual(r.hits.map((h) => h.kind), ['when'])
})

test('Schnelleingabe: Frist mit bis', () => {
  const r = q('Angebot schicken bis freitag')
  assert.equal(r.title, 'Angebot schicken')
  assert.equal(r.due, '2026-12-11')
  assert.equal(r.when, null)
})

test('Schnelleingabe: Projekt mit Leerzeichen, längster Name gewinnt, Abschnitt', () => {
  const r = q('Instagram-Bio neu schreiben heute #glaube an dein angebot /Auftritt')
  assert.equal(r.project, 'Glaube an dein Angebot')
  assert.equal(r.section, 'Auftritt')
  assert.equal(r.title, 'Instagram-Bio neu schreiben')
  assert.deepEqual(r.hits.map((h) => h.kind), ['when', 'project', 'section'])
})

test('Schnelleingabe: unbekanntes #wort und / im Wort bleiben Text', () => {
  const r = q('Und/oder klären #privat')
  assert.equal(r.project, null)
  assert.equal(r.section, null)
  assert.equal(r.title, 'Und/oder klären #privat')
})

test('Schnelleingabe: Abschnitt nur mit Projekt (auch aus der Auswahl unten)', () => {
  assert.equal(q('Text /Preis').section, null)
  const r = q('Text /preis', [], 'Glaube an dein Angebot')
  assert.equal(r.section, 'Preis')
  assert.equal(r.project, 'Glaube an dein Angebot')
  assert.equal(r.title, 'Text')
})

test('Schnelleingabe: Datum im Projektnamen zählt nicht als Datum', () => {
  const r = q('Plan #Projekt Morgen')
  assert.equal(r.project, 'Projekt Morgen')
  assert.equal(r.when, null)
})

test('Schnelleingabe: zurückgenommene Erkennung bleibt Titeltext', () => {
  const first = q('Heute Show schauen')
  const key = first.hits[0]?.key ?? ''
  const r = q('Heute Show schauen', [key])
  assert.equal(r.when, null)
  assert.equal(r.title, 'Heute Show schauen')
  assert.equal(r.hits.length, 0)
})

test('Schnelleingabe: kommt eine Angabe zweimal vor, gilt die letzte', () => {
  const r = q('heute anrufen morgen')
  assert.equal(r.when, '2026-12-10')
  assert.equal(r.title, 'heute anrufen')
})

test('Zeile bauen: Stand, Wann, Frist, Beschreibung, Unterpunkte', () => {
  assert.equal(taskBlock({ title: 'Steuer abgeben', when: D, due: null, state: 'open', description: [], subtasks: [] }),
    '- [ ] Steuer abgeben ⏳ 2026-12-09')
  assert.equal(taskBlock({ title: 'A', when: null, due: '2026-12-12', state: 'doing', description: ['eins', '', ' zwei '], subtasks: ['x', ' '] }),
    '- [/] A 📅 2026-12-12\n    eins\n    zwei\n    - [ ] x')
})

const PROJECT = `---
typ: projekt
---
Ziel: x

## Aufgaben

### Auftritt
- [ ] Alt
    Beschreibung

### Preis
- [ ] P

## Zettel
- [[a]]
`

test('Einfügen: am Ende des Abschnitts', () => {
  const out = applyChange(PROJECT, insertTaskChange(PROJECT, '- [ ] Neu', 'Auftritt', false))
  assert.match(out, /- \[ \] Alt\n {4}Beschreibung\n- \[ \] Neu\n\n### Preis/)
})

test('Einfügen: ohne Abschnitt vor dem ersten ###, damit sie wirklich ohne Abschnitt ist', () => {
  const out = applyChange(PROJECT, insertTaskChange(PROJECT, '- [ ] Neu', null, false))
  assert.match(out, /## Aufgaben\n\n- \[ \] Neu\n\n### Auftritt/)
  const doc = '## Aufgaben\n- [ ] a\n\n### A\n- [ ] x\n'
  assert.equal(applyChange(doc, insertTaskChange(doc, '- [ ] Neu', null, false)), '## Aufgaben\n- [ ] a\n- [ ] Neu\n\n### A\n- [ ] x\n')
})

test('Einfügen: ohne ### am Ende von ## Aufgaben', () => {
  const doc = '## Aufgaben\n- [ ] a\n\n## Zettel\n'
  assert.equal(applyChange(doc, insertTaskChange(doc, '- [ ] Neu', null, false)), '## Aufgaben\n- [ ] a\n- [ ] Neu\n\n## Zettel\n')
})

test('Einfügen: unbekannter Abschnitt zählt wie ohne Abschnitt', () => {
  const out = applyChange(PROJECT, insertTaskChange(PROJECT, '- [ ] Neu', 'Gibt es nicht', false))
  assert.match(out, /## Aufgaben\n\n- \[ \] Neu\n\n### Auftritt/)
})

test('Einfügen: fehlt ## Aufgaben, wird es vor ## Zettel angelegt', () => {
  const doc = 'Ziel: x\n\n## Zettel\n- [[a]]\n'
  assert.equal(applyChange(doc, insertTaskChange(doc, '- [ ] Neu', null, false)), 'Ziel: x\n\n## Aufgaben\n\n- [ ] Neu\n\n## Zettel\n- [[a]]\n')
})

test('Einfügen: fehlt beides, am Ende', () => {
  assert.equal(applyChange('Ziel: x', insertTaskChange('Ziel: x', '- [ ] Neu', null, false)), 'Ziel: x\n\n## Aufgaben\n\n- [ ] Neu\n')
})

test('Einfügen: Eingangsnotiz am Ende, leere Notiz', () => {
  assert.equal(applyChange('- [ ] A\n', insertTaskChange('- [ ] A\n', '- [ ] B', null, true)), '- [ ] A\n- [ ] B\n')
  assert.equal(applyChange('', insertTaskChange('', '- [ ] B', null, true)), '- [ ] B\n')
})

test('Einfügen: ### im Codeblock zählt nicht', () => {
  const doc = '## Aufgaben\n\n```\n### Auftritt\n```\n- [ ] A\n'
  assert.equal(applyChange(doc, insertTaskChange(doc, '- [ ] B', 'Auftritt', false)), '## Aufgaben\n\n```\n### Auftritt\n```\n- [ ] A\n- [ ] B\n')
})

test('Abschnitte der Notiz', () => {
  assert.deepEqual(taskSections(PROJECT), ['Auftritt', 'Preis'])
})

test('Eingefügte Zeile: Zeilennummer der Kopfzeile im neuen Text', () => {
  const c = insertTaskChange(PROJECT, '- [ ] Neu\n    x', 'Preis', false)
  const out = applyChange(PROJECT, c)
  assert.equal(out.split('\n')[insertedLine(PROJECT, c, '- [ ] Neu\n    x')], '- [ ] Neu')
})

test('Einfügen: Projekt ohne ## Aufgaben, aber mit Aufgaben: hinter die letzte, keine Überschrift (sonst verschwänden sie)', async () => {
  const { parseTasks } = await import('../src/core/tasks/model.ts')
  const doc = 'Ziel: x\n\n## Plan\n- [ ] a\n    - [ ] a1\n\nText danach\n'
  const out = applyChange(doc, insertTaskChange(doc, '- [ ] Neu', null, false))
  assert.equal(out, 'Ziel: x\n\n## Plan\n- [ ] a\n    - [ ] a1\n- [ ] Neu\n\nText danach\n')
  assert.deepEqual(parseTasks(out, { section: 'Aufgaben' }).map((t) => t.title), ['a', 'Neu'])
})
