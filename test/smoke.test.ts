import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setKeywordsChange } from '../src/vendor/props.ts'

test('props.ts aus Notilla ist importierbar und schreibt eine Schlagwort-Liste', () => {
  assert.deepEqual(setKeywordsChange('', ['A']), { from: 0, to: 0, insert: '---\nschlagwörter:\n  - A\n---\n' })
})
