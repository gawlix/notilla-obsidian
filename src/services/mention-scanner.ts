// „Könnte passen“: Volltext-Suche nach dem Titel einer Notiz, in Häppchen, abbrechbar, je Datei gemerkt bis zur Änderung.
import { TFile, type App } from 'obsidian'
import { findMentions, type Mention } from '../core/mentions.ts'

export interface Hit { path: string; mention: Mention }

const CHUNK = 50
const sleep = () => new Promise<void>((r) => window.setTimeout(r, 0))

export class MentionScanner {
  /** Fundstellen je Datei, nur für die zuletzt gesuchten Titel (sonst wüchse der Speicher mit jeder angesehenen Notiz). */
  private cache = new Map<string, { mtime: number; mentions: Mention[] }>()
  private cacheKey = ''
  private results = new Map<string, { key: string; hits: Hit[] }>()
  private readonly app: App

  constructor(app: App) {
    this.app = app
  }

  static titlesOf(app: App, file: TFile): string[] {
    const aliases = app.metadataCache.getFileCache(file)?.frontmatter?.['aliases'] as unknown
    const list = Array.isArray(aliases) ? aliases : typeof aliases === 'string' ? [aliases] : []
    return [file.basename, ...list.filter((a): a is string => typeof a === 'string' && a.trim() !== '')]
  }

  /** Fertiges Ergebnis für diese Notiz (und diese Titel), sonst undefined. */
  done(file: TFile): Hit[] | undefined {
    const r = this.results.get(file.path)
    return r && r.key === MentionScanner.titlesOf(this.app, file).join('\u0000') ? r.hits : undefined
  }

  forget(path: string): void {
    this.results.delete(path)
  }

  async scan(file: TFile, signal: { cancelled: boolean }): Promise<Hit[] | null> {
    const titles = MentionScanner.titlesOf(this.app, file)
    const key = titles.join('\u0000')
    const linking = new Set(Object.entries(this.app.metadataCache.resolvedLinks).filter(([, t]) => t[file.path]).map(([src]) => src))
    const files = this.app.vault.getMarkdownFiles().filter((f) => f.path !== file.path && !linking.has(f.path))
    // Neue Titel: neuer Speicher statt leeren. Ein abgebrochener Suchlauf schreibt so nur in seinen alten Speicher
    // und kann dem neuen keine Fundstellen für die falschen Titel unterschieben.
    if (key !== this.cacheKey) { this.cache = new Map(); this.cacheKey = key }
    const cache = this.cache
    const hits: Hit[] = []
    for (let i = 0; i < files.length; i += CHUNK) {
      if (signal.cancelled) return null
      await Promise.all(files.slice(i, i + CHUNK).map(async (f) => {
        let c = cache.get(f.path)
        if (!c || c.mtime !== f.stat.mtime) {
          let text: string
          try { text = await this.app.vault.cachedRead(f) } catch { return }
          c = { mtime: f.stat.mtime, mentions: findMentions(text, titles) }
          cache.set(f.path, c)
        }
        for (const m of c.mentions) hits.push({ path: f.path, mention: m })
      }))
      await sleep()
    }
    if (signal.cancelled) return null
    hits.sort((a, b) => a.path.localeCompare(b.path) || a.mention.from - b.mention.from)
    this.results.set(file.path, { key, hits })
    return hits
  }

  /** Nach einer Änderung (Verlinken) eine Fundstelle aus dem Ergebnis nehmen. */
  drop(target: TFile, hit: Hit): void {
    const r = this.results.get(target.path)
    if (r) r.hits = r.hits.filter((h) => h !== hit)
  }

  invalidate(file: TFile): void {
    this.cache.delete(file.path)
  }

  static fileOf(app: App, path: string): TFile | null {
    const f = app.vault.getAbstractFileByPath(path)
    return f instanceof TFile ? f : null
  }
}
