// Suchspeicher je Gerät: Text jeder Notiz in IndexedDB (nicht im Tresor, nicht in iCloud), Wortverzeichnis im Speicher.
// Aufbau in Häppchen nach dem Start; später nur geänderte Dateien neu lesen.
import { TFile, TFolder, Vault, type App, type TAbstractFile } from 'obsidian'
import { foldSame, phraseMatcher, plainText } from '../core/search/excerpt.ts'
import { SearchIndex } from '../core/search/search-index.ts'
import { tokenize } from '../core/search/text.ts'
import { taskLines, type NoteTask } from '../core/search/tasks.ts'
import type NotillaPlugin from '../main.ts'

interface Stored { path: string; mtime: number; title: string; plain: string; tasks: NoteTask[] }
interface Rec extends Stored { folded: string }

const STORE = 'files'
const CHUNK = 50
const sleep = () => new Promise<void>((r) => window.setTimeout(r, 0))

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error) })
}

export class SearchStore {
  readonly index = new SearchIndex()
  private recs = new Map<string, Rec>()
  private db: IDBDatabase | null = null
  private pending = new Map<string, number>()
  private listeners = new Set<() => void>()
  private done = 0
  private total = 0
  ready = false
  /** Dauer des Aufbaus in ms (Testbefehl). */
  buildMs = 0
  private readonly plugin: NotillaPlugin
  private stopped = false
  /** Jeder Aufbau bekommt eine Nummer; ein neuerer (Neu aufbauen) lässt den älteren ohne Wirkung enden. */
  private gen = 0

  constructor(plugin: NotillaPlugin) {
    this.plugin = plugin
  }

  private get app(): App { return this.plugin.app }

  start(): void {
    const p = this.plugin
    // Beim Laden meldet Obsidian jede vorhandene Datei als „create“: erst danach zuhören, sonst würde bei jedem Start
    // jede Notiz neu gelesen und der Zwischenspeicher wäre umsonst
    p.app.workspace.onLayoutReady(() => {
      void this.build()
      p.registerEvent(p.app.vault.on('create', (f) => this.queue(f)))
    })
    p.registerEvent(p.app.vault.on('modify', (f) => this.queue(f)))
    p.registerEvent(p.app.vault.on('delete', (f) => this.dropTree(f.path)))
    p.registerEvent(p.app.vault.on('rename', (f, old) => {
      this.dropTree(old)
      if (f instanceof TFolder) Vault.recurseChildren(f, (c) => this.queue(c))
      else this.queue(f)
    }))
    p.register(() => {
      this.stopped = true
      for (const t of this.pending.values()) window.clearTimeout(t)
      this.db?.close()
    })
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private emit(): void { for (const cb of this.listeners) cb() }

  progress(): { done: number; total: number } { return { done: this.done, total: this.total } }

  record(path: string): { title: string; plain: string; mtime: number } | undefined { return this.recs.get(path) }

  /** „Im Text“: Pfade, deren Text die Zeichenfolge enthält, neueste zuerst. */
  textHits(query: string): string[] {
    const q = foldSame(query.normalize('NFC').trim().split(/\s+/u).join(' '))
    if (q === '') return []
    return [...this.recs.values()].filter((r) => r.folded.includes(q)).sort((a, b) => b.mtime - a.mtime).map((r) => r.path)
  }

  /** Notizen mit genau dieser Wortfolge: erst im Titel, dann im Text, je neueste zuerst. */
  phraseHits(query: string, limit = 40): string[] {
    const re = phraseMatcher(query)
    if (!re) return []
    // Vorprüfung: das längste Wort muss vorkommen (schnelles indexOf statt Regex über alle Texte)
    const longest = tokenize(query).reduce((a, b) => (b.length > a.length ? b : a), '')
    const all = [...this.recs.values()].sort((a, b) => b.mtime - a.mtime)
    const inTitle = all.filter((r) => re.test(foldSame(r.title)))
    const seen = new Set(inTitle.map((r) => r.path))
    const inText = all.filter((r) => !seen.has(r.path) && r.folded.includes(longest) && re.test(r.folded))
    return [...inTitle, ...inText].slice(0, limit).map((r) => r.path)
  }

  tasks(): { path: string; line: number; text: string; done: boolean }[] {
    const out: { path: string; line: number; text: string; done: boolean }[] = []
    for (const r of [...this.recs.values()].sort((a, b) => b.mtime - a.mtime)) for (const t of r.tasks) out.push({ path: r.path, ...t })
    return out
  }

  /** Alles verwerfen und neu lesen (Einstellungen → „Neu aufbauen“). */
  async rebuild(): Promise<void> {
    this.gen++
    if (this.db) {
      try {
        const tx = this.db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).clear()
        await new Promise<void>((ok, fail) => { tx.oncomplete = () => ok(); tx.onerror = () => fail(tx.error) })
      } catch (e) { console.warn('Notilla: Suchspeicher nicht leerbar', e) }
      this.db.close()
      this.db = null
    }
    for (const p of [...this.recs.keys()]) this.index.remove(p)
    this.recs.clear()
    this.ready = false
    this.emit()
    await this.build()
  }

  private async open(): Promise<IDBDatabase | null> {
    try {
      const id = (this.app as unknown as { appId?: string }).appId ?? this.app.vault.getName()
      const r = indexedDB.open(`notilla-suche-${id}`, 1)
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'path' }) }
      return await req(r)
    } catch (e) {
      console.warn('Notilla: Suchspeicher nicht verfügbar, Suche nur im Speicher', e)
      return null
    }
  }

  private async build(): Promise<void> {
    const gen = ++this.gen
    const live = () => gen === this.gen && !this.stopped
    const started = performance.now()
    const db = await this.open()
    if (!live()) { db?.close(); return }
    this.db = db
    const stored = new Map<string, Stored>()
    if (this.db) {
      try {
        for (const s of await req(this.db.transaction(STORE).objectStore(STORE).getAll()) as Stored[]) stored.set(s.path, s)
      } catch (e) { console.warn('Notilla: Suchspeicher nicht lesbar', e) }
    }
    const files = this.app.vault.getMarkdownFiles()
    this.total = files.length
    this.done = 0
    const present = new Set(files.map((f) => f.path))
    for (let i = 0; i < files.length; i += CHUNK) {
      if (!live()) return
      const fresh: Stored[] = []
      await Promise.all(files.slice(i, i + CHUNK).map(async (f) => {
        // Eine unlesbare Datei (iCloud lädt noch, gerade gelöscht) überspringen statt den ganzen Aufbau abzubrechen
        try {
          const old = stored.get(f.path)
          const s = old && old.mtime === f.stat.mtime && old.title === f.basename ? old : await this.read(f)
          if (!live() || !this.app.vault.getFileByPath(s.path)) return
          if (s !== old) fresh.push(s)
          this.put(s)
        } catch (e) {
          console.warn('Notilla: Notiz für die Suche nicht lesbar', f.path, e)
        }
      }))
      if (!live()) return
      this.done = Math.min(files.length, i + CHUNK)
      void this.save(fresh, [])
      this.emit()
      await sleep()
    }
    void this.save([], [...stored.keys()].filter((p) => !present.has(p)))
    this.ready = true
    this.buildMs = performance.now() - started
    this.emit()
  }

  private async read(f: TFile): Promise<Stored> {
    // Zeit und Name vor dem Lesen: ändert sich die Datei währenddessen, gilt der Eintrag als alt und wird neu gelesen
    const mtime = f.stat.mtime, path = f.path, title = f.basename
    const doc = await this.app.vault.cachedRead(f)
    return { path, mtime, title, plain: plainText(doc), tasks: taskLines(doc) }
  }

  private put(s: Stored): void {
    this.recs.set(s.path, { ...s, folded: foldSame(s.plain) })
    this.index.add(s.path, s.title, s.plain)
  }

  private async save(put: Stored[], del: string[]): Promise<void> {
    if (!this.db || (put.length === 0 && del.length === 0) || this.stopped) return
    try {
      const tx = this.db.transaction(STORE, 'readwrite')
      const st = tx.objectStore(STORE)
      for (const s of put) st.put(s)
      for (const p of del) st.delete(p)
      await new Promise<void>((ok, fail) => { tx.oncomplete = () => ok(); tx.onerror = () => fail(tx.error) })
    } catch (e) { console.warn('Notilla: Suchspeicher nicht schreibbar', e) }
  }

  /** Geänderte Datei nach kurzer Pause neu lesen (beim Tippen nicht bei jeder Taste). */
  private queue(f: TAbstractFile): void {
    if (!(f instanceof TFile) || f.extension !== 'md') return
    window.clearTimeout(this.pending.get(f.path))
    this.pending.set(f.path, window.setTimeout(() => {
      this.pending.delete(f.path)
      const file = this.app.vault.getFileByPath(f.path)
      if (!file) return
      this.read(file).then((s) => {
        if (this.stopped || !this.app.vault.getFileByPath(s.path)) return
        this.put(s)
        void this.save([s], [])
        this.emit()
      }).catch((e: unknown) => console.warn('Notilla: Notiz für die Suche nicht lesbar', f.path, e))
    }, 500))
  }

  /** Datei oder ganzer Ordner (Ereignisse kommen nicht immer je Datei). */
  private dropTree(path: string): void {
    const prefix = path + '/'
    for (const p of [...this.recs.keys()]) if (p === path || p.startsWith(prefix)) this.drop(p)
  }

  private drop(path: string): void {
    window.clearTimeout(this.pending.get(path))
    this.pending.delete(path)
    if (!this.recs.delete(path)) return
    this.index.remove(path)
    void this.save([], [path])
    this.emit()
  }
}
