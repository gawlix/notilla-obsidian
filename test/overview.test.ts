import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tileInfo } from '../src/core/overview.ts'

const mt: Record<string, number> = { 'a.md': 10, 'Ordner/b.md': 30, 'c.md': 20, 'Literatur/w.md': 99 }
const mtime = (p: string) => mt[p] ?? 0

test('tileInfo zählt Werke getrennt und nimmt die zwei neuesten Notizen ohne Werke', () => {
  const t = tileInfo({ id: 'x', name: 'X', paths: ['Literatur/w.md', 'Ordner/b.md', 'a.md', 'c.md'] }, mtime)
  assert.equal(t.notes, 3)
  assert.equal(t.works, 1)
  assert.deepEqual(t.recent, [{ path: 'Ordner/b.md', title: 'b' }, { path: 'c.md', title: 'c' }])
  assert.equal(t.last, 99)
})

test('tileInfo ohne Notiz: last ist null', () => {
  const t = tileInfo({ id: 'x', name: 'X', paths: [] }, mtime)
  assert.deepEqual(t, { notes: 0, works: 0, recent: [], last: null })
})

test('newFromQuery: nur wenn es den Namen noch nicht gibt, getrimmt und NFC', async () => {
  const { newFromQuery } = await import('../src/core/overview.ts')
  const all = [{ id: 'ängste', name: 'Ängste', paths: [] }]
  assert.equal(newFromQuery('  Mut ', all), 'Mut')
  assert.equal(newFromQuery('ÄNGSTE', all), null)
  assert.equal(newFromQuery('Ängste', all), null)
  assert.equal(newFromQuery('   ', all), null)
  assert.equal(newFromQuery('[[Mut]]', all), 'Mut')
})
