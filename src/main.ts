import { Menu, Notice, Platform, Plugin, TFile, TFolder, type TAbstractFile, type WorkspaceLeaf } from 'obsidian'
import { pinsFor, renamePath, renameSettings, togglePin } from './core/data.ts'
import { KeywordIndex } from './services/keyword-index.ts'
import { BarManager } from './bar/bottom-bar.ts'
import { FolderIcons } from './icons/folder-icons.ts'
import { SearchModal } from './search/search-modal.ts'
import { SearchStore } from './services/search-store.ts'
import { LiteratureStore } from './services/literature-store.ts'
import { NotillaSettingTab } from './settings-tab.ts'
import { setLiteratureFolder } from './core/keywords.ts'
import './bar/tools/links.ts'
import './bar/tools/toc.ts'
import './bar/tools/randnotiz.ts'
import './bar/tools/tasks.ts'
import './bar/tools/info.ts'
import './bar/tools/local-graph.ts'
import { MentionScanner } from './services/mention-scanner.ts'
import { Previews } from './services/preview.ts'
import { Store } from './services/store.ts'
import { KeywordPageView, type PageMemory } from './views/keyword-page-view.ts'
import { submenuOf } from './views/menu-util.ts'
import { KeywordWidget, placeWidget, VIEW_WIDGET } from './views/sidebar-widget.ts'
import { NewKeywordModal } from './views/new-keyword-modal.ts'
import { openOverview, VIEW_OVERVIEW, VIEW_PAGE } from './views/open.ts'
import { OverviewView } from './views/overview-view.ts'
import { LiteratureView } from './literature/literature-view.ts'
import { openLiterature, VIEW_LITERATURE, VIEW_WORK } from './literature/open.ts'
import { WorkView } from './literature/work-view.ts'
import { startRedirect } from './literature/redirect.ts'
import { registerRegal } from './literature/bases.ts'
import { applyAttachmentFolder } from './services/attachment-folder.ts'
import { applyNewFileLocation } from './services/new-file-location.ts'
import { renamePinFolder } from './core/sidebar-pins.ts'
import { migrateKeywords } from './services/keyword-migrate.ts'
import { disabledByUser } from './core/lifecycle.ts'
import { ExplorerSkin } from './sidebar/explorer-skin.ts'
import { SidebarExtras } from './sidebar/pins-view.ts'
import { CustomizeModal } from './sidebar/customize-modal.ts'
import { AttachmentsView } from './attachments/attachments-view.ts'
import { openAttachments, VIEW_ATTACHMENTS } from './attachments/open.ts'
import { CanvasesView } from './canvas/canvases-view.ts'
import { openProjects, VIEW_PROJECT, VIEW_PROJECTS } from './projects/open.ts'
import { ProjectView } from './projects/project-view.ts'
import { ProjectsView } from './projects/projects-view.ts'
import { NewProjectModal } from './projects/new-project-modal.ts'
import { QuickTaskModal } from './tasks/quick-modal.ts'
import { openTasks, VIEW_TASKS } from './tasks/open.ts'
import { TasksView } from './tasks/tasks-view.ts'
import { ProjectStore } from './services/project-store.ts'
import { openCanvases, VIEW_CANVASES } from './canvas/open.ts'
import { FolderVisibility } from './services/folder-visibility.ts'
import { InboxStore } from './services/inbox-store.ts'
import { SingleOpen } from './services/single-open.ts'
import { InboxView } from './inbox/inbox-view.ts'
import { openInbox, VIEW_INBOX } from './inbox/open.ts'

export default class NotillaPlugin extends Plugin {
  store = new Store(this, () => {
    // Nicht bei jedem Fehlschlag einzeln melden (z. B. volles iCloud)
    const now = Date.now()
    if (now - this.saveErrorAt < 30_000) return
    this.saveErrorAt = now
    new Notice('Notilla konnte seine Einstellungen nicht speichern. Die letzte Änderung geht beim Neustart verloren.')
  })
  private saveErrorAt = 0
  index = new KeywordIndex(this.app, this.store)
  previews = new Previews(this.app)
  mentions = new MentionScanner(this.app)
  /** Suche, Sortierung, Reiter, Chips und Scrollstand je Stichwort, nur im Speicher. */
  pageMemory = new Map<string, PageMemory>()
  bars = new BarManager(this)
  folderIcons = new FolderIcons(this)
  /** Ordner im Ordnerbaum ein- und ausblenden. */
  folders = new FolderVisibility(this)
  /** Jede Notiz nur einmal offen. */
  singleOpen = new SingleOpen(this)
  search = new SearchStore(this)
  literature = new LiteratureStore(this)
  projects = new ProjectStore(this.app, this.store)
  /** Notizen im Inbox-Ordner. */
  inbox = new InboxStore(this.app, this.store)
  /** Dateiliste im Notilla-Stil, nur am Mac. */
  skin: ExplorerSkin | null = null

  private litRibbon: HTMLElement | null = null
  private inboxRibbon: HTMLElement | null = null

  /** Dauer von onload in ms (zum Messen, Befehl „Stichworte zählen (Test)“). */
  loadMs = 0

  /** Einstellungen anwenden, die nicht beim Zeichnen gelesen werden. */
  private applySettings(): void {
    const s = this.store.data.settings
    setLiteratureFolder(s.literatureFolder)
    this.search.index.options = { fuzzy: s.fuzzy, stopwords: s.stopwords }
    document.body.toggleClass('notilla-no-bar', !s.bar)
    document.body.toggleClass('notilla-no-save', !s.saveState)
    document.body.toggleClass('notilla-no-icons', !s.icons)
    this.litRibbon?.toggle(s.literature)
    this.inboxRibbon?.toggle(s.inbox)
  }

  override async onload(): Promise<void> {
    const started = performance.now()
    await this.store.load()
    this.index.start((ref) => this.registerEvent(ref), (cb) => this.register(cb))
    this.projects.start((ref) => this.registerEvent(ref), (cb) => this.register(cb))
    this.inbox.start((ref) => this.registerEvent(ref), (cb) => this.register(cb))
    this.registerView(VIEW_INBOX, (leaf) => new InboxView(leaf, this))
    this.addCommand({ id: 'open-inbox', name: 'Inbox öffnen', checkCallback: (checking) => {
      if (!this.store.data.settings.inbox) return false
      if (!checking) void openInbox(this, false)
      return true
    } })
    this.registerView(VIEW_OVERVIEW, (leaf) => new OverviewView(leaf, this))
    this.registerView(VIEW_PAGE, (leaf) => new KeywordPageView(leaf, this))
    this.registerView(VIEW_WIDGET, (leaf) => new KeywordWidget(leaf, this))
    this.app.workspace.onLayoutReady(() => {
      if (this.store.data.settings.widget && this.store.data.setup !== 'ask' && !this.widgetInSidebar()) void placeWidget(this)
      this.syncWidgetLeaf()
      this.register(this.store.onChange(() => this.syncWidgetLeaf()))
      if (this.store.data.settings.attachmentsFixed) void applyAttachmentFolder(this)
      if (this.store.data.settings.inbox) void applyNewFileLocation(this)
      if (this.store.data.setup === 'ask') void this.askSetup()
    })
    this.applySettings()
    this.register(this.store.onChange(() => this.applySettings()))
    this.register(() => document.body.removeClass('notilla-no-bar', 'notilla-no-save', 'notilla-no-icons'))
    this.addSettingTab(new NotillaSettingTab(this.app, this))
    this.addCommand({
      id: 'show-widget',
      name: 'Stichwort-Widget zeigen',
      callback: async () => {
        if (this.widgetInSidebar()) { new Notice('Die Stichworte stehen unten in der Dateiliste.'); return }
        const ws = this.app.workspace
        let leaf: WorkspaceLeaf | undefined = ws.getLeavesOfType(VIEW_WIDGET)[0]
        if (!leaf) {
          const explorer = ws.getLeavesOfType('file-explorer')[0]
          leaf = (explorer ? ws.createLeafBySplit(explorer, 'horizontal') : ws.getLeftLeaf(false)) ?? undefined
          await leaf?.setViewState({ type: VIEW_WIDGET, active: true })
        }
        if (leaf) await ws.revealLeaf(leaf)
      },
    })
    this.bars.start()
    this.folderIcons.start()
    this.folders.start()
    this.singleOpen.start()
    {
      // Seitenleiste am Mac und am iPhone (Oscar, 09.12.: am iPhone war vom Plugin nichts zu sehen)
      this.skin = new ExplorerSkin(this)
      this.skin.onCustomize = () => new CustomizeModal(this).open()
      new SidebarExtras(this, this.skin).start()
      this.skin.start()
      this.addCommand({ id: 'customize-sidebar', name: 'Seitenleiste anpassen', callback: () => new CustomizeModal(this).open() })
    }
    this.search.start()
    this.literature.start((ref) => this.registerEvent(ref))
    this.registerView(VIEW_LITERATURE, (leaf) => new LiteratureView(leaf, this))
    this.registerView(VIEW_WORK, (leaf) => new WorkView(leaf, this))
    startRedirect(this)
    if (__NOTILLA_DEV__) this.addCommand({
      id: 'measure-literature',
      name: 'Literatur messen (Test)',
      callback: () => {
        const t = performance.now()
        const n = this.literature.works().length
        const read = performance.now() - t
        const z = this.literature.zettelTotal()
        new Notice(`Literatur: ${n} Werke, ${z} Zettel, gelesen in ${Math.round(read)} ms (zweiter Aufruf aus dem Speicher)`)
      },
    })
    registerRegal(this)
    {
      this.registerView(VIEW_ATTACHMENTS, (leaf) => new AttachmentsView(leaf, this))
      this.addCommand({ id: 'open-attachments', name: 'Anhänge öffnen', callback: () => void openAttachments(this, false) })
      this.registerView(VIEW_CANVASES, (leaf) => new CanvasesView(leaf, this))
      this.addCommand({ id: 'open-canvases', name: 'Canvas öffnen', callback: () => void openCanvases(this, false) })
      this.registerView(VIEW_PROJECTS, (leaf) => new ProjectsView(leaf, this))
      this.registerView(VIEW_PROJECT, (leaf) => new ProjectView(leaf, this))
      this.registerView(VIEW_TASKS, (leaf) => new TasksView(leaf, this))
      this.addCommand({ id: 'open-tasks', name: 'Aufgaben öffnen', callback: () => void openTasks(this, false) })
      this.addCommand({ id: 'open-projects', name: 'Projekte öffnen', callback: () => void openProjects(this, false) })
      this.addCommand({ id: 'new-project', name: 'Neues Projekt', callback: () => new NewProjectModal(this).open() })
      this.addCommand({ id: 'new-task', name: 'Neue Aufgabe', callback: () => new QuickTaskModal(this).open() })
    }
    this.addCommand({
      id: 'open-literature',
      name: 'Literatur öffnen',
      checkCallback: (checking) => {
        if (!this.store.data.settings.literature) return false
        if (!checking) void openLiterature(this, null, false)
        return true
      },
    })
    this.addCommand({
      id: 'search',
      name: 'Suchen',
      callback: () => new SearchModal(this).open(),
    })
    if (__NOTILLA_DEV__) this.addCommand({
      id: 'measure-search',
      name: 'Suchverzeichnis messen (Test)',
      callback: () => {
        const p = this.search.progress()
        new Notice(this.search.ready
          ? `Suchverzeichnis: ${this.search.index.size} Notizen, aufgebaut in ${Math.round(this.search.buildMs)} ms`
          : `Suchverzeichnis wird aufgebaut … ${p.done} von ${p.total}`)
      },
    })
    this.addCommand({
      id: 'add-keyword',
      name: 'Stichwort hinzufügen',
      checkCallback: (checking) => {
        const bar = this.bars.active()
        if (!bar) return false
        if (!checking) bar.keywords.focus()
        return true
      },
    })
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
      if (file instanceof TFile && file.extension === 'md') this.pinMenu(menu, file)
    }))
    this.addCommand({ id: 'setup', name: 'Einrichten: was das Plugin an Obsidian ändern darf', callback: () => {
      void import('./views/setup-modal.ts').then((m) => new m.SetupModal(this).open())
    } })
    this.addCommand({ id: 'open-keywords', name: 'Stichworte öffnen', callback: () => void openOverview(this, false) })
    this.addCommand({ id: 'migrate-keywords', name: 'Stichworte: alte Eigenschaft „schlagwörter“ umstellen', callback: () => migrateKeywords(this) })
    this.addCommand({ id: 'new-keyword', name: 'Neues Stichwort', callback: () => new NewKeywordModal(this).open() })
    if (__NOTILLA_DEV__) this.addCommand({
      id: 'count-keywords',
      name: 'Stichworte zählen (Test)',
      callback: () => {
        const t = performance.now()
        const n = this.index.entries().length
        new Notice(`${n} Stichworte, gebaut in ${Math.round(performance.now() - t)} ms · Plugin-Start ${Math.round(this.loadMs)} ms`)
      },
    })
    this.registerEvent(this.app.vault.on('rename', (file: TAbstractFile, oldPath: string) => {
      if (!(file instanceof TFile || file instanceof TFolder)) return
      if (this.touches(oldPath)) void this.store.update((d) => renamePath(d, oldPath, file.path))
      // Ordner- und Notiz-Einstellungen (Literatur, Anhänge, Projekte, Inbox …) folgen dem Umbenennen
      // In der Warteschlange entscheiden (frischer Stand): zwei schnelle Umbenennungen hintereinander gehen sonst verloren
      let moved = false
      void this.store.update((d) => {
        const next = renameSettings(d, oldPath, file.path)
        moved = next !== d
        return next
      }).then(() => {
        if (!moved) return
        if (this.store.data.settings.attachmentsFixed) void applyAttachmentFolder(this)
        if (this.store.data.settings.inbox) void applyNewFileLocation(this)
      })
      if (file instanceof TFolder) {
        const pins = renamePinFolder(this.store.data.sidebarPins, oldPath, file.path)
        if (pins.join('\n') !== this.store.data.sidebarPins.join('\n')) {
          void this.store.update((d) => ({ ...d, sidebarPins: renamePinFolder(d.sidebarPins, oldPath, file.path) }))
        }
      }
    }))
    // Kein Aufräumen bei „delete“: ein Umbenennen auf dem anderen Gerät kommt hier oft als Löschen an, bevor dessen
    // data.json da ist; Pins und Icons ohne Datei stören nicht (Prüfung Teil 1, I-1)
    this.addRibbon()
    this.loadMs = performance.now() - started
  }

  /** Neuer Tresor: einmal fragen, was das Plugin an Obsidian ändern darf (Oscar, 10.12.). */
  private async askSetup(): Promise<void> {
    // data.json kann per iCloud noch kommen: zweimal mit Abstand nachsehen, bevor gefragt wird
    for (const wait of [0, 4000]) {
      if (wait > 0) await new Promise((r) => window.setTimeout(r, wait))
      await this.store.load()
      if (this.store.data.setup !== 'ask') return
    }
    const { SetupModal } = await import('./views/setup-modal.ts')
    new SetupModal(this).open()
  }

  /**
   * Beim Abschalten Obsidians Einstellungen zurückstellen (Anhang-Ordner, Ort neuer Notizen; Oscar, 10.12.).
   * Obsidian entlädt auch beim Update und Neuladen; erst kurz danach steht fest, ob der Nutzer abgeschaltet hat.
   */
  override onunload(): void {
    const plugins = (this.app as unknown as { plugins?: { enabledPlugins?: unknown; plugins?: unknown } }).plugins
    const id = this.manifest.id
    window.setTimeout(() => {
      if (!disabledByUser(plugins?.enabledPlugins, id, plugins?.plugins)) return
      void (async () => {
        await (await import('./services/attachment-folder.ts')).restoreAttachmentFolder(this)
        await (await import('./services/new-file-location.ts')).restoreNewFileLocation(this)
      })().catch((e: unknown) => console.error('Notilla: Zurückstellen beim Abschalten fehlgeschlagen', e))
    }, 1000)
  }

  /** Alle Notilla-Seiten als Symbole in Obsidians Leiste ganz links (Entwurf R1), in dieser Reihenfolge. */
  private addRibbon(): void {
    const tab = (ev: MouseEvent) => ev.metaKey || ev.ctrlKey
    const s = this.store.data.settings
    this.inboxRibbon = this.addRibbonIcon('inbox', 'Inbox öffnen', (ev) => void openInbox(this, tab(ev)))
    this.inboxRibbon.toggle(s.inbox)
    this.litRibbon = this.addRibbonIcon('library', 'Literatur öffnen', (ev) => void openLiterature(this, null, tab(ev)))
    this.litRibbon.toggle(s.literature)
    this.addRibbonIcon('tags', 'Stichworte öffnen', (ev) => void openOverview(this, tab(ev)))
    this.addRibbonIcon('folder-kanban', 'Projekte öffnen', (ev) => void openProjects(this, tab(ev)))
    this.addRibbonIcon('square-check', 'Aufgaben öffnen', (ev) => void openTasks(this, tab(ev)))
    this.addRibbonIcon('paperclip', 'Anhänge öffnen', (ev) => void openAttachments(this, tab(ev)))
    this.addRibbonIcon('layout-dashboard', 'Canvas öffnen', (ev) => void openCanvases(this, tab(ev)))
    this.addRibbonIcon('search', 'Suchen', () => new SearchModal(this).open())
  }

  /** Stehen die Stichworte in der Notilla-Seitenleiste statt im eigenen Bereich? */
  widgetInSidebar(): boolean {
    return this.store.data.settings.sidebar
  }

  private lastInSidebar: boolean | null = null

  /** Eigener Stichwort-Bereich zu, solange die Seitenleiste die Stichworte zeigt; wieder auf, wenn sie aus ist. */
  private syncWidgetLeaf(): void {
    const inSidebar = this.widgetInSidebar()
    if (inSidebar === this.lastInSidebar) return
    const first = this.lastInSidebar === null
    this.lastInSidebar = inSidebar
    const ws = this.app.workspace
    if (inSidebar) { ws.getLeavesOfType(VIEW_WIDGET).forEach((l) => l.detach()); return }
    if (first || !this.store.data.settings.widget || ws.getLeavesOfType(VIEW_WIDGET).length > 0) return
    const explorer = ws.getLeavesOfType('file-explorer')[0]
    const leaf = explorer ? ws.createLeafBySplit(explorer, 'horizontal') : ws.getLeftLeaf(false)
    void leaf?.setViewState({ type: VIEW_WIDGET, active: false })
  }

  override async onExternalSettingsChange(): Promise<void> {
    await this.store.onExternal()
  }

  /** „Als Einstieg anpinnen“ / „Einstieg entfernen“ im Datei-Menü; bei mehreren Stichworten „Für welches Stichwort?“. */
  private pinMenu(menu: Menu, file: TFile): void {
    const names = this.index.keywordsOf(file.path).map((k) => this.index.entry(k)?.name ?? k)
    if (names.length === 0) return
    const pinned = (name: string) => pinsFor(this.store.data, name).includes(file.path.normalize('NFC'))
    const toggle = (name: string) => void this.store.update((d) => togglePin(d, name, file.path))
    if (names.length === 1) {
      const name = names[0] as string
      menu.addItem((i) => i.setTitle(pinned(name) ? 'Einstieg entfernen' : 'Als Einstieg anpinnen').setIcon('pin').setSection('action').onClick(() => toggle(name)))
      return
    }
    let sub: Menu | null = null
    menu.addItem((i) => {
      i.setTitle('Als Einstieg anpinnen').setIcon('pin').setSection('action')
      sub = submenuOf(i)
    })
    const target: Menu = sub ?? menu
    if (sub) target.addItem((i) => i.setTitle('Für welches Stichwort?').setDisabled(true))
    for (const name of names) {
      target.addItem((i) => i.setTitle(sub ? name : `Einstieg für „${name}“`).setIcon('tag').setChecked(pinned(name)).setSection('action').onClick(() => toggle(name)))
    }
  }

  /** Nur speichern, wenn Pins oder Icons den Pfad betreffen (sonst schriebe jedes Umbenennen data.json). */
  private touches(path: string): boolean {
    const p = path.normalize('NFC')
    const hit = (x: string) => x === p || x.startsWith(p + '/')
    const d = this.store.data
    return Object.keys(d.icons).some(hit) || Object.values(d.keywordPins).some((list) => list.some(hit))
  }
}
