// Randnotiz: gelbes Feld, schreibt `randnotiz: |-` ins Frontmatter, 600 ms nach der letzten Eingabe und sofort beim Verlassen.
import { readRandnotiz, setRandnotizChange, showsDot } from '../../core/randnotiz.ts'
import { applyToFile } from '../../services/writer.ts'
import { registerTool } from './registry.ts'

const LOCKED = 'Die Randnotiz lässt sich hier nicht bearbeiten, weil das Frontmatter dieser Notiz den Schlüssel „randnotiz“ doppelt enthält oder nicht geschlossen ist.'

registerTool({
  kind: 'randnotiz', title: 'Randnotiz', icon: 'sticky-note', fills: true,
  hasDot: (ctx) => {
    const v = ctx.plugin.app.metadataCache.getFileCache(ctx.file)?.frontmatter?.['randnotiz'] as unknown
    return typeof v === 'string' && showsDot(v)
  },
  render(el, ctx) {
    const doc = ctx.view.getViewData()
    const text = readRandnotiz(doc)
    const locked = setRandnotizChange(doc, text + ' ') === null
    const box = el.createDiv({ cls: 'notilla-randnotiz' })
    const area = box.createEl('textarea', { attr: { placeholder: 'Randnotiz zu dieser Notiz …', 'aria-label': 'Randnotiz' } })
    area.value = text
    if (locked) {
      area.disabled = true
      box.createDiv({ cls: 'notilla-randnotiz-locked', text: LOCKED })
      return () => {}
    }
    const file = ctx.file
    let saved = text
    let timer = 0
    const save = async () => {
      window.clearTimeout(timer)
      const value = area.value
      if (value === saved) return
      saved = value
      await applyToFile(ctx.plugin.app, file, (d) => setRandnotizChange(d, value))
      ctx.updateBadge()
    }
    area.addEventListener('input', () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void save(), 600)
    })
    area.addEventListener('blur', () => void save())
    return () => { void save() }
  },
})
