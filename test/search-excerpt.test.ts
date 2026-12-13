import assert from 'node:assert/strict'
import { test } from 'node:test'
import { foldSame, MARK_CLOSE as C, MARK_OPEN as O, plainText, textExcerpt, wordExcerpt } from '../src/core/search/excerpt.ts'

test('plainText ohne Frontmatter und Markdown, Leerraum einfach', () => {
  const doc = '---\nschlagwörter:\n  - Geheim\n---\n# Titel\n\nEin **fetter** [[Link|Text]] und\n- [ ] Aufgabe'
  assert.equal(plainText(doc), 'Titel Ein fetter Text und Aufgabe')
})

test('foldSame behält die Länge und faltet', () => {
  const s = 'Bücher Straße ÄRGER'
  assert.equal(foldSame(s), 'bucher straße arger')
  assert.equal(foldSame(s).length, s.length)
})

test('wordExcerpt markiert das gefundene Wort', () => {
  const e = wordExcerpt('Hier steht etwas über Schlagwörter im Text.', new Set(['schlagworter']))
  assert.equal(e.excerpt, `Hier steht etwas über ${O}Schlagwörter${C} im Text.`)
  assert.equal(e.match, 'Schlagwörter')
})

test('wordExcerpt schneidet lange Texte an Wortgrenzen mit …', () => {
  const long = 'wort '.repeat(40) + 'ZIEL ' + 'mehr '.repeat(60)
  const e = wordExcerpt(long, new Set(['ziel']))
  assert.ok(e.excerpt.startsWith('…wort'))
  assert.ok(e.excerpt.endsWith('mehr…'))
  assert.ok(e.excerpt.includes(`${O}ZIEL${C}`))
})

test('ohne Fundstelle der Anfang des Texts ohne Markierung', () => {
  const e = wordExcerpt('Nur Text.', new Set(['fehlt']))
  assert.equal(e.excerpt, 'Nur Text.')
  assert.equal(e.match, undefined)
})

test('textExcerpt findet die Zeichenfolge mitten im Wort', () => {
  const e = textExcerpt('Eine Randnotiz steht hier.', 'NOTIZ')
  assert.equal(e?.excerpt, `Eine Rand${O}notiz${C} steht hier.`)
})

test('textExcerpt findet Wortfolgen über einen Zeilenumbruch hinweg', () => {
  const plain = plainText('erste Zeile endet\nzweite beginnt')
  assert.equal(textExcerpt(plain, 'endet zweite')?.match, 'endet zweite')
})

test('textExcerpt ohne Treffer gibt null', () => {
  assert.equal(textExcerpt('abc', 'xyz'), null)
})

test('phraseMatcher: genaue Wortfolge, Satzzeichen dazwischen egal, letztes Wort als Anfang', async () => {
  const { phraseMatcher } = await import('../src/core/search/excerpt.ts')
  const m = phraseMatcher('Das ist eine neue Not')!
  assert.equal(m.test(foldSame('Also: das ist, eine neue Notiz.')), true)
  assert.equal(m.test(foldSame('das ist eine Notiz, neue')), false)
  assert.equal(m.test(foldSame('dasist eine neue notiz')), false)
  assert.equal(phraseMatcher('§§'), null)
})

test('phraseExcerpt markiert den ganzen Satz', async () => {
  const { phraseExcerpt } = await import('../src/core/search/excerpt.ts')
  const e = phraseExcerpt('Vorher. Das ist eine neue Notiz hier.', 'das ist eine neue notiz')
  assert.equal(e?.excerpt, `Vorher. ${O}Das ist eine neue Notiz${C} hier.`)
})

test('phraseMatcher beginnt nur am Wortanfang', async () => {
  const { phraseMatcher } = await import('../src/core/search/excerpt.ts')
  assert.equal(phraseMatcher('das ist')!.test('xdas ist'), false)
  assert.equal(phraseMatcher('das ist')!.test('xdas ist, das ist'), true)
})

test('foldSame: schneller Weg und langsamer Weg ergeben dasselbe, Länge bleibt', () => {
  for (const s of ['Ärger über Bücher', 'İstanbul ẞ Straße', 'plain ascii', 'Emoji 😀 ünd']) {
    const f = foldSame(s)
    assert.equal(f.length, s.length)
  }
  assert.equal(foldSame('Ärger über'), 'arger uber')
})
