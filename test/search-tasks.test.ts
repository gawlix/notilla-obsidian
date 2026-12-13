import assert from 'node:assert/strict'
import { test } from 'node:test'
import { taskLines } from '../src/core/search/tasks.ts'

test('taskLines findet offene und erledigte Aufgaben mit Zeile, nicht im Codeblock', () => {
  const doc = '---\na: 1\n---\n- [ ] Offen **fett**\n  * [x] Erledigt\n```\n- [ ] Code\n```\n- keine Aufgabe'
  assert.deepEqual(taskLines(doc), [
    { line: 3, text: 'Offen fett', done: false },
    { line: 4, text: 'Erledigt', done: true },
  ])
})
