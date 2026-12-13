import assert from 'node:assert/strict'
import { test } from 'node:test'
import { allowedErrors, distance, fold, foldText, tokenize, Vocabulary } from '../src/core/search/text.ts'

test('tokenize faltet Akzente und Groß/klein und trennt an Nicht-Buchstaben', () => {
  assert.deepEqual(tokenize('Bücher über §15 EStG'), ['bucher', 'uber', '15', 'estg'])
})

test('NFD-Eingabe ergibt dieselben Wörter wie NFC', () => {
  assert.deepEqual(tokenize('Bücher'), tokenize('Bücher'))
})

test('ß bleibt ß', () => {
  assert.equal(fold('Straße'), 'straße')
  assert.deepEqual(tokenize('Straße'), ['straße'])
})

test('foldText zieht Leerraum zusammen', () => {
  assert.equal(foldText('  Rand\n  Notiz\tÄrger '), 'rand notiz arger')
})

test('Sonderzeichen allein ergeben keine Wörter', () => {
  assert.deepEqual(tokenize('§§ -- !!'), [])
})

test('distance und allowedErrors wie Notilla', () => {
  assert.equal(distance('kitten', 'sitting'), 3)
  assert.equal(allowedErrors(3), 0)
  assert.equal(allowedErrors(4), 1)
  assert.equal(allowedErrors(8), 2)
})

test('similar findet Wörter mit Tippfehlern am Wortanfang', () => {
  const v = new Vocabulary(['schlagwort', 'schlag', 'wort', 'schlagworte'])
  assert.deepEqual(v.similar('schlagwrt'), ['schlagwort', 'schlagworte'])
})

test('similar lässt Wörter weg, die ohnehin mit dem Begriff anfangen', () => {
  const v = new Vocabulary(['notiz', 'notizen', 'netiz'])
  assert.deepEqual(v.similar('notiz'), ['netiz'])
})

test('kurze Begriffe haben keinen Tippfehler-Ersatz', () => {
  assert.deepEqual(new Vocabulary(['abc', 'abd']).similar('abx'), [])
})

test('hasWordStartingWith', () => {
  const v = new Vocabulary(['estg', 'ustg'])
  assert.equal(v.hasWordStartingWith('est'), true)
  assert.equal(v.hasWordStartingWith('xst'), false)
})
