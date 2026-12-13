import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  attachmentLook, filterRows, formatDate, formatSize, isAttachment, sortRows, trashToSystem, usersOf, type AttachmentRow,
} from '../src/core/attachments.ts'

const row = (name: string, mtime: number, size: number, usedIn: string[] = []): AttachmentRow => {
  const dot = name.lastIndexOf('.')
  return { path: 'Anhänge/' + name, name, ext: dot > 0 ? name.slice(dot + 1) : '', mtime, size, usedIn }
}

test('isAttachment', () => {
  assert.equal(isAttachment('Anhänge/a.pdf', 'pdf', []), true)
  assert.equal(isAttachment('Notizen/a.md', 'md', []), false)
  assert.equal(isAttachment('Literatur.base', 'base', []), false)
  assert.equal(isAttachment('x.CANVAS', 'CANVAS', []), false)
  assert.equal(isAttachment('.obsidian/plugins/x.js', 'js', []), false)
  assert.equal(isAttachment('Archiv/a.png', 'png', ['Archiv']), false)
  assert.equal(isAttachment('Archiv2/a.png', 'png', ['Archiv']), true)
})

test('attachmentLook: Art, Farbe, große Endung', () => {
  assert.deepEqual(attachmentLook('Vertrag.pdf'), { icon: 'file-pdf', color: '#E5484D', kind: 'PDF' })
  assert.deepEqual(attachmentLook('Foto.JPG'), { icon: 'file-image', color: '#3B82F6', kind: 'Bild (JPG)' })
  assert.deepEqual(attachmentLook('Plan.xlsx'), { icon: 'file-csv', color: '#22A06B', kind: 'XLSX-Datei' })
  assert.deepEqual(attachmentLook('Brief.docx'), { icon: 'file-doc', color: '#6D7CFF', kind: 'DOCX-Datei' })
  assert.deepEqual(attachmentLook('Lied.mp3'), { icon: 'file-audio', color: null, kind: 'MP3-Datei' })
  assert.deepEqual(attachmentLook('LIESMICH'), { icon: 'file', color: null, kind: 'Datei' })
})

test('formatSize und formatDate', () => {
  assert.equal(formatSize(0), '0 B')
  assert.equal(formatSize(980), '980 B')
  assert.equal(formatSize(1234), '1,2 KB')
  assert.equal(formatSize(3_400_000), '3,4 MB')
  assert.equal(formatSize(2_500_000_000), '2,5 GB')
  assert.equal(formatDate(new Date(2026, 11, 9, 14).getTime()), '09.12.2026')
})

test('filterRows: NFD und Groß/klein', () => {
  const rows = [row('Übung.pdf', 1, 1), row('Foto.png', 2, 2)]
  assert.deepEqual(filterRows(rows, 'übung').map((r) => r.name), ['Übung.pdf'])
  assert.deepEqual(filterRows(rows, '  ').length, 2)
  assert.deepEqual(filterRows(rows, 'PNG').map((r) => r.name), ['Foto.png'])
})

test('sortRows: jede Spalte, beide Richtungen, Gleichstand nach Name', () => {
  const rows = [row('b.png', 2, 30, ['x']), row('a.pdf', 2, 10), row('c.docx', 1, 20, ['x', 'y'])]
  const names = (key: 'date' | 'name' | 'kind' | 'size' | 'used', desc: boolean) => sortRows(rows, { key, desc }).map((r) => r.name)
  assert.deepEqual(names('date', true), ['a.pdf', 'b.png', 'c.docx'])
  assert.deepEqual(names('date', false), ['c.docx', 'a.pdf', 'b.png'])
  assert.deepEqual(names('name', false), ['a.pdf', 'b.png', 'c.docx'])
  assert.deepEqual(names('name', true), ['c.docx', 'b.png', 'a.pdf'])
  assert.deepEqual(names('size', false), ['a.pdf', 'c.docx', 'b.png'])
  assert.deepEqual(names('used', true), ['c.docx', 'b.png', 'a.pdf'])
  assert.deepEqual(names('kind', false), ['b.png', 'c.docx', 'a.pdf'])
  assert.notEqual(sortRows(rows, { key: 'name', desc: false }), rows)
})

test('usersOf: Links plus Cover, ohne Doppel', async () => {
  const links = { 'A.md': { 'Anhänge/x.png': 1 }, 'B.md': { 'y.png': 1 } }
  const { backlinkIndex } = await import('../src/core/attachments.ts')
  const ix = backlinkIndex(links)
  assert.deepEqual(usersOf(ix, 'Anhänge/x.png', ['Literatur/Buch.md', 'A.md']), ['A.md', 'Literatur/Buch.md'])
  assert.deepEqual(usersOf(ix, 'z.png', []), [])
})

test('trashToSystem', () => {
  assert.equal(trashToSystem('local'), false)
  assert.equal(trashToSystem('system'), true)
  assert.equal(trashToSystem('none'), true)
  assert.equal(trashToSystem(undefined), true)
})

test('backlinkIndex + usersOf: Rückwärtsverzeichnis einmal, Nutzer je Anhang', async () => {
  const { backlinkIndex } = await import('../src/core/attachments.ts')
  const links = { 'A.md': { 'Anhänge/x.png': 1, 'y.png': 2 }, 'B.md': { 'y.png': 1 } }
  const ix = backlinkIndex(links)
  assert.deepEqual(usersOf(ix, 'y.png', []), ['A.md', 'B.md'])
  assert.deepEqual(usersOf(ix, 'Anhänge/x.png', ['Literatur/Buch.md']), ['A.md', 'Literatur/Buch.md'])
})

test('coverUsers: Cover über die Link-Auflösung, je Pfad (NFD, Groß/klein, zwei gleiche Namen)', async () => {
  const { coverUsers } = await import('../src/core/attachments.ts')
  const files: Record<string, string> = { 'übung.jpg': 'Anhänge/Übung.jpg', 'foto.jpg': 'Cover/Foto.JPG' }
  const resolve = (cover: string) => files[cover.normalize('NFD').toLowerCase()] ?? null
  const map = coverUsers([
    { path: 'Literatur/A.md', cover: 'Übung.jpg' },
    { path: 'Literatur/B.md', cover: 'foto.jpg' },
    { path: 'Literatur/C.md', cover: '' },
    { path: 'Literatur/D.md', cover: 'fehlt.png' },
  ], resolve)
  assert.deepEqual(map.get('Anhänge/Übung.jpg'), ['Literatur/A.md'])
  assert.deepEqual(map.get('Cover/Foto.JPG'), ['Literatur/B.md'])
  assert.equal(map.size, 2)
})

test('previewKind: Bild, PDF oder keine Vorschau', async () => {
  const { previewKind } = await import('../src/core/attachments.ts')
  assert.equal(previewKind('foto.JPG'), 'image')
  assert.equal(previewKind('skizze.svg'), 'image')
  assert.equal(previewKind('buch.pdf'), 'pdf')
  assert.equal(previewKind('tabelle.csv'), 'none')
  assert.equal(previewKind('ohne'), 'none')
})

test('formatDateTime: langes Datum mit Uhrzeit', async () => {
  const { formatDateTime } = await import('../src/core/attachments.ts')
  assert.equal(formatDateTime(new Date(2026, 11, 9, 14, 5).getTime()), '9. Dezember 2026, 14:05')
})

test('usedInShown: höchstens 8, Rest gezählt', async () => {
  const { usedInShown } = await import('../src/core/attachments.ts')
  const ten = Array.from({ length: 10 }, (_, i) => `n${i}.md`)
  assert.deepEqual(usedInShown(ten), { shown: ten.slice(0, 8), more: 2 })
  assert.deepEqual(usedInShown(['a.md']), { shown: ['a.md'], more: 0 })
})

test('renameTarget: gleicher Ordner, Endung bleibt, Unsinn wird abgelehnt', async () => {
  const { renameTarget } = await import('../src/core/attachments.ts')
  assert.equal(renameTarget('Anhänge/alt.pdf', 'neu.pdf'), 'Anhänge/neu.pdf')
  assert.equal(renameTarget('Anhänge/alt.pdf', ' neu '), 'Anhänge/neu.pdf')
  assert.equal(renameTarget('alt.png', 'bild.png'), 'bild.png')
  assert.equal(renameTarget('Anhänge/alt.pdf', 'alt.pdf'), null)
  assert.equal(renameTarget('Anhänge/alt.pdf', ''), null)
  assert.equal(renameTarget('Anhänge/alt.pdf', 'a/b.pdf'), null)
  assert.equal(renameTarget('Anhänge/alt.pdf', '.versteckt'), null)
  assert.equal(renameTarget('Anhänge/alt.pdf', 'x:y.pdf'), null)
})

test('renameTarget: Punkt im Namen ist keine Endung, Endung bleibt immer', async () => {
  const { renameTarget } = await import('../src/core/attachments.ts')
  assert.equal(renameTarget('Anhänge/x.pdf', 'Bericht v1.2'), 'Anhänge/Bericht v1.2.pdf')
  assert.equal(renameTarget('Anhänge/x.pdf', 'foo.'), 'Anhänge/foo.pdf')
  assert.equal(renameTarget('Anhänge/x.pdf', 'neu.PDF'), 'Anhänge/neu.PDF')
})
