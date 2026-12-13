import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyChange } from '../src/core/write.ts'
import { normalizedRandnotiz, randnotizBlock, readRandnotiz, setRandnotizChange, showsDot } from '../src/core/randnotiz.ts'

// Fälle aus Tests/SlipboxCoreTests/RandnotizTests.swift
const samples = [
  'Hallo',
  'Zeile 1\nZeile 2',
  'Doppelpunkt: ja, "Anführungszeichen" und \'einfache\', # kein Kommentar',
  '\n\nLeerzeilen davor\n\n\nund dazwischen',
  '  führende Leerzeichen\n    tiefer eingerückt\nlinks',
  'Emoji 🦊🧡 und Umlaute äöüß ÄÖÜ',
  '---\nkein Abschluss\n---',
  '- sieht aus wie eine Liste\n[x] und [[Link]]\nmaps: kein Schlüssel',
  '\tTab am Anfang',
  '   \nnur Leerzeichen davor',
  'Mitte\n   \nmit Leerzeichen-Zeile',
  '|- und > am Anfang\n> Zitat',
  'Ende mit Leerzeichen   ',
]
const bodies = [
  'Text der Notiz',
  '---\ndatum: 2026-10-13\nmaps:\n  - "[[Lernen]]"\n---\nText der Notiz',
  '---\r\ndatum: 2026-10-13\r\ntags: [a]\r\n---\r\nText\r\nzweite Zeile',
]

const set = (text: string, doc: string): string | null => {
  const c = setRandnotizChange(doc, text)
  return c === null ? null : applyChange(doc, c)
}

test('jeder Text geht hin und zurück, Entfernen gibt den alten Text', () => {
  for (const body of bodies) {
    for (const text of samples) {
      const withNote = set(text, body)
      assert.ok(withNote !== null, text)
      assert.equal(readRandnotiz(withNote), normalizedRandnotiz(text), `${text} in ${body}`)
      const again = set('Neu\n\nzweiter Absatz', withNote)
      assert.ok(again !== null)
      assert.equal(readRandnotiz(again), 'Neu\n\nzweiter Absatz')
      assert.equal(set('', again), body, `${text} in ${body}`)
    }
  }
})

test('Block ist ein YAML-Literal wie in Notilla', () => {
  assert.equal(randnotizBlock('Zeile 1\n\nZeile 3'), 'randnotiz: |-\n  Zeile 1\n\n  Zeile 3')
  assert.equal(randnotizBlock('  x\ny'), 'randnotiz: |2-\n    x\n  y')
  assert.equal(randnotizBlock('   \nx'), 'randnotiz: |2-\n     \n  x')
  assert.equal(randnotizBlock('\tTab'), 'randnotiz: |2-\n  \tTab')
  assert.equal(randnotizBlock('a\n\tb'), 'randnotiz: |-\n  a\n  \tb')
  assert.equal(randnotizBlock('a\r\nb\n\n  '), 'randnotiz: |-\n  a\n  b')
  assert.equal(randnotizBlock(''), null)
  assert.equal(randnotizBlock(' \n\t\n'), null)
})

test('leer entfernt Schlüssel und leeres Frontmatter', () => {
  const only = set('Etwas', 'Text')
  assert.equal(only, '---\nrandnotiz: |-\n  Etwas\n---\nText')
  assert.equal(set('  \n ', only!), 'Text')
  assert.equal(set('', '---\ndatum: 1\nrandnotiz: |-\n  a\n\n  b\ntags: [x]\n---\nText'), '---\ndatum: 1\ntags: [x]\n---\nText')
  assert.equal(set('', 'Text'), 'Text')
})

test('liest von Hand geschriebene Formen', () => {
  assert.equal(readRandnotiz('---\nrandnotiz: Hallo Welt\n---\n'), 'Hallo Welt')
  assert.equal(readRandnotiz('---\nRandnotiz: "a: b"\n---\n'), 'a: b')
  assert.equal(readRandnotiz('---\nrandnotiz: |\n    vier\n      sechs\n---\n'), 'vier\n  sechs')
  assert.equal(readRandnotiz('---\nrandnotiz: >-\n  gefaltet\n  weiter\n\n  neu\n---\n'), 'gefaltet weiter\nneu')
  assert.equal(readRandnotiz('---\nrandnotiz:\n---\n'), '')
  assert.equal(readRandnotiz('---\nx: 1\n---\nText'), '')
  assert.equal(readRandnotiz('Text'), '')
})

test('doppelter Schlüssel oder offenes Frontmatter: nie schreiben', () => {
  assert.equal(setRandnotizChange('---\nrandnotiz: a\nRandnotiz: b\n---\nText', 'x'), null)
  assert.equal(setRandnotizChange('---\nx: 1\nText ohne Abschluss', 'x'), null)
})

test('Punkt nur mit Inhalt', () => {
  for (const t of ['', '   ', '\n \t\n']) assert.equal(showsDot(t), false)
  for (const t of ['x', '\n  x  \n']) assert.equal(showsDot(t), true)
})
