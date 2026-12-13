import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clampKeywordsHeight, DEFAULT_DATA, normalizeData, pinsFor, removePath, renamePath, togglePin } from '../src/core/data.ts'

test('normalizeData: Müll wird zum Standard', () => {
  assert.deepEqual(normalizeData(null), DEFAULT_DATA)
  assert.deepEqual(normalizeData('kaputt'), DEFAULT_DATA)
  const d = normalizeData({ drawerRatio: 5, tools: 'x', keywordNames: ['A', 3], keywordColors: { a: 'lila', b: 'blue' } })
  assert.equal(d.drawerRatio, 0.8)
  assert.deepEqual(d.tools, ['connections', 'toc', 'randnotiz'])
  assert.deepEqual(d.keywordNames, ['A'])
  assert.deepEqual(d.keywordColors, { b: 'blue' })
  assert.equal(normalizeData({ drawerRatio: 0.05 }).drawerRatio, 0.2)
})

test('normalizeData: NFD-Pfade und Namen werden NFC, unbekannte Werkzeuge fallen weg', () => {
  const d = normalizeData({
    keywordNames: ['Ängste'],
    keywordPins: { 'Ängste': ['Zettel/Über.md', 5] },
    icons: { 'Ördner': { name: 'book', color: 'blue' }, x: { name: 3 } },
    tools: ['toc', 'dumpy', 'toc'],
  })
  assert.deepEqual(d.keywordNames, ['Ängste'])
  assert.deepEqual(d.keywordPins, { 'Ängste': ['Zettel/Über.md'] })
  assert.deepEqual(d.icons, { 'Ördner': { name: 'book', color: 'blue' } })
  assert.deepEqual(d.tools, ['toc'])
})

test('renamePath: Datei und Ordner-Präfix in Pins und Icons, Nachbarordner bleibt', () => {
  const d = normalizeData({
    keywordPins: { K: ['A/x.md', 'AB/y.md'] },
    icons: { A: { name: 'book' }, 'A/Sub': { name: 'star' }, 'A/x.md': { name: 'file' }, AB: { name: 'tag' } },
  })
  const r = renamePath(d, 'A', 'B')
  assert.deepEqual(r.keywordPins, { K: ['B/x.md', 'AB/y.md'] })
  assert.deepEqual(Object.keys(r.icons).sort(), ['AB', 'B', 'B/Sub', 'B/x.md'])
  const f = renamePath(d, 'A/x.md', 'A/z.md')
  assert.deepEqual(f.keywordPins, { K: ['A/z.md', 'AB/y.md'] })
  assert.ok(f.icons['A/z.md'])
})

test('removePath: entfernt Pins und Icons der Datei bzw. des Ordners', () => {
  const d = normalizeData({ keywordPins: { K: ['A/x.md'] }, icons: { A: { name: 'book' }, 'A/x.md': { name: 'f' } } })
  const r = removePath(d, 'A')
  assert.deepEqual(r.keywordPins, {})
  assert.deepEqual(r.icons, {})
})

test('togglePin und pinsFor: an, aus, Schlüssel ohne Groß/klein, leere Liste fällt weg', () => {
  let d = togglePin(DEFAULT_DATA, 'Ängste', 'a.md')
  d = togglePin(d, 'ängste', 'b.md')
  assert.deepEqual(d.keywordPins, { 'Ängste': ['a.md', 'b.md'] })
  assert.deepEqual(pinsFor(d, 'ÄNGSTE'), ['a.md', 'b.md'])
  d = togglePin(togglePin(d, 'Ängste', 'a.md'), 'Ängste', 'b.md')
  assert.deepEqual(d.keywordPins, {})
  assert.deepEqual(DEFAULT_DATA.keywordPins, {})
})

test('renameKeywordData nimmt Name, Farbe und Pins mit', async () => {
  const { renameKeywordData, normalizeData } = await import('../src/core/data.ts')
  const d = normalizeData({ keywordNames: ['Angst', 'B'], keywordColors: { angst: 'red' }, keywordPins: { Angst: ['a.md'] } })
  const r = renameKeywordData(d, 'ANGST', 'Ängste')
  assert.deepEqual(r.keywordNames, ['Ängste', 'B'])
  assert.deepEqual(r.keywordColors, { 'Ängste': 'red' })
  assert.deepEqual(r.keywordPins, { 'Ängste': ['a.md'] })
})

test('deleteKeywordData entfernt Name, Farbe und Pins', async () => {
  const { deleteKeywordData, normalizeData } = await import('../src/core/data.ts')
  const d = normalizeData({ keywordNames: ['Angst', 'B'], keywordColors: { Angst: 'red', B: 'blue' }, keywordPins: { angst: ['a.md'] } })
  const r = deleteKeywordData(d, 'Angst')
  assert.deepEqual(r.keywordNames, ['B'])
  assert.deepEqual(r.keywordColors, { B: 'blue' })
  assert.deepEqual(r.keywordPins, {})
})

test('rememberSearch: vorn, ohne Doppel (Groß/klein egal), höchstens 10; forgetSearch entfernt', async () => {
  const { rememberSearch, forgetSearch } = await import('../src/core/data.ts')
  let d = normalizeData({ recentSearches: ['alt', 3] })
  assert.deepEqual(d.recentSearches, ['alt'])
  d = rememberSearch(d, '  Neu ')
  d = rememberSearch(d, 'ALT')
  assert.deepEqual(d.recentSearches, ['ALT', 'Neu'])
  for (let i = 0; i < 12; i++) d = rememberSearch(d, `q${i}`)
  assert.equal(d.recentSearches.length, 10)
  assert.equal(d.recentSearches[0], 'q11')
  assert.deepEqual(rememberSearch(d, '   ').recentSearches, d.recentSearches)
  assert.equal(forgetSearch(d, 'q11').recentSearches.includes('q11'), false)
})

test('settings: Standard, Müll wird Standard, Werte werden geprüft', async () => {
  const { DEFAULT_SETTINGS } = await import('../src/core/data.ts')
  assert.deepEqual(normalizeData({}).settings, DEFAULT_SETTINGS)
  assert.deepEqual(normalizeData({ settings: 'x' }).settings, DEFAULT_SETTINGS)
  const s = normalizeData({ settings: {
    widget: false, literatureFolder: ' Bücher/ ', bar: false, saveState: false, toolStyle: 'list', icons: false,
    fuzzy: false, stopwords: false, sentenceWords: 99, rememberSearches: false,
    excludeFolders: ['Archiv/', ' ', 3, 'Daily'], scopes: ['notes', 'quatsch', 'text'],
  } }).settings
  assert.equal(s.literatureFolder, 'Bücher')
  assert.equal(s.sentenceWords, 8)
  assert.deepEqual(s.excludeFolders, ['Archiv', 'Daily'])
  assert.deepEqual(s.scopes, ['notes', 'text'])
  assert.equal(s.toolStyle, 'list')
  assert.equal(s.widget || s.bar || s.saveState || s.icons || s.fuzzy || s.stopwords || s.rememberSearches, false)
  assert.equal(normalizeData({ settings: { sentenceWords: -2.5 } }).settings.sentenceWords, 0)
})

test('isExcluded: Ordner und Unterordner', async () => {
  const { isExcluded } = await import('../src/core/data.ts')
  assert.equal(isExcluded('Archiv/a.md', ['Archiv']), true)
  assert.equal(isExcluded('Archiv', ['Archiv']), true)
  assert.equal(isExcluded('Archive/a.md', ['Archiv']), false)
})

test('settings.standardIcons: Standard an, false bleibt false', () => {
  assert.equal(normalizeData({}).settings.standardIcons, true)
  assert.equal(normalizeData({ settings: { standardIcons: false } }).settings.standardIcons, false)
})

test('Literatur-Einstellungen: Standard und Prüfung', () => {
  const s = normalizeData({}).settings
  assert.equal(s.literature, true)
  assert.equal(s.literatureView, 'shelf')
  assert.equal(s.worksAsPage, true)
  const t = normalizeData({ settings: { literature: false, literatureView: 'list', worksAsPage: false } }).settings
  assert.deepEqual([t.literature, t.literatureView, t.worksAsPage], [false, 'list', false])
  assert.equal(normalizeData({ settings: { literatureView: 'x' } }).settings.literatureView, 'shelf')
})

test('litMemory: Ansicht und Sortierung je Art, Müll fällt weg', () => {
  assert.deepEqual(normalizeData({}).litMemory, {})
  const m = normalizeData({ litMemory: { buch: { view: 'list', sort: 'title' }, x: { view: 'kaputt', sort: 'recent' }, y: 3 } }).litMemory
  assert.deepEqual(m, { buch: { view: 'list', sort: 'title' }, x: { view: 'shelf', sort: 'recent' } })
  assert.equal(normalizeData({ litMemory: { a: { sort: 'unsinn' } } }).litMemory['a']!.sort, 'recent')
})

test('normalizeData: neue Felder mit Standard (vorhandene Daten)', () => {
  const d = normalizeData({})
  assert.equal(d.settings.attachmentsFixed, true)
  assert.equal(d.settings.attachmentFolder, 'Anhänge')
  assert.equal(d.settings.sidebar, true)
  assert.deepEqual(d.attachSort, { key: 'date', desc: true })
  assert.equal(d.attachmentPrev, null)
  assert.deepEqual(d.sidebarPins, ['literature', 'keywords', 'projects', 'attachments'])
})

test('normalizeData: Anhänge-Ordner und Pins werden bereinigt', () => {
  const d = normalizeData({
    settings: { attachmentFolder: ' Dateien/ ' },
    attachSort: { key: 'quatsch', desc: 'ja' },
    attachmentPrev: './',
    sidebarPins: ['graph', 'graph', 'folder:Über', 'unbekannt', 'folder:', 3],
  })
  assert.equal(d.settings.attachmentFolder, 'Dateien')
  assert.deepEqual(d.attachSort, { key: 'date', desc: false })
  assert.equal(d.attachmentPrev, './')
  assert.deepEqual(d.sidebarPins, ['graph', 'folder:Über'])
  assert.deepEqual(normalizeData({ sidebarPins: [] }).sidebarPins, [])
  assert.equal(normalizeData({ settings: { attachmentFolder: '' } }).settings.attachmentFolder, 'Anhänge')
  assert.deepEqual(normalizeData({ attachSort: { key: 'size', desc: true } }).attachSort, { key: 'size', desc: true })
})

test('canvasFolder: Vorgabe Spaces, Eingabe ohne Schrägstriche', () => {
  assert.equal(normalizeData(null).settings.canvasFolder, 'Spaces')
  assert.equal(normalizeData({ settings: { canvasFolder: ' Flächen/ ' } }).settings.canvasFolder, 'Flächen')
  assert.equal(normalizeData({ settings: { canvasFolder: '' } }).settings.canvasFolder, 'Spaces')
})

test('Pin des Projektordners wird zur Projekte-Seite', () => {
  assert.deepEqual(normalizeData({ sidebarPins: ['folder:Projekte', 'keywords'], settings: { projectFolder: 'Projekte' } }).sidebarPins, ['projects', 'keywords'])
  assert.deepEqual(normalizeData({ sidebarPins: ['folder:Arbeit'], settings: { projectFolder: 'Arbeit' } }).sidebarPins, ['projects'])
  assert.deepEqual(normalizeData({ sidebarPins: ['folder:Projekte'], settings: { projectFolder: 'Arbeit' } }).sidebarPins, ['folder:Projekte'])
  assert.deepEqual(normalizeData({ sidebarPins: ['projects', 'folder:Projekte'] }).sidebarPins, ['projects'])
  assert.ok(DEFAULT_DATA.sidebarPins.includes('projects'))
})

test('Projektordner, Eingangsnotiz und Ansichten', () => {
  const s = normalizeData({ settings: { inboxNote: '/Inbox', projectsView: 'kanban', projectView: 'quatsch' } }).settings
  assert.equal(s.inboxNote, 'Inbox.md')
  assert.equal(s.projectFolder, 'Projekte')
  assert.equal(s.projectsView, 'kanban')
  assert.equal(s.projectView, 'list')
  assert.equal(normalizeData({ settings: { inboxNote: '  ' } }).settings.inboxNote, 'Aufgaben.md')
  assert.equal(normalizeData({ settings: { inboxNote: 'Ordner/Eingang.md' } }).settings.inboxNote, 'Ordner/Eingang.md')
})

test('Stichworte in der Seitenleiste eingeklappt: Standard aus, gespeichert bleibt', () => {
  assert.equal(DEFAULT_DATA.settings.keywordsCollapsed, false)
  assert.equal(normalizeData({ settings: { keywordsCollapsed: true } }).settings.keywordsCollapsed, true)
  assert.equal(normalizeData({ settings: { keywordsCollapsed: 'ja' } }).settings.keywordsCollapsed, false)
})

test('Höhe der Stichworte in der Seitenleiste: ganze Pixel zwischen 80 und 1200, sonst automatisch', () => {
  assert.equal(DEFAULT_DATA.settings.keywordsHeight, null)
  assert.equal(normalizeData({ settings: { keywordsHeight: 312.6 } }).settings.keywordsHeight, 313)
  assert.equal(normalizeData({ settings: { keywordsHeight: 20 } }).settings.keywordsHeight, 80)
  assert.equal(normalizeData({ settings: { keywordsHeight: 5000 } }).settings.keywordsHeight, 1200)
  assert.equal(normalizeData({ settings: { keywordsHeight: 'hoch' } }).settings.keywordsHeight, null)
  assert.equal(normalizeData({ settings: { keywordsHeight: Number.NaN } }).settings.keywordsHeight, null)
  assert.equal(clampKeywordsHeight(90, 150), 90)
  assert.equal(clampKeywordsHeight(400, 150), 150)
})

test('normalizeData: folderChoices nur Booleans, Schlüssel NFC', () => {
  assert.deepEqual(normalizeData({}).folderChoices, {})
  const d = normalizeData({ folderChoices: { ['Über'.normalize('NFD')]: false, a: 'ja', b: true } })
  assert.deepEqual(d.folderChoices, { 'Über': false, b: true })
})

test('normalizeData: Inbox-Einstellungen', () => {
  const d = normalizeData({})
  assert.equal(d.settings.inbox, false)
  assert.equal(d.settings.inboxFolder, 'Inbox')
  assert.equal(d.settings.newNotesIn, 'inbox')
  assert.equal(d.settings.newNotesFolder, '')
  assert.equal(d.newFilePrev, null)
  assert.deepEqual(d.inboxTargets, [])
  assert.equal(d.inboxPinAdded, false)
  const e = normalizeData({
    settings: { inboxFolder: '/Eingang/ ', newNotesIn: 'quatsch', newNotesFolder: ' Notizen/' },
    inboxTargets: ['A', 'B', 'C', 'D', 'E', 'F', 3, 'Über'.normalize('NFD')],
    newFilePrev: { location: 'current', folder: '' },
  })
  assert.equal(e.settings.inboxFolder, 'Eingang')
  assert.equal(e.settings.newNotesIn, 'inbox')
  assert.equal(e.settings.newNotesFolder, 'Notizen')
  assert.deepEqual(e.inboxTargets, ['A', 'B', 'C', 'D', 'E'])
  assert.deepEqual(e.newFilePrev, { location: 'current', folder: '' })
  assert.deepEqual(normalizeData({ inboxTargets: ['Über'.normalize('NFD')] }).inboxTargets, ['Über'])
  assert.equal(normalizeData({ newFilePrev: { location: 3 } }).newFilePrev, null)
})

test('normalizeData: jede Notiz nur einmal offen, Standard an', () => {
  assert.equal(normalizeData({}).settings.singleOpen, true)
  assert.equal(normalizeData({ settings: { singleOpen: false } }).settings.singleOpen, false)
})

test('copyKeywordData: neuer Name bekommt Farbe und Pins, der alte bleibt (Umbenennen nur teilweise geglückt)', async () => {
  const { copyKeywordData, normalizeData } = await import('../src/core/data.ts')
  const d = normalizeData({ keywordNames: ['Angst'], keywordColors: { Angst: 'red' }, keywordPins: { Angst: ['a.md'] } })
  const r = copyKeywordData(d, 'Angst', 'Furcht')
  assert.deepEqual(r.keywordNames, ['Furcht', 'Angst'])
  assert.equal(r.keywordColors['Angst'], 'red')
  assert.equal(r.keywordColors['Furcht'], 'red')
  assert.deepEqual(r.keywordPins['Angst'], ['a.md'])
  assert.deepEqual(r.keywordPins['Furcht'], ['a.md'])
})

test('zettelFolder: Vorgabe leer (automatisch), Schrägstriche außen weg', () => {
  assert.equal(normalizeData(null).settings.zettelFolder, '')
  assert.equal(normalizeData({ settings: { zettelFolder: '/Ideen/Zettel/ ' } }).settings.zettelFolder, 'Ideen/Zettel')
  assert.equal(normalizeData({ settings: { zettelFolder: 3 } }).settings.zettelFolder, '')
})

test('neuer Tresor (keine data.json): erst fragen, bis dahin nichts an Obsidian ändern (Oscar, 10.12.)', () => {
  const d = normalizeData(null)
  assert.equal(d.setup, 'ask')
  for (const k of ['attachmentsFixed', 'sidebar', 'singleOpen', 'hideFolders'] as const) assert.equal(d.settings[k], false, k)
})

test('bestehende Daten ohne setup: gilt als eingerichtet, alles bleibt wie bisher an', () => {
  const d = normalizeData({ settings: {} })
  assert.equal(d.setup, 'done')
  for (const k of ['attachmentsFixed', 'sidebar', 'singleOpen', 'hideFolders'] as const) assert.equal(d.settings[k], true, k)
  assert.equal(normalizeData({ setup: 'ask', settings: { sidebar: false } }).setup, 'ask')
})

test('applySetup: übernimmt die Wahl beim ersten Start und merkt sich, dass gefragt wurde', async () => {
  const { applySetup } = await import('../src/core/data.ts')
  const d = applySetup(normalizeData(null), { attachmentsFixed: true, sidebar: false, singleOpen: true, hideFolders: false })
  assert.equal(d.setup, 'done')
  assert.equal(d.settings.attachmentsFixed, true)
  assert.equal(d.settings.sidebar, false)
  assert.equal(d.settings.singleOpen, true)
  assert.equal(d.settings.hideFolders, false)
  assert.equal(normalizeData(JSON.parse(JSON.stringify(d))).setup, 'done')
})

test('Ordner-Einstellungen ohne führenden und abschließenden Schrägstrich', () => {
  const s = normalizeData({ settings: { literatureFolder: '/Bücher/', attachmentFolder: '//Dateien', canvasFolder: '/Spaces/', projectFolder: ' /Arbeit/ ' } }).settings
  assert.equal(s.literatureFolder, 'Bücher')
  assert.equal(s.attachmentFolder, 'Dateien')
  assert.equal(s.canvasFolder, 'Spaces')
  assert.equal(s.projectFolder, 'Arbeit')
})

test('renameSettings: Ordner- und Notiz-Einstellungen folgen dem Umbenennen', async () => {
  const { renameSettings } = await import('../src/core/data.ts')
  const d = normalizeData({ settings: { literatureFolder: 'Lit', attachmentFolder: 'Ablage/Anhänge', projectFolder: 'Projekte', inboxFolder: 'Inbox',
    inboxNote: 'Projekte/Aufgaben.md', zettelFolder: 'Zettel', newNotesFolder: 'Neu', canvasFolder: 'Spaces', excludeFolders: ['Ablage', 'X'] } })
  const a = renameSettings(d, 'Ablage', 'Archiv').settings
  assert.equal(a.attachmentFolder, 'Archiv/Anhänge')
  assert.deepEqual(a.excludeFolders, ['Archiv', 'X'])
  const b = renameSettings(d, 'Projekte', 'Arbeit').settings
  assert.equal(b.projectFolder, 'Arbeit')
  assert.equal(b.inboxNote, 'Arbeit/Aufgaben.md')
  assert.equal(renameSettings(d, 'Lit', 'Literatur').settings.literatureFolder, 'Literatur')
  assert.equal(renameSettings(d, 'Projekte/Aufgaben.md', 'Projekte/Todo.md').settings.inboxNote, 'Projekte/Todo.md')
  assert.equal(renameSettings(d, 'Litera', 'Y').settings.literatureFolder, 'Lit')
  assert.equal(renameSettings(d, 'Nichts', 'Y'), d)
})

test('excludeFolders ohne führenden Schrägstrich (wie die anderen Ordner)', () => {
  assert.deepEqual(normalizeData({ settings: { excludeFolders: ['/Archiv/', 'X'] } }).settings.excludeFolders, ['Archiv', 'X'])
})
