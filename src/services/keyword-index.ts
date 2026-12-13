// Stichworte aller Notizen aus Obsidians metadataCache. Erst beim ersten Bedarf gebaut, danach je Datei nachgeführt.
import { debounce, TFile, type App, type EventRef } from 'obsidian'
import { buildEntries, keywordsOf, normalizeKey, type KeywordEntry, KEYWORD_KEY } from '../core/keywords.ts'
import type { Store } from './store.ts'

interface FileInfo { keywords: string[]; mtime: number }

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i])

export class KeywordIndex {
  private files: Map<string, FileInfo> | null = null
  private resolvedOnce = false
  private cached: KeywordEntry[] | null = null
  private byId = new Map<string, KeywordEntry>()
  private listeners = new Set<() => void>()
  private refs: EventRef[] = []
  private readonly app: App
  private readonly store: Store
  private readonly notify = debounce(() => { for (const cb of this.listeners) cb() }, 100, true)

  constructor(app: App, store: Store) {
    this.app = app
    this.store = store
  }

  /** Ereignisse anmelden; gebaut wird erst beim ersten Lesen. */
  start(register: (ref: EventRef) => void, onUnload: (cb: () => void) => void): void {
    const mc = this.app.metadataCache
    const vault = this.app.vault
    register(mc.on('changed', (file) => this.update(file)))
    // Wer vor dem ersten „resolved“ liest (z. B. die Zahl am Pin beim Start), sieht nur einen Teil der Köpfe:
    // beim ersten „resolved“ deshalb immer neu bauen.
    register(mc.on('resolved', () => {
      if (!this.resolvedOnce) { this.resolvedOnce = true; if (this.files) this.reset(); return }
      if (this.files && this.files.size === 0) this.reset()
    }))
    register(vault.on('rename', (file, oldPath) => {
      if (!this.files || !(file instanceof TFile)) return
      const info = this.files.get(oldPath)
      if (!info) return
      this.files.delete(oldPath)
      this.files.set(file.path, info)
      this.invalidate(true)
    }))
    register(vault.on('delete', (file) => {
      if (this.files?.delete(file.path)) this.invalidate(true)
    }))
    // Nur die Liste der Stichwort-Namen zählt hier; jede andere Einstellung ließ alle Seiten neu zeichnen (Prüfung 10.12.)
    let names = this.store.data.keywordNames.join('\n')
    onUnload(this.store.onChange(() => {
      const next = this.store.data.keywordNames.join('\n')
      if (next === names) return
      names = next
      this.invalidate(true)
    }))
  }

  private ensure(): Map<string, FileInfo> {
    if (this.files) return this.files
    const files = new Map<string, FileInfo>()
    for (const f of this.app.vault.getMarkdownFiles()) {
      files.set(f.path, { keywords: keywordsOf(this.app.metadataCache.getFileCache(f)?.frontmatter), mtime: f.stat.mtime })
    }
    this.files = files
    return files
  }

  private reset(): void {
    this.files = null
    this.invalidate(true)
  }

  private update(file: TFile): void {
    if (!this.files || file.extension !== 'md') return
    const keywords = keywordsOf(this.app.metadataCache.getFileCache(file)?.frontmatter)
    const old = this.files.get(file.path)
    this.files.set(file.path, { keywords, mtime: file.stat.mtime })
    const changed = !old || !sameList(old.keywords, keywords)
    // Notiz ohne Stichworte, die ohne bleibt: niemand zeigt sie, nichts melden (sonst bei jedem Tippen)
    if (changed || keywords.length > 0) this.invalidate(changed)
  }

  private invalidate(keywordsChanged: boolean): void {
    if (keywordsChanged) this.cached = null
    this.notify()
  }

  entries(): KeywordEntry[] {
    if (this.cached) return this.cached
    const files = this.ensure()
    const notes = [...files].map(([path, info]) => ({ path, frontmatter: { [KEYWORD_KEY]: info.keywords }, mtime: info.mtime }))
    this.cached = buildEntries(notes, this.store.data.keywordNames)
    this.byId = new Map(this.cached.map((e) => [e.id, e]))
    return this.cached
  }

  entry(name: string): KeywordEntry | undefined {
    this.entries()
    return this.byId.get(normalizeKey(name))
  }

  keywordsOf(path: string): string[] {
    return this.ensure().get(path)?.keywords ?? []
  }

  mtime(path: string): number {
    return this.ensure().get(path)?.mtime ?? 0
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }
}
