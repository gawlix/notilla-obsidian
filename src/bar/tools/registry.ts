// Werkzeuge der unteren Leiste. Reihenfolge und Icons wie in der Spec-Tabelle; die Inhalte melden sich per registerTool an.
import type { MarkdownView, TFile } from 'obsidian'
import type { ToolStyle } from '../../core/data.ts'
import type NotillaPlugin from '../../main.ts'

export interface ToolContext {
  plugin: NotillaPlugin
  file: TFile
  view: MarkdownView
  style: ToolStyle
  /** Zahl oder Punkt am Reiter neu zeichnen (z. B. nachdem „Könnte passen“ fertig gesucht hat). */
  updateBadge(): void
  /** Overlay schließen. */
  close(): void
}

export interface Tool {
  kind: string
  title: string
  icon: string
  count?(ctx: ToolContext): number | null
  hasDot?(ctx: ToolContext): boolean
  /** Zeichnet den Inhalt; gibt das Aufräumen zurück. */
  render(el: HTMLElement, ctx: ToolContext): () => void
  /** Füllt das Overlay ohne Innenabstand (Randnotiz, Karte). */
  fills?: boolean
  /** Hat den Umschalter Liste/Kacheln. */
  styles?: boolean
}

const META: readonly Pick<Tool, 'kind' | 'title' | 'icon'>[] = [
  { kind: 'connections', title: 'Verbindungen', icon: 'share-2' },
  { kind: 'toc', title: 'Gliederung', icon: 'list' },
  { kind: 'randnotiz', title: 'Randnotiz', icon: 'sticky-note' },
  { kind: 'outlinks', title: 'Verweist auf', icon: 'link' },
  { kind: 'unlinked', title: 'Könnte passen', icon: 'unlink' },
  { kind: 'backlinks', title: 'Verlinkt von', icon: 'corner-down-left' },
  { kind: 'localGraph', title: 'Karte dieser Notiz', icon: 'git-fork' },
  { kind: 'noteTasks', title: 'Aufgaben der Notiz', icon: 'square-check' },
  { kind: 'noteInfo', title: 'Notiz-Info', icon: 'info' },
]

const impl = new Map<string, Tool>()

export function registerTool(t: Tool): void {
  impl.set(t.kind, t)
}

export function toolOf(kind: string): Tool | undefined {
  const m = META.find((x) => x.kind === kind)
  if (!m) return undefined
  return impl.get(kind) ?? {
    ...m,
    render(el) {
      el.createDiv({ cls: 'notilla-tool-empty', text: 'Dieses Werkzeug kommt gleich.' })
      return () => {}
    },
  }
}

export const TOOLS: readonly Pick<Tool, 'kind' | 'title' | 'icon'>[] = META
