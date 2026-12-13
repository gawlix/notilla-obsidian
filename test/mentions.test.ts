import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findMentions, linkReplacement } from '../src/core/mentions.ts'

test('findMentions: ganze Wörter, Groß/klein egal, Satz dazu', () => {
  const doc = '---\ntitel: Analyse\n---\nEine analyse hilft. Analysen nicht.\nNoch eine Analyse!'
  const m = findMentions(doc, ['Analyse'])
  assert.equal(m.length, 2)
  assert.equal(m[0]?.text, 'analyse')
  assert.equal(doc.slice(m[0]?.from, m[0]?.to), 'analyse')
  assert.equal(m[0]?.sentence, 'Eine analyse hilft.')
  assert.equal(m[0]?.line, 3)
  assert.equal(m[1]?.text, 'Analyse')
})

test('findMentions: nicht in Links, Code, URLs', () => {
  const doc = 'Siehe [[Analyse]] und [[X|Analyse]] und `Analyse` und [Analyse](http://a) und https://x.de/Analyse\n```\nAnalyse\n```\n'
  assert.deepEqual(findMentions(doc, ['Analyse']), [])
})

test('findMentions: Umlaute NFD im Text, NFC im Titel', () => {
  const doc = 'Über Ängste reden.'
  const m = findMentions(doc, ['Ängste'])
  assert.equal(m.length, 1)
  assert.equal(doc.slice(m[0]?.from, m[0]?.to), 'Ängste')
})

test('findMentions: mehrere Titel (Aliase)', () => {
  const m = findMentions('AO und Abgabenordnung', ['Abgabenordnung', 'AO'])
  assert.deepEqual(m.map((x) => x.text), ['AO', 'Abgabenordnung'])
})

test('linkReplacement', () => {
  assert.equal(linkReplacement('analyse', 'Analyse'), '[[Analyse|analyse]]')
  assert.equal(linkReplacement('Analyse', 'Analyse'), '[[Analyse]]')
})
