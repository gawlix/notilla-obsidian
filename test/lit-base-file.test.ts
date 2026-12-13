import { test } from 'node:test'
import assert from 'node:assert/strict'
import { baseFileText, BASE_FILE_NAME } from '../src/core/literature/base-file.ts'

test('Literatur.base: Filter auf den Ordner ohne Gesetze, Ansichten Regal und Tabelle', () => {
  const text = baseFileText('Literatur', ['gesetze'])
  assert.equal(BASE_FILE_NAME, 'Literatur.base')
  assert.ok(text.includes('file.folder == "Literatur"'))
  assert.ok(text.includes('file.ext == "md"'))
  assert.ok(text.includes('note.art != "gesetz"'))
  assert.ok(text.includes('note.art != "gesetze"'))
  assert.ok(text.includes('type: notilla-regal'))
  assert.ok(text.includes('type: table'))
  assert.ok(text.includes('      - note.bewertung\n'))
  assert.ok(!text.includes('\t'))
})

test('Literatur.base: Anführungszeichen im Ordnernamen sicher', () => {
  assert.ok(baseFileText('Mein "Lesen"', []).includes('file.folder == "Mein \\"Lesen\\""'))
})
