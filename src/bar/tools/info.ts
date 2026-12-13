// Notiz-Info: Wörter, Zeichen, Lesezeit, Erstellt, Geändert.
import { infoDate } from '../../core/labels.ts'
import { noteStats } from '../../core/note-info.ts'
import { registerTool } from './registry.ts'

registerTool({
  kind: 'noteInfo', title: 'Notiz-Info', icon: 'info',
  render(el, ctx) {
    const s = noteStats(ctx.view.getViewData())
    const grid = el.createDiv({ cls: 'notilla-info' })
    const row = (label: string, value: string) => {
      grid.createDiv({ cls: 'notilla-info-label', text: label })
      grid.createDiv({ cls: 'notilla-info-value', text: value })
    }
    row('Wörter', s.words.toLocaleString('de-DE'))
    row('Zeichen', s.chars.toLocaleString('de-DE'))
    row('Lesezeit', s.minutes === null ? '–' : `${s.minutes} Min.`)
    row('Erstellt', infoDate(ctx.file.stat.ctime))
    row('Geändert', infoDate(ctx.file.stat.mtime))
    return () => {}
  },
})
