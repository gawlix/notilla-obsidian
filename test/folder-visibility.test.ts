import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SETTINGS } from '../src/core/data.ts'
import { hiddenRoots, hideCss, isVisible, pinTreeFolder, renameChoice, specialFolders } from '../src/core/folder-visibility.ts'

const LIT = [{ path: 'Literatur', label: 'Literatur' }]

test('isVisible: Symbol-Ordner aus, eigene Wahl gewinnt, sonst an', () => {
  assert.equal(isVisible('Literatur', {}, LIT), false)
  assert.equal(isVisible('Literatur', { Literatur: true }, LIT), true)
  assert.equal(isVisible('Notizen', {}, []), true)
  assert.equal(isVisible('Notizen', { Notizen: false }, []), false)
})

test('isVisible: NFD-Pfad gilt wie NFC', () => {
  const nfd = 'Über'.normalize('NFD')
  assert.equal(isVisible(nfd, { 'Über': false }, []), false)
  assert.equal(isVisible('Über', {}, [{ path: nfd, label: 'X' }]), false)
})

test('hiddenRoots: Unterordner eines ausgeblendeten Ordners zählen nicht extra', () => {
  assert.deepEqual(hiddenRoots(['A', 'A/B', 'C'], { A: false }, []), ['A'])
  assert.deepEqual(hiddenRoots(['A', 'A/B'], { 'A/B': false }, []), ['A/B'])
  assert.deepEqual(hiddenRoots(['A', 'A/B'], { A: false, 'A/B': true }, []), ['A'])
  assert.deepEqual(hiddenRoots(['Literatur', 'Z'], {}, LIT), ['Literatur'])
})

test('renameChoice: Wahl wandert mit, auch für Unterordner', () => {
  assert.deepEqual(renameChoice({ A: false, 'A/B': true, AB: true, C: true }, 'A', 'X'), { X: false, 'X/B': true, AB: true, C: true })
})

test('hideCss: Anführungszeichen und Backslash brechen die Regel nicht', () => {
  const css = hideCss(['a"b\\c'])
  assert.ok(css.includes('data-path="a\\"b\\\\c"'))
  assert.ok(css.includes('display: none'))
  assert.equal(hideCss([]), '')
})

test('specialFolders: nur eingeschaltete Seiten, Tagesnotizen wenn eingestellt', () => {
  const s = { ...DEFAULT_SETTINGS, literature: false }
  const paths = specialFolders(s, '').map((f) => f.path)
  assert.ok(!paths.includes(DEFAULT_SETTINGS.literatureFolder))
  assert.ok(paths.includes(DEFAULT_SETTINGS.projectFolder))
  assert.ok(paths.includes(DEFAULT_SETTINGS.canvasFolder))
  assert.ok(paths.includes(DEFAULT_SETTINGS.attachmentFolder))
  const withDaily = specialFolders({ ...DEFAULT_SETTINGS, literature: true }, 'Daily/')
  assert.ok(withDaily.some((f) => f.path === 'Daily' && f.label === 'Tagesnotizen'))
  assert.ok(withDaily.some((f) => f.path === DEFAULT_SETTINGS.literatureFolder))
})

test('pinTreeFolder: Pins mit eigenem Ordner', () => {
  const s = { ...DEFAULT_SETTINGS }
  assert.equal(pinTreeFolder('projects', s), s.projectFolder)
  assert.equal(pinTreeFolder('canvas', s), s.canvasFolder)
  assert.equal(pinTreeFolder('attachments', s), s.attachmentFolder)
  assert.equal(pinTreeFolder('literature', s), s.literatureFolder)
  assert.equal(pinTreeFolder('folder:A/B', s), 'A/B')
  assert.equal(pinTreeFolder('keywords', s), null)
})

test('hiddenRoots: gibt den echten Pfad zurück, auch wenn er NFD ist', () => {
  const nfd = 'Anhänge'.normalize('NFD')
  assert.deepEqual(hiddenRoots([nfd, nfd + '/Bilder'], { 'Anhänge': false }, []), [nfd])
})

test('specialFolders: Inbox nur, wenn sie an ist', () => {
  assert.ok(!specialFolders(DEFAULT_SETTINGS, '').some((f) => f.label === 'Inbox'))
  assert.ok(specialFolders({ ...DEFAULT_SETTINGS, inbox: true }, '').some((f) => f.path === 'Inbox' && f.label === 'Inbox'))
  assert.equal(pinTreeFolder('inbox', DEFAULT_SETTINGS), 'Inbox')
})

test('specialFolders: Ausblenden aus heißt keine Ordner von selbst ausblenden', () => {
  assert.deepEqual(specialFolders({ ...DEFAULT_SETTINGS, hideFolders: false }, 'Daily'), [])
})
