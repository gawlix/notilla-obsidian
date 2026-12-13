// Werke und ihre Zettel aus Obsidians metadataCache. Erst beim ersten Bedarf gebaut, danach je Datei nachgeführt.
import { debounce, normalizePath, TFile, type EventRef } from 'obsidian'
import { parseCustomKinds, type CustomKind } from '../core/literature/kinds.ts'
import { isWorkFile, readWork, type Work } from '../core/literature/work.ts'
import { quelleTargets } from '../core/literature/zettel.ts'
import type NotillaPlugin from '../main.ts'

const nfc = (s: string): string => s.normalize('NFC')

export class LiteratureStore {
  private readonly plugin: NotillaPlugin
  private worksByPath: Map<string, Work> | null = null
  private zettel: Map<string, Set<string>> | null = null
  /** Je Notiz die Werke, auf die sie zeigt (zum Vergleich bei Änderungen). */
  private refs = new Map<string, string>()
  private kinds: CustomKind[] = []
  private kindsFolder = ''
  private listeners = new Set<() => void>()
  private readonly notify = debounce(() => { for (const cb of this.listeners) cb() }, 300, true)

  constructor(plugin: NotillaPlugin) {
    this.plugin = plugin
  }

  get folder(): string {
    return this.plugin.store.data.settings.literatureFolder
  }

  start(register: (ref: EventRef) => void): void {
    const { metadataCache: mc, vault } = this.plugin.app
    register(mc.on('changed', (file) => this.update(file)))
    // Beim Start kann das Verzeichnis gebaut werden, bevor Obsidian alle Eigenschaften kennt (Fenster-Wiederherstellung,
    // Widget). Nach dem ersten „resolved“ einmal neu bauen, sonst fehlen Werke bis zur nächsten Änderung (Prüfung 09.12., Punkt 3).
    let firstResolved = true
    register(mc.on('resolved', () => {
      if (!firstResolved) return
      firstResolved = false
      this.worksByPath = null
      this.zettel = null
      this.notify()
    }))
    // Nach jeder Änderung nur neu zählen, wenn sich die Werke geändert haben, auf die diese Notiz zeigt; vorher baute jede
    // Änderung irgendwo im Tresor die Literatur neu (Prüfung 10.12.)
    register(mc.on('resolve', (file) => {
      if (!this.zettel || !this.worksByPath || file.extension !== 'md') return
      const path = nfc(file.path)
      const next = this.workRefs(file, this.worksByPath).join('\n')
      if (next === (this.refs.get(path) ?? '')) return
      this.zettel = null
      this.notify()
    }))
    register(vault.on('rename', (file, oldPath) => {
      if (!(file instanceof TFile)) { this.reset(); return }
      if (this.worksByPath?.delete(nfc(oldPath))) { this.zettel = null; this.notify() }
      this.update(file)
    }))
    register(vault.on('delete', (file) => {
      if (!(file instanceof TFile)) { this.reset(); return }
      if (this.worksByPath?.delete(nfc(file.path))) { this.zettel = null; this.notify() }
    }))
    this.plugin.register(this.plugin.store.onChange(() => {
      if (this.kindsFolder !== this.folder) { this.reset(); void this.loadKinds() }
    }))
    this.plugin.app.workspace.onLayoutReady(() => void this.loadKinds())
  }

  /** Eigene Arten aus `.arten.json` im Literatur-Ordner (versteckt, daher kein Vault-Ereignis: beim Öffnen neu lesen). */
  async loadKinds(): Promise<void> {
    const folder = this.folder
    const path = normalizePath(`${folder}/.arten.json`)
    let next: CustomKind[] = []
    try {
      if (await this.plugin.app.vault.adapter.exists(path)) next = parseCustomKinds(await this.plugin.app.vault.adapter.read(path))
    } catch { next = [] }
    this.kindsFolder = folder
    if (JSON.stringify(next) !== JSON.stringify(this.kinds)) {
      this.kinds = next
      this.reset()
    }
  }

  custom(): CustomKind[] {
    return this.kinds
  }

  private reset(): void {
    this.worksByPath = null
    this.zettel = null
    this.notify()
  }

  private read(file: TFile): Work | null {
    const fm = this.plugin.app.metadataCache.getFileCache(file)?.frontmatter
    if (!isWorkFile(file.path, this.folder, fm, this.kinds)) return null
    return readWork(file.path, fm, file.stat.mtime, this.kinds)
  }

  private ensure(): Map<string, Work> {
    if (this.worksByPath) return this.worksByPath
    const map = new Map<string, Work>()
    const prefix = nfc(this.folder) + '/'
    for (const f of this.plugin.app.vault.getMarkdownFiles()) {
      if (!nfc(f.path).startsWith(prefix)) continue
      const w = this.read(f)
      if (w) map.set(w.path, w)
    }
    this.worksByPath = map
    return map
  }

  private update(file: TFile): void {
    if (!this.worksByPath || file.extension !== 'md') return
    const path = nfc(file.path)
    const had = this.worksByPath.has(path)
    const w = this.read(file)
    if (w) this.worksByPath.set(path, w)
    else this.worksByPath.delete(path)
    // Wird eine Notiz zum Werk oder hört auf, eins zu sein, stimmen die Zettel-Zahlen nicht mehr (Prüfung 10.12.)
    if ((w !== null) !== had) this.zettel = null
    if (w || had) this.notify()
  }

  works(): Work[] {
    return [...this.ensure().values()]
  }

  work(path: string): Work | null {
    return this.ensure().get(nfc(path)) ?? null
  }

  isWork(path: string): boolean {
    return this.ensure().has(nfc(path))
  }

  /** Werk-Pfad → Zettel-Pfade: Notizen, die auf das Werk verlinken oder es in `quelle` nennen (ohne Werke). */
  private zettelMap(): Map<string, Set<string>> {
    if (this.zettel) return this.zettel
    const works = this.ensure()
    const map = new Map<string, Set<string>>()
    const add = (work: string, note: string): void => {
      if (works.has(note) || work === note) return
      let set = map.get(work)
      if (!set) map.set(work, set = new Set())
      set.add(note)
    }
    const refs = new Map<string, string>()
    for (const file of this.plugin.app.vault.getMarkdownFiles()) {
      const src = nfc(file.path)
      const list = this.workRefs(file, works)
      if (list.length === 0) continue
      refs.set(src, list.join('\n'))
      for (const w of list) add(w, src)
    }
    this.refs = refs
    this.zettel = map
    return map
  }

  /** Werke, auf die eine Notiz verlinkt oder die sie in `quelle` nennt, sortiert (Links aus Unterordnern der Literatur zählen nicht). */
  private workRefs(file: TFile, works: ReadonlyMap<string, Work>): string[] {
    const { metadataCache: mc } = this.plugin.app
    const src = nfc(file.path)
    const lit = nfc(this.folder) + '/'
    const inSub = src.startsWith(lit) && src.slice(lit.length).includes('/')
    const out = new Set<string>()
    const links = inSub ? {} : mc.resolvedLinks[file.path] ?? {}
    for (const target of Object.keys(links)) {
      const t = nfc(target)
      if (works.has(t)) out.add(t)
    }
    for (const name of quelleTargets(mc.getFileCache(file)?.frontmatter)) {
      const dest = mc.getFirstLinkpathDest(name, file.path)
      if (dest && works.has(nfc(dest.path))) out.add(nfc(dest.path))
    }
    return [...out].sort()
  }

  zettelOf(path: string): TFile[] {
    const set = this.zettelMap().get(nfc(path))
    if (!set) return []
    const out: TFile[] = []
    for (const p of set) {
      const f = this.plugin.app.vault.getFileByPath(p) ?? this.plugin.app.vault.getFileByPath(p.normalize('NFD'))
      if (f) out.push(f)
    }
    return out
  }

  zettelCount(path: string): number {
    return this.zettelMap().get(nfc(path))?.size ?? 0
  }

  zettelTotal(): number {
    const all = new Set<string>()
    for (const set of this.zettelMap().values()) for (const p of set) all.add(p)
    return all.size
  }

  /** Zettel, die außer auf das Werk noch auf andere Notizen verlinken („Mit anderen Zetteln verbinden“). */
  connected(zettel: TFile, workPath: string): boolean {
    const links = this.plugin.app.metadataCache.resolvedLinks[zettel.path] ?? {}
    const w = nfc(workPath)
    return Object.keys(links).some((t) => nfc(t) !== w && t.toLowerCase().endsWith('.md'))
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }
}
