// Gliederung: Überschriften aus dem Cache, Einzug je Ebene, die am Cursor hervorgehoben, Klick springt hin.
import { MarkdownView } from 'obsidian'
import { registerTool, type ToolContext } from './registry.ts'

export function jumpToLine(ctx: ToolContext, line: number): void {
  const view = ctx.view
  if (view.getMode() === 'preview') {
    view.previewMode.applyScroll(line)
    return
  }
  const editor = view.editor
  editor.setCursor({ line, ch: 0 })
  editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true)
  editor.focus()
}

registerTool({
  kind: 'toc', title: 'Gliederung', icon: 'list',
  count: (ctx) => ctx.plugin.app.metadataCache.getFileCache(ctx.file)?.headings?.length ?? null,
  render(el, ctx) {
    const headings = ctx.plugin.app.metadataCache.getFileCache(ctx.file)?.headings ?? []
    if (headings.length === 0) {
      el.createDiv({ cls: 'notilla-tool-empty', text: 'Keine Überschriften' })
      return () => {}
    }
    const min = Math.min(...headings.map((h) => h.level))
    const list = el.createDiv({ cls: 'notilla-toc' })
    const items = headings.map((h) => {
      const b = list.createEl('button', { cls: 'notilla-toc-item', text: h.heading })
      b.style.paddingLeft = `${8 + (h.level - min) * 12}px`
      b.addEventListener('click', () => jumpToLine(ctx, h.position.start.line))
      return { b, line: h.position.start.line }
    })
    const mark = () => {
      if (!(ctx.view instanceof MarkdownView) || ctx.view.getMode() === 'preview') return
      const cur = ctx.view.editor.getCursor().line
      let active = -1
      items.forEach((it, i) => { if (it.line <= cur) active = i })
      items.forEach((it, i) => it.b.toggleClass('is-active', i === active))
    }
    mark()
    const timer = window.setInterval(mark, 500)
    return () => window.clearInterval(timer)
  },
})
