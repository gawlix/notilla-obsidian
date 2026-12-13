// Aufgaben der Notiz: offene `- [ ]` aus dem Cache, Kreis zum Abhaken (schreibt `- [x]`).
import { setIcon } from 'obsidian'
import { dateShort } from '../../core/labels.ts'
import { dueOf, toggleTaskChange } from '../../core/note-info.ts'
import { taskLines } from '../../core/search/tasks.ts'
import { applyToFile } from '../../services/writer.ts'
import { registerTool, type ToolContext } from './registry.ts'
import { jumpToLine } from './toc.ts'

/** Zeilen offener Aufgaben aus dem aktuellen Text (nicht aus dem Cache, der erst nach dem Speichern nachzieht). */
function openTasks(ctx: ToolContext): number[] {
  return taskLines(ctx.view.getViewData()).filter((t) => !t.done).map((t) => t.line)
}

registerTool({
  kind: 'noteTasks', title: 'Aufgaben der Notiz', icon: 'square-check',
  count: (ctx) => openTasks(ctx).length,
  render(el, ctx) {
    const draw = () => {
      el.empty()
      const lines = openTasks(ctx)
      if (lines.length === 0) { el.createDiv({ cls: 'notilla-tool-empty', text: 'Keine offenen Aufgaben in dieser Notiz.' }); return }
      const doc = ctx.view.getViewData().split('\n')
      const list = el.createDiv({ cls: 'notilla-tasks' })
      for (const line of lines) {
        const raw = doc[line] ?? ''
        const row = list.createDiv({ cls: 'notilla-task' })
        const box = row.createEl('button', { cls: 'notilla-task-box', attr: { 'aria-label': 'Abhaken' } })
        setIcon(box, 'circle')
        const text = row.createEl('button', { cls: 'notilla-task-text', text: raw.replace(/^\s*(?:[-*+]|\d+[.)])\s+\[.\]\s*/, '').replace(/📅\s*\d{4}-\d{2}-\d{2}/u, '').trim() })
        text.addEventListener('click', () => jumpToLine(ctx, line))
        const due = dueOf(raw)
        if (due) row.createSpan({ cls: 'notilla-task-due', text: dateShort(new Date(due + 'T12:00:00').getTime()) })
        box.addEventListener('click', async () => {
          setIcon(box, 'circle-check')
          await applyToFile(ctx.plugin.app, ctx.file, (d) => toggleTaskChange(d, line, raw))
          row.addClass('is-done')
          window.setTimeout(() => { row.remove(); ctx.updateBadge() }, 400)
        })
      }
    }
    draw()
    return () => {}
  },
})
