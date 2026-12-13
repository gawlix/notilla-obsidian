import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyChange } from '../src/core/write.ts'
import { findLine, setDateChange, setStateChange, type EditResult } from '../src/core/tasks/edit.ts'

const T = '2026-12-09'
const run = (doc: string, r: EditResult) => (r.ok ? applyChange(doc, r.change) : r.reason)

test('abhaken setzt x und ✅ vor Block-ID', () => {
  const d = '- [ ] A 📅 2026-12-12 ^abc'
  assert.equal(run(d, setStateChange(d, 0, d, 'done', T)), '- [x] A 📅 2026-12-12 ✅ 2026-12-09 ^abc')
})

test('zurück auf offen entfernt ✅', () => {
  const d = '- [x] A ✅ 2026-12-05'
  assert.equal(run(d, setStateChange(d, 0, d, 'open', T)), '- [ ] A')
})

test('in Arbeit', () => {
  const d = '- [ ] A'
  assert.equal(run(d, setStateChange(d, 0, d, 'doing', T)), '- [/] A')
})

test('wiederkehrend wird nicht abgehakt', () => {
  const d = '- [ ] A 🔁 every week'
  assert.equal(run(d, setStateChange(d, 0, d, 'done', T)), 'recurring')
})

test('verschobene Zeile wird gefunden, geänderte nicht', () => {
  const d = 'neu\n- [ ] A'
  assert.equal(run(d, setStateChange(d, 0, '- [ ] A', 'done', T)), 'neu\n- [x] A ✅ 2026-12-09')
  assert.equal(run(d, setStateChange(d, 1, '- [ ] B', 'done', T)), 'moved')
  assert.equal(findLine(d, 5, '- [ ] A'), 1)
})

test('gleicher Stand', () => {
  const d = '- [/] A'
  assert.equal(run(d, setStateChange(d, 0, d, 'doing', T)), 'same')
})

test('Wann setzen, ersetzen, löschen', () => {
  const d = '- [ ] A ⏳ 2026-12-01 ^x'
  assert.equal(run(d, setDateChange(d, 0, d, 'when', '2026-12-09')), '- [ ] A ⏳ 2026-12-09 ^x')
  assert.equal(run(d, setDateChange(d, 0, d, 'when', null)), '- [ ] A ^x')
  const e = '- [ ] B'
  assert.equal(run(e, setDateChange(e, 0, e, 'due', '2026-12-24')), '- [ ] B 📅 2026-12-24')
})

test('Zitat-Aufgabe', () => {
  const d = '> - [ ] A'
  assert.equal(run(d, setStateChange(d, 0, d, 'done', T)), '> - [x] A ✅ 2026-12-09')
})

test('CRLF bleibt erhalten, nur eigene Zeile ändert sich', () => {
  const d = '- [ ] A\r\n    Beschreibung\r\n- [ ] B\r\n'
  assert.equal(run(d, setStateChange(d, 0, '- [ ] A', 'done', T)), '- [x] A ✅ 2026-12-09\r\n    Beschreibung\r\n- [ ] B\r\n')
})

test('keine Aufgabe in der Zeile', () => {
  const d = 'Text'
  assert.equal(run(d, setStateChange(d, 0, d, 'done', T)), 'moved')
})

test('C1: geänderte Aufgabe hakt keine gleiche Zeile im Codeblock ab', () => {
  const d = '```\n- [ ] Korrektur lesen\n```\n## Aufgaben\n- [ ] Korrektur lesen Kap 2'
  assert.equal(run(d, setStateChange(d, 4, '- [ ] Korrektur lesen', 'done', T)), 'moved')
})

test('C1: doppelte Aufgabe ist nicht eindeutig, nichts schreiben', () => {
  const d = '## Aufgaben\n### A\n- [x] Mail ✅ 2026-12-09\n### B\n- [ ] Mail'
  assert.equal(run(d, setStateChange(d, 2, '- [ ] Mail', 'done', T)), 'moved')
})

test('C1: genau eine verschobene Aufgabe wird weiter gefunden', () => {
  const d = '## Aufgaben\nneu\n- [ ] A\n- [ ] B'
  assert.equal(run(d, setStateChange(d, 1, '- [ ] A', 'done', T)), '## Aufgaben\nneu\n- [x] A ✅ 2026-12-09\n- [ ] B')
})

test('C1: verschobene Aufgabe nur im selben Abschnitt', () => {
  const d = '## Aufgaben\n### A\n### B\n- [ ] Mail'
  assert.equal(findLine(d, 2, '- [ ] Mail', 'A'), null)
  assert.equal(findLine(d, 2, '- [ ] Mail', 'B'), 3)
  assert.equal(findLine(d, 2, '- [ ] Mail'), 3)
})
