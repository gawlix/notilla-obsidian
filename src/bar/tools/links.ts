// Werkzeuge „Verbindungen“, „Verlinkt von“, „Verweist auf“, „Könnte passen“ (Notilla: ConnectionsTool).
import { Keymap, normalizePath, setIcon, TFile, type App } from 'obsidian'
import { findMentions, linkReplacement, type Mention } from '../../core/mentions.ts'
import { titleOf } from '../../core/overview.ts'
import type NotillaPlugin from '../../main.ts'
import { MentionScanner, type Hit } from '../../services/mention-scanner.ts'
import { applyToFile } from '../../services/writer.ts'
import { openKeywordPage } from '../../views/open.ts'
import { registerTool, type ToolContext } from './registry.ts'

interface Entry {
  path: string
  title: string
  folder: string
  /** Satz mit der Erwähnung; [from, to) markiert den Treffer im Satz. */
  sentence?: { text: string; from: number; to: number }
  missing?: boolean
  action?: { label: string; run: () => Promise<void> }
}

const folderOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')

// ---------- Daten ----------

function backlinkPaths(app: App, file: TFile): string[] {
  const out: string[] = []
  for (const [src, targets] of Object.entries(app.metadataCache.resolvedLinks)) {
    if (src !== file.path && targets[file.path]) out.push(src)
  }
  return out.sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'de'))
}

interface Outlink { path: string; title: string; missing: boolean; linktext: string }

function outlinks(app: App, file: TFile): Outlink[] {
  const cache = app.metadataCache.getFileCache(file)
  const seen = new Set<string>()
  const out: Outlink[] = []
  for (const l of cache?.links ?? []) {
    const linkpath = l.link.split('#')[0]?.split('|')[0]?.trim() ?? ''
    if (linkpath === '') continue
    const dest = app.metadataCache.getFirstLinkpathDest(linkpath, file.path)
    const key = dest ? dest.path : 'fehlt:' + linkpath.toLowerCase()
    if (seen.has(key) || dest?.path === file.path) continue
    seen.add(key)
    out.push(dest
      ? { path: dest.path, title: dest.extension === 'md' ? dest.basename : dest.name, missing: false, linktext: linkpath }
      : { path: linkpath, title: linkpath.split('/').pop() ?? linkpath, missing: true, linktext: linkpath })
  }
  return out
}

function sentenceFor(line: string, needle: string): Entry['sentence'] {
  const i = line.toLowerCase().indexOf(needle.toLowerCase())
  if (i < 0) return { text: line.trim(), from: 0, to: 0 }
  return { text: line, from: i, to: i + needle.length }
}

/** Satz mit dem Link auf `file` aus der anderen Notiz (für „Verlinkt von“). */
async function backlinkEntry(app: App, src: string, file: TFile): Promise<Entry> {
  const entry: Entry = { path: src, title: titleOf(src), folder: folderOf(src) }
  const f = app.vault.getAbstractFileByPath(src)
  if (!(f instanceof TFile)) return entry
  const cache = app.metadataCache.getFileCache(f)
  const link = cache?.links?.find((l) => app.metadataCache.getFirstLinkpathDest(l.link.split('#')[0] ?? '', src)?.path === file.path)
  if (!link) return entry
  const text = await app.vault.cachedRead(f)
  const line = text.split('\n')[link.position.start.line] ?? ''
  const m = findMentions(line.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, (_x, _a, b: string) => b), [link.displayText ?? file.basename])[0]
  entry.sentence = m ? { text: m.sentence, from: m.sentence.indexOf(m.text), to: m.sentence.indexOf(m.text) + m.text.length } : sentenceFor(line, link.original)
  return entry
}

// ---------- Zeichnen ----------

function renderEntries(el: HTMLElement, entries: Entry[], ctx: ToolContext): void {
  const { plugin } = ctx
  const box = el.createDiv({ cls: ctx.style === 'tiles' ? 'notilla-conn-tiles' : 'notilla-conn-list' })
  for (const e of entries) {
    const item = box.createDiv({ cls: 'notilla-conn' + (e.missing ? ' is-missing' : ''), attr: { tabindex: '0', role: 'link' } })
    const head = item.createDiv({ cls: 'notilla-conn-head' })
    setIcon(head.createSpan({ cls: 'notilla-conn-icon' }), e.missing ? 'file-plus' : 'file-text')
    head.createSpan({ cls: 'notilla-conn-title', text: e.title })
    if (e.missing) head.createSpan({ cls: 'notilla-conn-folder', text: 'fehlt' })
    else if (e.folder) head.createSpan({ cls: 'notilla-conn-folder', text: `· ${e.folder}` })
    if (e.sentence && e.sentence.text) {
      const s = item.createDiv({ cls: 'notilla-conn-sentence' })
      const { text, from, to } = e.sentence
      s.appendText(text.slice(0, from))
      if (to > from) s.createEl('strong', { text: text.slice(from, to) })
      s.appendText(text.slice(to))
    } else if (ctx.style === 'tiles' && !e.missing) {
      const p = item.createDiv({ cls: 'notilla-conn-preview' })
      void plugin.previews.load(e.path).then((t) => p.setText(t))
    }
    if (!e.missing) {
      const kws = plugin.index.keywordsOf(e.path)
      if (kws.length) {
        const pills = item.createDiv({ cls: 'notilla-pills' })
        for (const k of kws) {
          const name = plugin.index.entry(k)?.name ?? k
          const b = pills.createEl('button', { cls: 'notilla-pill', text: name })
          b.addEventListener('click', (ev) => { ev.stopPropagation(); void openKeywordPage(plugin, name, Keymap.isModEvent(ev) !== false) })
        }
      }
    }
    if (e.action) {
      const a = item.createEl('button', { cls: 'notilla-conn-action', text: e.action.label })
      const run = e.action.run
      a.addEventListener('click', (ev) => { ev.stopPropagation(); a.disabled = true; void run() })
    }
    const open = async (ev: MouseEvent | KeyboardEvent) => {
      if (e.missing) { await createMissing(plugin, e.path, ctx.file); return }
      const f = plugin.app.vault.getAbstractFileByPath(e.path)
      if (f instanceof TFile) await plugin.app.workspace.getLeaf(Keymap.isModEvent(ev)).openFile(f)
    }
    item.addEventListener('click', (ev) => void open(ev))
    item.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') void open(ev) })
  }
}

async function createMissing(plugin: NotillaPlugin, linkpath: string, from: TFile): Promise<void> {
  const app = plugin.app
  const parent = app.fileManager.getNewFileParent(from.path, linkpath)
  const name = linkpath.split('/').pop() ?? linkpath
  const path = normalizePath(`${parent.isRoot() ? '' : parent.path + '/'}${name}.md`)
  const file = app.vault.getAbstractFileByPath(path) ?? await app.vault.create(path, '')
  if (file instanceof TFile) await app.workspace.getLeaf(false).openFile(file)
}

function section(el: HTMLElement, title: string, count: number | null): HTMLElement {
  const s = el.createDiv({ cls: 'notilla-conn-section' })
  const h = s.createDiv({ cls: 'notilla-section-label' })
  h.appendText(title)
  if (count !== null) h.createSpan({ cls: 'notilla-conn-count', text: ` ${count}` })
  return s
}

// ---------- „Könnte passen“ ----------

function unlinkedEntries(ctx: ToolContext, hits: Hit[], rerender: () => void): Entry[] {
  const title = ctx.file.basename
  return hits.map((h) => ({
    path: h.path, title: titleOf(h.path), folder: folderOf(h.path),
    sentence: { text: h.mention.sentence, from: h.mention.sentence.indexOf(h.mention.text), to: h.mention.sentence.indexOf(h.mention.text) + h.mention.text.length },
    action: { label: 'Verlinken', run: async () => { await linkHere(ctx, h, title); rerender() } },
  }))
}

async function linkHere(ctx: ToolContext, h: Hit, title: string): Promise<void> {
  const file = MentionScanner.fileOf(ctx.plugin.app, h.path)
  if (!file) return
  const m: Mention = h.mention
  // Nur verlinken, wenn die Stelle noch genau so dasteht.
  await applyToFile(ctx.plugin.app, file, (doc) => doc.slice(m.from, m.to) === m.text
    ? { from: m.from, to: m.to, insert: linkReplacement(m.text, title) }
    : null)
  ctx.plugin.mentions.drop(ctx.file, h)
}

/** Startet die Suche, wenn nötig; ruft onDone mit dem Ergebnis. Gibt Abbrechen zurück. */
function runScan(ctx: ToolContext, onDone: (hits: Hit[]) => void): () => void {
  const signal = { cancelled: false }
  void ctx.plugin.mentions.scan(ctx.file, signal).then((hits) => {
    if (hits && !signal.cancelled) { onDone(hits); ctx.updateBadge() }
  })
  return () => { signal.cancelled = true }
}

// ---------- Werkzeuge ----------

const EMPTY_CONN = 'Noch keine Verbindungen. Schreib [[ und den Namen einer Notiz, um eine zu knüpfen.'

registerTool({
  kind: 'connections', title: 'Verbindungen', icon: 'share-2', styles: true,
  count: (ctx) => {
    const app = ctx.plugin.app
    return backlinkPaths(app, ctx.file).length + outlinks(app, ctx.file).length + (ctx.plugin.mentions.done(ctx.file)?.length ?? 0)
  },
  render(el, ctx) {
    let cancel: () => void = () => {}
    let alive = true
    const draw = async (scanning: boolean) => {
      const app = ctx.plugin.app
      const back = await Promise.all(backlinkPaths(app, ctx.file).map((p) => backlinkEntry(app, p, ctx.file)))
      if (!alive) return
      const outs = outlinks(app, ctx.file)
      const hits = ctx.plugin.mentions.done(ctx.file) ?? []
      el.empty()
      if (back.length) renderEntries(section(el, 'Verlinkt von', back.length), back, ctx)
      if (outs.length) renderEntries(section(el, 'Verweist auf', outs.length), outs.map((o) => ({ path: o.path, title: o.title, folder: o.missing ? '' : folderOf(o.path), missing: o.missing })), ctx)
      if (hits.length) renderEntries(section(el, 'Könnte passen', hits.length), unlinkedEntries(ctx, hits, () => void draw(false)), ctx)
      else if (scanning) section(el, 'Könnte passen', null).createDiv({ cls: 'notilla-muted', text: 'Wird gesucht …' })
      if (!back.length && !outs.length && !hits.length && !scanning) el.createDiv({ cls: 'notilla-tool-empty', text: EMPTY_CONN })
    }
    void draw(true)
    cancel = runScan(ctx, () => void draw(false))
    return () => { alive = false; cancel() }
  },
})

registerTool({
  kind: 'backlinks', title: 'Verlinkt von', icon: 'corner-down-left', styles: true,
  count: (ctx) => backlinkPaths(ctx.plugin.app, ctx.file).length,
  render(el, ctx) {
    let alive = true
    void Promise.all(backlinkPaths(ctx.plugin.app, ctx.file).map((p) => backlinkEntry(ctx.plugin.app, p, ctx.file))).then((list) => {
      if (!alive) return
      el.empty()
      if (list.length === 0) el.createDiv({ cls: 'notilla-tool-empty', text: 'Noch keine Notiz verlinkt hierher.' })
      else renderEntries(el, list, ctx)
    })
    return () => { alive = false }
  },
})

registerTool({
  kind: 'outlinks', title: 'Verweist auf', icon: 'link', styles: true,
  count: (ctx) => outlinks(ctx.plugin.app, ctx.file).length,
  render(el, ctx) {
    const outs = outlinks(ctx.plugin.app, ctx.file)
    if (outs.length === 0) el.createDiv({ cls: 'notilla-tool-empty', text: 'Diese Notiz verlinkt noch nichts.' })
    else renderEntries(el, outs.map((o) => ({ path: o.path, title: o.title, folder: o.missing ? '' : folderOf(o.path), missing: o.missing })), ctx)
    return () => {}
  },
})

registerTool({
  kind: 'unlinked', title: 'Könnte passen', icon: 'unlink', styles: true,
  count: (ctx) => ctx.plugin.mentions.done(ctx.file)?.length ?? null,
  render(el, ctx) {
    const draw = (hits: Hit[] | undefined) => {
      el.empty()
      if (!hits) { el.createDiv({ cls: 'notilla-tool-empty', text: 'Wird gesucht …' }); return }
      if (hits.length === 0) { el.createDiv({ cls: 'notilla-tool-empty', text: 'Nichts gefunden, was passen könnte.' }); return }
      renderEntries(el, unlinkedEntries(ctx, hits, () => draw(ctx.plugin.mentions.done(ctx.file))), ctx)
    }
    draw(ctx.plugin.mentions.done(ctx.file))
    return runScan(ctx, (hits) => draw(hits))
  },
})
