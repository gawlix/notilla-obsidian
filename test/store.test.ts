import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Store } from '../src/services/store.ts'
import { normalizeData } from '../src/core/data.ts'

test('update speichert keinen leeren Stand, wenn data.json gerade fehlt (iCloud lädt noch)', async () => {
  let file: unknown = { keywordNames: ['A'], icons: { 'x.md': { name: 'star' } } }
  const plugin = { loadData: async () => file, saveData: async (d: unknown) => { file = d } }
  const store = new Store(plugin as never)
  await store.load()
  file = null
  await store.update((d) => ({ ...d, drawerRatio: 0.5 }))
  const saved = normalizeData(file)
  assert.deepEqual(saved.keywordNames, ['A'])
  assert.equal(saved.icons['x.md']?.name, 'star')
  assert.equal(saved.drawerRatio, 0.5)
})

test('update prüft auch die geänderten Werte (Einstellungen aus dem Textfeld)', async () => {
  let file: unknown = {}
  const store = new Store({ loadData: async () => file, saveData: async (d: unknown) => { file = d } } as never)
  await store.load()
  await store.update((d) => ({ ...d, settings: { ...d.settings, excludeFolders: ['Archiv/', '', ' '], literatureFolder: ' Bücher/ ' } }))
  assert.deepEqual(store.data.settings.excludeFolders, ['Archiv'])
  assert.equal(store.data.settings.literatureFolder, 'Bücher')
})

test('load wirft nicht, wenn data.json kaputt ist (halb synchronisiert), und bleibt beim bekannten Stand', async () => {
  let fail = false
  const plugin = { loadData: async () => { if (fail) throw new SyntaxError('Unexpected end of JSON input'); return { keywordNames: ['A'] } }, saveData: async () => {} }
  const store = new Store(plugin as never)
  await store.load()
  fail = true
  await store.load()
  assert.deepEqual(store.data.keywordNames, ['A'])
  await store.onExternal()
  assert.deepEqual(store.data.keywordNames, ['A'])
})

test('update schreibt auf den bekannten Stand, wenn data.json gerade nicht lesbar ist', async () => {
  let file: unknown = { keywordNames: ['A'] }
  let fail = false
  const plugin = { loadData: async () => { if (fail) throw new SyntaxError('bad json'); return file }, saveData: async (d: unknown) => { file = d } }
  const store = new Store(plugin as never)
  await store.load()
  fail = true
  await store.update((d) => ({ ...d, drawerRatio: 0.4 }))
  assert.deepEqual(normalizeData(file).keywordNames, ['A'])
  assert.equal(normalizeData(file).drawerRatio, 0.4)
})

test('ein leeres Objekt aus iCloud überschreibt die bekannten Daten nicht', async () => {
  let file: unknown = { keywordNames: ['A'], keywordColors: { A: 'blau' } }
  const plugin = { loadData: async () => file, saveData: async (d: unknown) => { file = d } }
  const store = new Store(plugin as never)
  await store.load()
  file = {}
  await store.onExternal()
  assert.deepEqual(store.data.keywordNames, ['A'])
  await store.update((d) => ({ ...d, drawerRatio: 0.3 }))
  assert.deepEqual(normalizeData(file).keywordNames, ['A'])
})

test('neuer Tresor: vor der Antwort wird nichts gespeichert (data.json kann per iCloud noch kommen)', async () => {
  let file: unknown = null
  let writes = 0
  const store = new Store({ loadData: async () => file, saveData: async (d: unknown) => { file = d; writes++ } } as never)
  await store.load()
  await store.update((d) => ({ ...d, widgetPlaced: true }))
  assert.equal(writes, 0)
  assert.equal(store.data.widgetPlaced, true)
})

test('finishSetup speichert die Antwort samt der Änderungen davor', async () => {
  let file: unknown = null
  const store = new Store({ loadData: async () => file, saveData: async (d: unknown) => { file = d } } as never)
  await store.load()
  await store.update((d) => ({ ...d, keywordNames: ['A'] }))
  const applied = await store.finishSetup({ attachmentsFixed: true, sidebar: true, hideFolders: false, singleOpen: true })
  assert.equal(applied, true)
  const saved = normalizeData(file)
  assert.equal(saved.setup, 'done')
  assert.deepEqual(saved.keywordNames, ['A'])
  assert.equal(saved.settings.sidebar, true)
  assert.equal(saved.settings.hideFolders, false)
})

test('finishSetup: ist data.json inzwischen da, gilt sie und die Antwort überschreibt nichts', async () => {
  let file: unknown = null
  let writes = 0
  const store = new Store({ loadData: async () => file, saveData: async (d: unknown) => { file = d; writes++ } } as never)
  await store.load()
  file = { keywordNames: ['Echt'], settings: { sidebar: false } }
  const applied = await store.finishSetup({ attachmentsFixed: true, sidebar: true, hideFolders: true, singleOpen: true })
  assert.equal(applied, false)
  assert.equal(writes, 0)
  assert.deepEqual(store.data.keywordNames, ['Echt'])
  assert.equal(store.data.settings.sidebar, false)
  assert.equal(store.data.setup, 'done')
})

test('unbekannte Felder in data.json bleiben beim Speichern erhalten (neuere Version auf dem anderen Gerät)', async () => {
  let file: unknown = { keywordNames: ['A'], zukunft: { x: 1 }, settings: { sidebar: true, neueEinstellung: 'ja' } }
  const store = new Store({ loadData: async () => file, saveData: async (d: unknown) => { file = d } } as never)
  await store.load()
  await store.update((d) => ({ ...d, drawerRatio: 0.5 }))
  const raw = file as Record<string, unknown>
  assert.deepEqual(raw['zukunft'], { x: 1 })
  assert.equal((raw['settings'] as Record<string, unknown>)['neueEinstellung'], 'ja')
  assert.equal(raw['drawerRatio'], 0.5)
})

test('update meldet einen Speicherfehler, statt ihn zu verschlucken', async () => {
  const errors: unknown[] = []
  const store = new Store({ loadData: async () => ({ keywordNames: [] }), saveData: async () => { throw new Error('voll') } } as never,
    (e) => errors.push(e))
  await store.load()
  await store.update((d) => ({ ...d, drawerRatio: 0.5 }))
  assert.equal(errors.length, 1)
  await store.update((d) => ({ ...d, drawerRatio: 0.6 }))
  assert.equal(errors.length, 2)
})
