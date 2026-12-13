import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addSubtaskChange, moveWithin, moveWithinChange, readBlock, removeBlockChange, setDescriptionChange, setTitleChange, toggleSubtaskChange,
} from '../src/core/tasks/block.ts'
import { applyChange } from '../src/core/write.ts'
import type { EditResult } from '../src/core/tasks/edit.ts'

const DOC = `## Aufgaben

### Auftritt
- [ ] Instagram-Bio neu schreiben ⏳ 2026-12-09 ^abc
    Du statt Sie.
    Link rein.
    - [ ] Drei Varianten
        Notiz zur Variante
    - [x] Alte Bio kopieren
- [ ] Danach

### Preis
- [ ] P

## Zettel
`
const HEAD = '- [ ] Instagram-Bio neu schreiben ⏳ 2026-12-09 ^abc'
const ok = (r: EditResult, doc = DOC) => {
  assert.equal(r.ok, true)
  return r.ok ? applyChange(doc, r.change) : ''
}

test('Block lesen: Beschreibung vor den Unterpunkten, Unterpunkte der ersten Ebene', () => {
  const b = readBlock(DOC, 3, HEAD)
  assert.ok(b)
  assert.deepEqual(b.description, ['Du statt Sie.', 'Link rein.'])
  assert.deepEqual(b.subtasks.map((s) => [s.line, s.title, s.done]), [[6, 'Drei Varianten', false], [8, 'Alte Bio kopieren', true]])
  assert.equal(b.end, 8)
})

test('Block lesen: Zeile hat sich geändert', () => {
  assert.equal(readBlock(DOC, 3, '- [ ] Anders'), null)
})

test('Titel ändern: Angaben und Block-ID bleiben', () => {
  const out = ok(setTitleChange(DOC, 3, HEAD, '  Bio schreiben  '))
  assert.match(out, /^- \[ \] Bio schreiben ⏳ 2026-12-09 \^abc$/m)
})

test('Titel ändern: leer geht nicht', () => {
  assert.deepEqual(setTitleChange(DOC, 3, HEAD, '  '), { ok: false, reason: 'same' })
})

test('Beschreibung ersetzen: Unterpunkte und deren Notizen bleiben', () => {
  const out = ok(setDescriptionChange(DOC, 3, HEAD, 'Neu\n\nzweite'))
  assert.match(out, /\^abc\n {4}Neu\n {4}zweite\n {4}- \[ \] Drei Varianten\n {8}Notiz zur Variante\n {4}- \[x\] Alte Bio kopieren\n- \[ \] Danach/)
})

test('Beschreibung leeren', () => {
  const out = ok(setDescriptionChange(DOC, 3, HEAD, ''))
  assert.match(out, /\^abc\n {4}- \[ \] Drei Varianten/)
})

test('Unterpunkt abhaken und wieder öffnen', () => {
  assert.match(ok(toggleSubtaskChange(DOC, 3, HEAD, 6)), /^ {4}- \[x\] Drei Varianten$/m)
  assert.match(ok(toggleSubtaskChange(DOC, 3, HEAD, 8)), /^ {4}- \[ \] Alte Bio kopieren$/m)
})

test('Unterpunkt anhängen: ans Ende des Blocks', () => {
  assert.match(ok(addSubtaskChange(DOC, 3, HEAD, 'Neu')), /- \[x\] Alte Bio kopieren\n {4}- \[ \] Neu\n- \[ \] Danach/)
  const doc = '- [ ] A\n- [ ] B\n'
  assert.equal(ok(addSubtaskChange(doc, 0, '- [ ] A', 'x'), doc), '- [ ] A\n    - [ ] x\n- [ ] B\n')
})

test('Block entfernen', () => {
  const r = removeBlockChange(DOC, 3, HEAD)
  assert.ok(r)
  assert.match(applyChange(DOC, r.change), /### Auftritt\n- \[ \] Danach/)
  assert.equal(r.block.split('\n').length, 6)
})

test('In derselben Notiz verschieben: in einen anderen Abschnitt', () => {
  const out = ok(moveWithinChange(DOC, 3, HEAD, 'Preis', false))
  assert.match(out, /### Auftritt\n- \[ \] Danach\n\n### Preis\n- \[ \] P\n- \[ \] Instagram-Bio/)
  assert.match(out, /- \[x\] Alte Bio kopieren\n\n## Zettel/)
})

test('Verschieben in derselben Notiz meldet die neue Zeile, auch bei gleichem Text weiter unten', () => {
  const doc = '## Aufgaben\n\n### A\n- [ ] Anrufen\n\n### B\n- [ ] x\n\n### C\n- [ ] Anrufen\n'
  const r = moveWithin(doc, 3, '- [ ] Anrufen', 'B', false)
  assert.ok(r.result.ok)
  const out = r.result.ok ? applyChange(doc, r.result.change) : ''
  assert.equal(r.line, out.split('\n').indexOf('- [ ] x') + 1)
  assert.equal(out.split('\n')[r.line ?? -1], '- [ ] Anrufen')
})

test('eingerückte Aufgabe: Beschreibung und Unterpunkt eine Stufe tiefer, Beschreibung nicht doppelt', () => {
  const doc = '- Einkauf\n    - [ ] Milch\n'
  const head = '    - [ ] Milch'
  const once = ok(setDescriptionChange(doc, 1, head, 'hallo'), doc)
  assert.equal(once, '- Einkauf\n    - [ ] Milch\n        hallo\n')
  assert.deepEqual(readBlock(once, 1, head)?.description, ['hallo'])
  const twice = ok(setDescriptionChange(once, 1, head, 'hallo\nwelt'), once)
  assert.equal(twice, '- Einkauf\n    - [ ] Milch\n        hallo\n        welt\n')
  assert.equal(ok(addSubtaskChange(doc, 1, head, 'x'), doc), '- Einkauf\n    - [ ] Milch\n        - [ ] x\n')
})

test('Aufgabe im Callout: Beschreibung und Unterpunkt bleiben im Callout', () => {
  const doc = '> [!todo]\n> - [ ] A\n'
  const head = '> - [ ] A'
  const withDesc = ok(setDescriptionChange(doc, 1, head, 'd'), doc)
  assert.equal(withDesc, '> [!todo]\n> - [ ] A\n>     d\n')
  assert.deepEqual(readBlock(withDesc, 1, head)?.description, ['d'])
  const withSub = ok(addSubtaskChange(withDesc, 1, head, 's'), withDesc)
  assert.equal(withSub, '> [!todo]\n> - [ ] A\n>     d\n>     - [ ] s\n')
  assert.deepEqual(readBlock(withSub, 1, head)?.subtasks.map((s) => s.title), ['s'])
})

test('Beschreibung, die wie Aufgabe oder Codeblock aussieht, wird entschärft', () => {
  const doc = '- [ ] A\n- [ ] B\n'
  const out = ok(setDescriptionChange(doc, 0, '- [ ] A', '- [ ] keine Aufgabe\n```\n~~~'), doc)
  assert.equal(out, '- [ ] A\n    \\- [ ] keine Aufgabe\n    \\```\n    \\~~~\n- [ ] B\n')
  const titles = readBlock(out, 0, '- [ ] A')
  assert.deepEqual(titles?.subtasks, [])
  assert.equal(readBlock(out, 4, '- [ ] B')?.line, 4)
})

test('letzten Block einer CRLF-Notiz entfernen: kein einzelnes \\r bleibt stehen', () => {
  const doc = '- [ ] A\r\n- [ ] B'
  const r = removeBlockChange(doc, 1, '- [ ] B')
  assert.ok(r)
  assert.equal(applyChange(doc, r.change), '- [ ] A')
})
