import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dueOf, noteStats, toggleTaskChange } from '../src/core/note-info.ts'

test('noteStats ohne Frontmatter und Checkbox-Marker', () => {
  const doc = '---\nschlagwörter:\n  - A\n---\nEins zwei drei\n- [ ] vier\n- [x] fünf'
  const s = noteStats(doc)
  assert.equal(s.words, 5)
  assert.equal(s.chars, 'Eins zwei drei\nvier\nfünf'.length)
  assert.equal(s.minutes, 1)
})

test('noteStats: leere Notiz hat keine Lesezeit, 401 Wörter = 3 Min.', () => {
  assert.deepEqual(noteStats('---\na: b\n---\n'), { words: 0, chars: 0, minutes: null })
  assert.equal(noteStats('wort '.repeat(401)).minutes, 3)
})

test('dueOf liest 📅 im Tasks-Format', () => {
  assert.equal(dueOf('- [ ] Steuer 📅 2026-12-24'), '2026-12-24')
  assert.equal(dueOf('- [ ] ohne'), null)
})

test('toggleTaskChange setzt [x] nur, wenn die Zeile noch offen ist', () => {
  const doc = 'a\n- [ ] tun\n'
  const c = toggleTaskChange(doc, 1)
  assert.ok(c)
  assert.equal(doc.slice(0, c.from) + c.insert + doc.slice(c.to), 'a\n- [x] tun\n')
  assert.equal(toggleTaskChange('a\n- [x] tun\n', 1), null)
  assert.equal(toggleTaskChange('a\n  * [ ] eingerückt', 1)?.insert, 'x')
})

test('toggleTaskChange mit erwartetem Text hakt die richtige Aufgabe ab, auch wenn sie verrutscht ist', () => {
  // Zeile 4 wurde gelöscht: „A“ steht jetzt in Zeile 3, in Zeile 4 steht „B“
  const doc = 'x\ny\nz\n- [ ] A\n- [ ] B\n'
  const c = toggleTaskChange(doc, 4, '- [ ] A')
  assert.equal(c?.from, doc.indexOf('- [ ] A') + 3)
  assert.equal(toggleTaskChange(doc, 4, '- [ ] weg'), null)
})
