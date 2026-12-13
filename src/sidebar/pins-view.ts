// Angepinnte Zeilen unter der Knopfleiste, Stichworte und „Mehr“ unter dem Ordnerbaum.
import { Keymap, Menu, setIcon, TFolder, type TAbstractFile } from 'obsidian'
import { pinTreeFolder } from '../core/folder-visibility.ts'
import { isAttachment } from '../core/attachments.ts'
import { addPin, folderPath, morePins, pinFolder, pinIcon, pinLabel, removePin, visiblePins } from '../core/sidebar-pins.ts'
import { openAttachments, VIEW_ATTACHMENTS } from '../attachments/open.ts'
import { openTasks, VIEW_TASKS } from '../tasks/open.ts'
import { openInbox, VIEW_INBOX } from '../inbox/open.ts'
import { buildLists } from '../core/tasks/overview.ts'
import { today } from '../literature/actions.ts'
import { openProjects, VIEW_PROJECTS } from '../projects/open.ts'
import { openCanvases, VIEW_CANVASES } from '../canvas/open.ts'
import { canvasRows } from '../core/canvases.ts'
import { RenderGate } from '../core/render-gate.ts'
import { clampKeywordsHeight } from '../core/data.ts'
import { openLiterature, VIEW_LITERATURE } from '../literature/open.ts'
import type NotillaPlugin from '../main.ts'
import { KeywordList } from '../views/keyword-list.ts'
import { submenuOf, longPressMenu } from '../views/menu-util.ts'
import { openOverview, VIEW_OVERVIEW } from '../views/open.ts'
import { revealFolder, runCommand } from './explorer-actions.ts'
import type { ExplorerSkin, SkinParts } from './explorer-skin.ts'

const ACTIVE_VIEW: Record<string, string> = {
  inbox: VIEW_INBOX,
  literature: VIEW_LITERATURE,
  keywords: VIEW_OVERVIEW,
  attachments: VIEW_ATTACHMENTS,
  graph: 'graph',
  canvas: VIEW_CANVASES,
  projects: VIEW_PROJECTS,
  tasks: VIEW_TASKS,
}

function allFolders(plugin: NotillaPlugin): string[] {
  return plugin.app.vault.getAllFolders().map((f) => f.path)
}

export function openPin(plugin: NotillaPlugin, id: string, ev: MouseEvent | null, parts: SkinParts | null): void {
  const newTab = ev !== null && Keymap.isModEvent(ev) !== false
  const app = plugin.app
  const folder = pinFolder(id)
  if (folder !== null) {
    const leaf = parts?.leaf ?? app.workspace.getLeavesOfType('file-explorer')[0]
    const real = folderPath(folder, allFolders(plugin))
    if (leaf && real !== null) revealFolder(app, leaf, real)
    return
  }
  switch (id) {
    case 'inbox': void openInbox(plugin, newTab); break
    case 'literature': void openLiterature(plugin, null, newTab); break
    case 'keywords': void openOverview(plugin, newTab); break
    case 'attachments': void openAttachments(plugin, newTab); break
    case 'graph': runCommand(app, 'graph:open'); break
    case 'canvas': void openCanvases(plugin, newTab); break
    case 'bookmarks': runCommand(app, 'bookmarks:open'); break
    case 'projects': void openProjects(plugin, newTab); break
    case 'tasks': void openTasks(plugin, newTab); break
  }
}

export class SidebarExtras {
  private readonly plugin: NotillaPlugin
  private readonly skin: ExplorerSkin
  private readonly lists = new Map<SkinParts, KeywordList>()
  private readonly gates = new Map<SkinParts, RenderGate>()
  private frame = 0
  private attachCount: number | null = null
  private canvasCount: number | null = null

  constructor(plugin: NotillaPlugin, skin: ExplorerSkin) {
    this.plugin = plugin
    this.skin = skin
  }

  start(): void {
    const p = this.plugin
    this.skin.onBuild = (parts) => this.build(parts)
    this.skin.onRemove = (parts) => this.drop(parts)
    const soon = () => this.schedule()
    const files = () => { this.attachCount = null; this.canvasCount = null; this.schedule() }
    p.register(p.store.onChange(soon))
    p.register(p.literature.onChange(soon))
    p.register(p.index.onChange(soon))
    p.register(p.projects.onChange(soon))
    p.register(p.inbox.onChange(soon))
    p.registerEvent(p.app.vault.on('create', files))
    p.registerEvent(p.app.vault.on('delete', files))
    p.registerEvent(p.app.vault.on('rename', files))
    p.registerEvent(p.app.workspace.on('active-leaf-change', soon))
    p.registerEvent(p.app.workspace.on('file-menu', (menu, file) => this.folderMenu(menu, file)))
    p.register(() => window.cancelAnimationFrame(this.frame))
    // Gedrückte Maus irgendwo losgelassen: aufgeschobenes Zeichnen nachholen
    const release = () => { for (const g of this.gates.values()) g.release() }
    p.registerDomEvent(window, 'pointerup', release)
    p.registerDomEvent(window, 'pointercancel', release)
  }

  private schedule(): void {
    window.cancelAnimationFrame(this.frame)
    this.frame = window.requestAnimationFrame(() => {
      for (const parts of this.skin.all()) this.gateOf(parts).run(() => this.render(parts))
    })
  }

  private gateOf(parts: SkinParts): RenderGate {
    let g = this.gates.get(parts)
    if (!g) { g = new RenderGate(); this.gates.set(parts, g) }
    return g
  }

  private build(parts: SkinParts): void {
    const gate = this.gateOf(parts)
    gate.reset()
    parts.top.addEventListener('pointerdown', () => gate.press())
    parts.top.createDiv({ cls: 'notilla-pins', attr: { role: 'list' } })
    const kw = parts.bottom.createDiv({ cls: 'notilla-skin-keywords' })
    this.resizeHandle(kw)
    this.render(parts)
  }

  private drop(parts: SkinParts): void {
    this.lists.get(parts)?.destroy()
    this.lists.delete(parts)
    this.gates.delete(parts)
  }

  private render(parts: SkinParts): void {
    if (!parts.top.isConnected) return
    this.renderPins(parts)
    this.renderKeywords(parts)
  }

  private renderPins(parts: SkinParts): void {
    const box = parts.top.querySelector<HTMLElement>('.notilla-pins')
    if (!box) return
    const s = this.plugin.store.data
    const folders = allFolders(this.plugin)
    const pins = visiblePins(s.sidebarPins, s.settings.literature, (p) => folderPath(p, folders) !== null, s.settings.inbox)
    const activeType = this.plugin.app.workspace.getMostRecentLeaf()?.view.getViewType() ?? ''
    // Nur neu bauen, wenn sich Pins, Zahlen oder der aktive Pin wirklich geändert haben
    const inboxN = s.settings.inbox ? this.plugin.inbox.count() : 0
    const key = JSON.stringify([inboxN, pins.map((id) => [id, pinLabel(id), ACTIVE_VIEW[id] === activeType])])
    if (!this.gateOf(parts).changed(key) && box.hasChildNodes()) return
    box.empty()
    for (const id of pins) {
      const row = box.createEl('button', { cls: 'notilla-pin', attr: { role: 'listitem', 'aria-label': pinLabel(id) } })
      if (ACTIVE_VIEW[id] !== undefined && ACTIVE_VIEW[id] === activeType) row.addClass('is-active')
      setIcon(row.createSpan({ cls: 'notilla-pin-icon' }), pinIcon(id))
      if (id === 'inbox' && inboxN > 0) {
        row.createSpan({ cls: 'notilla-pin-badge', text: inboxN > 99 ? '99+' : String(inboxN) })
        row.setAttr('aria-label', `Inbox, ${inboxN} neu`)
      }
      row.addEventListener('click', (ev) => openPin(this.plugin, id, ev, parts))
      longPressMenu(row)
      row.addEventListener('contextmenu', (ev) => {
        ev.preventDefault()
        const menu = new Menu()
        menu.addItem((i) => i.setTitle('Öffnen').setIcon(pinIcon(id)).onClick(() => openPin(this.plugin, id, null, parts)))
        menu.addItem((i) => i.setTitle('In Mehr verschieben').setIcon('arrow-down-to-line')
          .onClick(() => void this.setPins((list) => removePin(list, id))))
        const folder = pinTreeFolder(id, this.plugin.store.data.settings)
        if (folder !== null && this.plugin.app.vault.getAllFolders(false).some((f) => f.path.normalize('NFC') === folder)) {
          const shown = this.plugin.folders.isVisible(folder)
          menu.addItem((i) => i.setTitle(shown ? 'Ordner im Baum ausblenden' : 'Ordner im Baum zeigen').setIcon(shown ? 'eye-off' : 'eye')
            .onClick(() => void this.plugin.folders.set(folder, !shown)))
        }
        const customize = this.skin.onCustomize
        if (customize) menu.addItem((i) => i.setTitle('Seitenleiste anpassen …').setIcon('sliders-horizontal').onClick(customize))
        menu.showAtMouseEvent(ev)
      })
    }
    const more = box.createEl('button', { cls: 'notilla-pin notilla-skin-more', attr: { 'aria-label': 'Mehr' } })
    setIcon(more.createSpan({ cls: 'notilla-pin-icon' }), 'more-horizontal')
    more.addEventListener('click', (ev) => this.moreMenu(parts).showAtMouseEvent(ev))
  }

  private renderKeywords(parts: SkinParts): void {
    const box = parts.bottom.querySelector<HTMLElement>('.notilla-skin-keywords')
    if (!box) return
    const on = this.plugin.store.data.settings.widget
    const list = this.lists.get(parts)
    if (on && !list) {
      this.lists.set(parts, new KeywordList(this.plugin, box, {
        showLiterature: false,
        collapsible: true,
        onRemove: () => void this.setKeywordsShown(false),
      }))
    }
    if (!on && list) { list.destroy(); this.lists.delete(parts) }
    box.toggle(on)
    const h = this.plugin.store.data.settings.keywordsHeight
    box.toggleClass('has-height', h !== null)
    if (h !== null) box.style.setProperty('--notilla-kw-h', `${h}px`)
    else box.style.removeProperty('--notilla-kw-h')
  }

  private setKeywordsShown(on: boolean): Promise<void> {
    return this.plugin.store.update((d) => ({ ...d, settings: { ...d.settings, widget: on } }))
  }

  /**
   * Höhe der Stichworte ändern: am Griff über der Liste oder an der Kopfzeile „STICHWORTE“ nach oben oder unten ziehen.
   * Erst ab ein paar Pixeln Bewegung gilt es als Ziehen, ein normaler Klick auf den Kopf klappt weiter ein und aus.
   * Doppelklick auf den Griff: wieder automatische Höhe.
   */
  private resizeHandle(box: HTMLElement): void {
    const grip = box.createDiv({ cls: 'notilla-kw-grip', attr: { 'aria-label': 'Höhe der Stichworte ziehen', role: 'separator', 'aria-orientation': 'horizontal' } })
    grip.createDiv({ cls: 'notilla-kw-grip-bar' })
    box.addEventListener('pointerdown', (down) => {
      if (down.button !== 0) return
      const target = down.target instanceof Element ? down.target : null
      const onGrip = target?.closest('.notilla-kw-grip') !== null && target !== null
      const onHead = target?.closest('.notilla-widget-headrow') !== null && target !== null
      if (!onGrip && !onHead) return
      const list = box.querySelector<HTMLElement>('.notilla-widget-list')
      if (!list || box.querySelector('.notilla-widget.is-collapsed')) return
      if (onGrip) down.preventDefault()
      const startY = down.clientY
      const startH = list.getBoundingClientRect().height
      // Platz nach oben: was der Ordnerbaum hergeben kann, ohne ganz zu verschwinden
      const tree = box.closest('.view-content')?.querySelector<HTMLElement>('.nav-files-container')
      const room = tree?.getBoundingClientRect().height ?? window.innerHeight / 2
      const max = startH + Math.max(0, room - 120)
      let h = startH
      let dragging = onGrip
      if (dragging) { box.addClass('is-resizing'); grip.setPointerCapture(down.pointerId) }
      const move = (ev: PointerEvent) => {
        if (!dragging) {
          if (Math.abs(ev.clientY - startY) < 5) return
          dragging = true
          box.addClass('is-resizing')
          grip.setPointerCapture(ev.pointerId)
        }
        ev.preventDefault()
        h = clampKeywordsHeight(startH + (startY - ev.clientY), max)
        box.addClass('has-height')
        box.style.setProperty('--notilla-kw-h', `${h}px`)
      }
      const up = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', up)
        box.removeClass('is-resizing')
        if (!dragging) return
        // Der Klick nach dem Ziehen soll die Liste nicht einklappen
        if (onHead) box.addEventListener('click', (c) => { c.stopPropagation(); c.preventDefault() }, { capture: true, once: true })
        if (Math.abs(h - startH) < 2) return
        void this.plugin.store.update((d) => ({ ...d, settings: { ...d.settings, keywordsHeight: h } }))
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', up)
    })
    grip.addEventListener('dblclick', () => {
      void this.plugin.store.update((d) => ({ ...d, settings: { ...d.settings, keywordsHeight: null } }))
    })
  }

  /** Zahl neben dem Pin; null = keine. */
  private count(id: string): number | null {
    switch (id) {
      case 'literature': return this.plugin.literature.works().length
      case 'keywords': return this.plugin.index.entries().length
      case 'attachments': {
        if (this.attachCount === null) {
          const exclude = this.plugin.store.data.settings.excludeFolders
          this.attachCount = this.plugin.app.vault.getFiles().filter((f) => isAttachment(f.path, f.extension, exclude)).length
        }
        return this.attachCount
      }
      case 'canvas': {
        if (this.canvasCount === null) {
          const files = this.plugin.app.vault.getFiles().map((f) => ({ path: f.path, extension: f.extension, mtime: 0 }))
          this.canvasCount = canvasRows(files, this.plugin.store.data.settings.excludeFolders).length
        }
        return this.canvasCount
      }
      case 'projects': return this.plugin.projects.all().filter((p) => p.status === 'aktiv').length
      case 'tasks': return buildLists(this.plugin.projects.all(), this.plugin.projects.inbox(), today()).counts.heute
      default: return null
    }
  }

  private setPins(change: (pins: string[]) => string[]): Promise<void> {
    return this.plugin.store.update((d) => ({ ...d, sidebarPins: change(d.sidebarPins) }))
  }

  private moreMenu(parts: SkinParts): Menu {
    const menu = new Menu()
    const rest = morePins(this.plugin.store.data.sidebarPins, this.plugin.store.data.settings.literature, this.plugin.store.data.settings.inbox)
    if (rest.length === 0) menu.addItem((i) => i.setTitle('Alles ist oben angepinnt').setDisabled(true))
    for (const id of rest) {
      menu.addItem((i) => {
        i.setTitle(pinLabel(id)).setIcon(pinIcon(id))
        const sub = submenuOf(i)
        if (!sub) { i.onClick(() => openPin(this.plugin, id, null, parts)); return }
        sub.addItem((s) => s.setTitle('Öffnen').setIcon(pinIcon(id)).onClick(() => openPin(this.plugin, id, null, parts)))
        sub.addItem((s) => s.setTitle('Oben anpinnen').setIcon('pin').onClick(() => void this.setPins((list) => addPin(list, id))))
      })
    }
    menu.addSeparator()
    const kwOn = this.plugin.store.data.settings.widget
    menu.addItem((i) => i.setTitle(kwOn ? 'Stichworte unten ausblenden' : 'Stichworte unten zeigen').setIcon('tags')
      .onClick(() => void this.setKeywordsShown(!kwOn)))
    const customize = this.skin.onCustomize
    if (customize) {
      menu.addItem((i) => i.setTitle('Seitenleiste anpassen …').setIcon('sliders-horizontal').onClick(customize))
    }
    return menu
  }

  /** Rechtsklick auf einen Ordner im Baum: oben anpinnen oder lösen. */
  private folderMenu(menu: Menu, file: TAbstractFile): void {
    if (!(file instanceof TFolder) || file.isRoot() || !this.plugin.store.data.settings.sidebar) return
    const id = `folder:${file.path}`
    const pinned = this.plugin.store.data.sidebarPins.includes(id.normalize('NFC'))
    menu.addItem((i) => i.setTitle(pinned ? 'Nicht mehr oben anpinnen' : 'Oben anpinnen').setIcon('pin').setSection('action')
      .onClick(() => void this.setPins((list) => pinned ? removePin(list, id) : addPin(list, id))))
  }
}
