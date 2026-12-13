import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countLabel, dateShort, editedLabel, headCount, infoDate, lastLabel } from '../src/core/labels.ts'

const now = new Date(2026, 11, 9, 14, 30)
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime()

test('countLabel und headCount', () => {
  assert.equal(countLabel(1), '1 Notiz')
  assert.equal(countLabel(14), '14 Notizen')
  assert.equal(countLabel(3, 2), '3 Notizen · 2 Werke')
  assert.equal(countLabel(0, 1), '1 Werk')
  assert.equal(countLabel(0), '0 Notizen')
  assert.equal(headCount(1), '1 Stichwort')
  assert.equal(headCount(122), '122 Stichworte')
})

test('lastLabel: wie RelativeDate in Notilla', () => {
  assert.equal(lastLabel(null, now), '')
  assert.equal(lastLabel(at(2026, 12, 9, 14, 29, ) + 30_000, now), 'zuletzt gerade eben')
  assert.equal(lastLabel(at(2026, 12, 9, 14, 5), now), 'zuletzt vor 25 Min.')
  assert.equal(lastLabel(at(2026, 12, 9, 9, 10), now), 'zuletzt vor 5 Std.')
  assert.equal(lastLabel(at(2026, 12, 8), now), 'zuletzt gestern')
  assert.equal(lastLabel(at(2026, 10, 11), now), 'zuletzt 11. Okt.')
  assert.equal(lastLabel(at(2025, 12, 24), now), 'zuletzt 24. Dez. 2025')
})

test('editedLabel', () => {
  assert.equal(editedLabel(at(2026, 12, 9, 14, 5), now), 'Bearbeitet heute, 14:05')
  assert.equal(editedLabel(at(2026, 12, 8, 9, 30), now), 'Bearbeitet gestern, 9:30')
  assert.equal(editedLabel(at(2026, 7, 23), now), 'Bearbeitet am 23. Juli')
  assert.equal(editedLabel(at(2025, 7, 23), now), 'Bearbeitet am 23. Juli 2025')
})

test('dateShort und infoDate', () => {
  assert.equal(dateShort(at(2026, 10, 5)), '5. Okt. 2026')
  assert.equal(infoDate(at(2026, 3, 1, 8, 7)), '1. März 2026, 08:07')
})
