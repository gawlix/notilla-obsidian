// Vorschau-Texte aus vault.cachedRead, je Pfad und mtime gemerkt. Gelesen wird nur, was gebraucht wird.
import { TFile, type App } from 'obsidian'
import { previewText } from '../core/keyword-page.ts'
import { titleOf } from '../core/overview.ts'

export class Previews {
  private cache = new Map<string, { mtime: number; text: string }>()
  private readonly app: App

  constructor(app: App) {
    this.app = app
  }

  /** Schon bekannt (und aktuell)? Sonst undefined. */
  peek(path: string, mtime: number): string | undefined {
    const c = this.cache.get(path)
    return c && c.mtime === mtime ? c.text : undefined
  }

  async load(path: string): Promise<string> {
    const file = this.app.vault.getAbstractFileByPath(path)
    if (!(file instanceof TFile)) return ''
    const known = this.peek(path, file.stat.mtime)
    if (known !== undefined) return known
    const text = previewText(await this.app.vault.cachedRead(file), titleOf(path))
    this.cache.set(path, { mtime: file.stat.mtime, text })
    return text
  }

  /** Viele auf einmal, in Häppchen, damit die Oberfläche nicht hängt. */
  async loadAll(paths: readonly string[], chunk = 25): Promise<void> {
    for (let i = 0; i < paths.length; i += chunk) {
      await Promise.all(paths.slice(i, i + chunk).map((p) => this.load(p).catch(() => '')))
      await new Promise((r) => window.setTimeout(r, 0))
    }
  }
}
