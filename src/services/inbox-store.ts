// Notizen im Inbox-Ordner, mit Inhalt gelesen und bei Änderungen nachgeführt.
import { debounce, TFile, type App, type EventRef, type TAbstractFile } from 'obsidian'
import { isInboxNote, type InboxNote } from '../core/inbox.ts'
import type { Store } from './store.ts'

export class InboxStore {
  private list: InboxNote[] = []
  private generation = 0
  private readonly listeners = new Set<() => void>()
  private readonly app: App
  private readonly store: Store
  private readonly schedule = debounce(() => { this.refresh().catch((e: unknown) => console.error('Notilla: Inbox konnte nicht gelesen werden', e)) }, 150, true)

  constructor(app: App, store: Store) {
    this.app = app
    this.store = store
  }

  private folder(): string {
    const s = this.store.data.settings
    return s.inbox ? s.inboxFolder : ''
  }

  private watched(path: string): boolean {
    return isInboxNote(path, this.folder())
  }

  start(register: (ref: EventRef) => void, onUnload: (cb: () => void) => void): void {
    const vault = this.app.vault
    const touch = (file: TAbstractFile, oldPath?: string): void => {
      if (this.watched(file.path) || (oldPath !== undefined && this.watched(oldPath))) this.schedule()
    }
    register(vault.on('create', (f) => touch(f)))
    register(vault.on('delete', (f) => touch(f)))
    register(vault.on('rename', (f, old) => touch(f, old)))
    register(vault.on('modify', (f) => touch(f)))
    let where = this.folder()
    onUnload(this.store.onChange(() => {
      if (this.folder() === where) return
      where = this.folder()
      this.schedule()
    }))
    this.app.workspace.onLayoutReady(() => this.schedule())
  }

  notes(): InboxNote[] { return this.list }
  count(): number { return this.list.length }

  /** Dateien der Inbox (in der Reihenfolge der Liste nicht garantiert). */
  files(): TFile[] {
    return this.app.vault.getMarkdownFiles().filter((f) => this.watched(f.path))
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  async refresh(): Promise<void> {
    const gen = ++this.generation
    const files = this.files()
    // Eine Datei, die beim Lesen verschwindet, soll die Liste nicht anhalten
    const notes = await Promise.all(files.map(async (f): Promise<InboxNote> => ({
      path: f.path, name: f.basename, ctime: f.stat.ctime, doc: await this.app.vault.cachedRead(f).catch(() => ''),
    })))
    if (gen !== this.generation) return
    this.list = notes
    for (const cb of this.listeners) cb()
  }
}
