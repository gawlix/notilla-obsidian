// Alle Projekte mit ihren Aufgaben, aus den Hauptnotizen gelesen und bei Änderungen im Projektordner nachgeführt.
import { debounce, MarkdownView, TFile, type App, type EventRef, type TAbstractFile } from 'obsidian'
import { isExcluded } from '../core/data.ts'
import { findByPath, projectMeta, projectNotePaths, type ProjectMeta } from '../core/projects.ts'
import { parseTasks, progress, type Task } from '../core/tasks/model.ts'
import { taskSections } from '../core/tasks/quick.ts'
import type { Change } from '../core/write.ts'
import type { Store } from './store.ts'
import { applyToFile } from './writer.ts'

export interface ProjectEntry extends ProjectMeta {
  /** Pfad der Hauptnotiz. */
  path: string
  /** Projektordner; '' bei einer losen Notiz. */
  folder: string
  noteCount: number
  tasks: Task[]
  /** ###-Abschnitte unter ## Aufgaben, auch leere. */
  sections: string[]
  progress: { done: number; total: number }
}

const nfc = (s: string) => s.normalize('NFC')

export class ProjectStore {
  private entries: ProjectEntry[] = []
  private inboxEntry: { path: string; tasks: Task[] } | null = null
  private loaded: Promise<void> | null = null
  /** Zählt Lesedurchgänge; nur der neueste darf das Ergebnis setzen. */
  private generation = 0
  private readonly listeners = new Set<() => void>()
  private readonly app: App
  private readonly store: Store
  private readonly schedule = debounce(() => { this.refresh().catch((e: unknown) => console.error('Notilla: Projekte konnten nicht gelesen werden', e)) }, 150, true)

  constructor(app: App, store: Store) {
    this.app = app
    this.store = store
  }

  start(register: (ref: EventRef) => void, onUnload: (cb: () => void) => void): void {
    const vault = this.app.vault
    const touch = (file: TAbstractFile, oldPath?: string) => {
      if (this.loaded === null) return
      if (this.watched(file.path) || (oldPath !== undefined && this.watched(oldPath))) this.schedule()
    }
    register(this.app.metadataCache.on('changed', (file) => touch(file)))
    register(vault.on('create', (file) => touch(file)))
    register(vault.on('delete', (file) => touch(file)))
    register(vault.on('rename', (file, oldPath) => touch(file, oldPath)))
    let where = `${this.root()}\u0000${this.inboxPath()}`
    onUnload(this.store.onChange(() => {
      const now = `${this.root()}\u0000${this.inboxPath()}`
      if (now === where) return
      where = now
      if (this.loaded !== null) this.schedule()
    }))
  }

  /** Einmal laden (beim ersten Bedarf), danach nur noch nachführen. */
  ensure(): Promise<void> {
    if (this.loaded === null) {
      this.loaded = this.refresh().catch((e: unknown) => {
        console.error('Notilla: Projekte konnten nicht gelesen werden', e)
        this.loaded = null
      })
    }
    return this.loaded
  }

  all(): ProjectEntry[] {
    void this.ensure()
    return this.entries
  }

  /** Aufgaben der Eingangsnotiz; null, wenn es sie nicht gibt. */
  inbox(): { path: string; tasks: Task[] } | null {
    void this.ensure()
    return this.inboxEntry
  }

  get(path: string): ProjectEntry | undefined {
    const p = nfc(path)
    return this.all().find((e) => nfc(e.path) === p)
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => { this.listeners.delete(cb) }
  }

  async refresh(): Promise<void> {
    const gen = ++this.generation
    const root = this.root()
    const exclude = this.store.data.settings.excludeFolders
    const files = this.app.vault.getMarkdownFiles().filter((f) => !isExcluded(f.path, exclude))
    const isProjectDoc = (path: string) => {
      const f = this.app.vault.getAbstractFileByPath(path)
      return f instanceof TFile && this.app.metadataCache.getFileCache(f)?.frontmatter?.['typ'] === 'projekt'
    }
    const paths = projectNotePaths(files, root, isProjectDoc)
    const next: ProjectEntry[] = []
    for (const path of paths) {
      const file = this.app.vault.getAbstractFileByPath(path)
      if (!(file instanceof TFile)) continue
      const doc = await this.read(file)
      const loose = nfc(file.parent?.path ?? '') === root
      const folder = loose ? '' : file.parent?.path ?? ''
      const tasks = parseTasks(doc, { section: 'Aufgaben' })
      next.push({
        ...projectMeta(file.basename, doc),
        path,
        folder,
        noteCount: folder === '' ? 0 : files.filter((f) => f.path.startsWith(folder + '/')).length,
        tasks,
        sections: taskSections(doc),
        progress: progress(tasks),
      })
    }
    const inboxFile = findByPath(this.app.vault.getMarkdownFiles(), this.inboxPath())
    const inbox = inboxFile instanceof TFile
      ? { path: inboxFile.path, tasks: parseTasks(await this.read(inboxFile), { section: 'Aufgaben' }) }
      : null
    if (gen !== this.generation) return
    next.sort((a, b) => a.name.localeCompare(b.name, 'de'))
    this.entries = next
    this.inboxEntry = inbox
    for (const cb of this.listeners) cb()
  }

  /** Änderung an der Hauptnotiz schreiben; danach neu lesen. false: nichts geschrieben. */
  async write(path: string, make: (doc: string) => Change | null): Promise<boolean> {
    const file = this.app.vault.getAbstractFileByPath(path)
    if (!(file instanceof TFile)) return false
    const ok = await applyToFile(this.app, file, make)
    // Geschrieben ist geschrieben: scheitert nur das Neueinlesen, nicht „nicht gespeichert“ melden (Prüfung 10.12.)
    try { await this.refresh() } catch (e: unknown) { console.error('Notilla: Projekte neu einlesen fehlgeschlagen', e) }
    return ok
  }

  /** Nur lesen (ohne neu einzulesen und ohne onChange); null, wenn es die Notiz nicht gibt. */
  async readDoc(path: string): Promise<string | null> {
    const file = this.app.vault.getAbstractFileByPath(path)
    return file instanceof TFile ? this.read(file) : null
  }

  /** Text der Notiz; ist sie im Editor offen, der Stand dort (gespeichert wird erst später). */
  private async read(file: TFile): Promise<string> {
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      const view = leaf.view
      if (view instanceof MarkdownView && view.file?.path === file.path) return view.editor.getValue()
    }
    return this.app.vault.cachedRead(file)
  }

  private root(): string {
    return nfc(this.store.data.settings.projectFolder)
  }

  private inboxPath(): string {
    return nfc(this.store.data.settings.inboxNote)
  }

  /** Im Projektordner oder die Eingangsnotiz. */
  private watched(path: string): boolean {
    const p = nfc(path)
    return p.startsWith(this.root() + '/') || p === this.inboxPath()
  }
}
