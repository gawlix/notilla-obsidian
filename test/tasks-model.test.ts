import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTasks, progress, stateOf } from '../src/core/tasks/model.ts'

const DOC = [
  '---', 'typ: projekt', '---', 'Ziel: X', '', '- [ ] Davor', '## Aufgaben', '- [ ] Ohne Abschnitt',
  '### Grundsatz',
  '- [x] Fertig ✅ 2026-12-05',
  '    Notiz dazu',
  '    - [x] Teil 1',
  '    - [ ] Teil 2',
  '- [/] Läuft ⏳ 2026-12-09 📅 2026-12-12 ^abc',
  '- [-] Weg',
  '- [ ] Jede Woche 🔁 every week',
  '```', '- [ ] Im Code', '```',
  '## Zettel', '- [ ] Danach',
].join('\n')

test('nur Bereich ## Aufgaben, mit Abschnitten', () => {
  const t = parseTasks(DOC, { section: 'Aufgaben' })
  assert.deepEqual(t.map((x) => x.title), ['Ohne Abschnitt', 'Fertig', 'Läuft', 'Weg', 'Jede Woche'])
  assert.equal(t[0]?.section, null)
  assert.equal(t[1]?.section, 'Grundsatz')
})

test('Angaben, Beschreibung, Unterpunkte', () => {
  const [, fertig, laeuft, weg, woche] = parseTasks(DOC, { section: 'Aufgaben' })
  assert.equal(fertig?.doneOn, '2026-12-05')
  assert.deepEqual(fertig?.description, ['Notiz dazu'])
  assert.deepEqual(fertig?.subtasks, { done: 1, total: 2 })
  assert.equal(fertig?.endLine, 12)
  assert.equal(laeuft?.state, 'doing')
  assert.equal(laeuft?.when, '2026-12-09')
  assert.equal(laeuft?.due, '2026-12-12')
  assert.equal(laeuft?.title, 'Läuft')
  assert.equal(laeuft?.raw, '- [/] Läuft ⏳ 2026-12-09 📅 2026-12-12 ^abc')
  assert.equal(weg?.state, 'cancelled')
  assert.equal(woche?.recurring, true)
})

test('ohne ## Aufgaben zählt die ganze Notiz', () => {
  assert.equal(parseTasks('- [ ] A\n- [x] B', { section: 'Aufgaben' }).length, 2)
})

test('ohne Bereichswahl alle Aufgaben außer Frontmatter und Code', () => {
  assert.deepEqual(parseTasks(DOC).map((t) => t.title), ['Davor', 'Ohne Abschnitt', 'Fertig', 'Läuft', 'Weg', 'Jede Woche', 'Danach'])
})

test('Fortschritt ohne abgebrochene', () => {
  assert.deepEqual(progress(parseTasks(DOC, { section: 'Aufgaben' })), { done: 1, total: 4 })
})

test('CRLF und Zitat', () => {
  assert.equal(parseTasks('- [ ] A\r\n- [ ] B\r\n')[1]?.raw, '- [ ] B')
  assert.equal(parseTasks('> - [ ] Zitat')[0]?.title, 'Zitat')
})

test('Stand-Zeichen', () => {
  assert.equal(stateOf(' '), 'open')
  assert.equal(stateOf('X'), 'done')
  assert.equal(stateOf('>'), 'open')
})

test('Leerzeile beendet den Block', () => {
  const t = parseTasks('- [ ] A\n\n    eingerückt danach')
  assert.deepEqual(t[0]?.description, [])
  assert.equal(t[0]?.endLine, 0)
})

test('I2: # im Codeblock beendet den Aufgabenbereich nicht', () => {
  const d = '## Aufgaben\n- [ ] A\n```sh\n# install\nnpm i\n```\n- [ ] B\n## Zettel\n- [ ] C'
  assert.deepEqual(parseTasks(d, { section: 'Aufgaben' }).map((t) => t.title), ['A', 'B'])
})

test('I2: ## Aufgaben im Codeblock zählt nicht als Bereich', () => {
  const d = '~~~\n## Aufgaben\n```\n~~~\n- [ ] Echt'
  assert.deepEqual(parseTasks(d, { section: 'Aufgaben' }).map((t) => t.title), ['Echt'])
})
