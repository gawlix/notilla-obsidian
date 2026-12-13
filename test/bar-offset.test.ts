import { test } from 'node:test'
import assert from 'node:assert/strict'
import { navbarOverlap } from '../src/core/bar-offset.ts'

test('navbarOverlap: so weit ragt die schwebende Leiste über den Inhalt', () => {
  // Inhalt reicht bis 844, schwebende Leiste beginnt bei 770: 74 px verdeckt
  assert.equal(navbarOverlap(844, { top: 770, height: 60 }), 74)
})

test('navbarOverlap: keine oder unsichtbare Leiste, oder Leiste unter dem Inhalt: 0', () => {
  assert.equal(navbarOverlap(844, null), 0)
  assert.equal(navbarOverlap(844, { top: 770, height: 0 }), 0)
  assert.equal(navbarOverlap(700, { top: 770, height: 60 }), 0)
})

test('navbarOverlap: ganze Pixel, aufgerundet', () => {
  assert.equal(navbarOverlap(844.4, { top: 770.9, height: 60 }), 74)
})
