// Einstellungen → Notilla: ein Abschnitt je Funktion.
import { Modal, Notice, Platform, PluginSettingTab, Setting, setIcon, TFolder, type App, type WorkspaceLeaf } from 'obsidian'
import { SEARCH_SCOPES, TOOL_KINDS, type SearchScopeId, type Settings } from './core/data.ts'
import { SCOPES } from './core/search/palette.ts'
import { TOOLS } from './bar/tools/registry.ts'
import type NotillaPlugin from './main.ts'
import { VIEW_WIDGET } from './views/sidebar-widget.ts'

class ConfirmModal extends Modal {
  private readonly text: string
  private readonly action: string
  private readonly onYes: () => void

  constructor(app: App, text: string, action: string, onYes: () => void) {
    super(app)
    this.text = text
    this.action = action
    this.onYes = onYes
  }
  override onOpen(): void {
    this.setTitle(this.action)
    this.contentEl.createEl('p', { text: this.text })
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText('Abbrechen').onClick(() => this.close()))
      .addButton((b) => b.setButtonText(this.action).setWarning().onClick(() => { this.close(); this.onYes() }))
  }
}

export class NotillaSettingTab extends PluginSettingTab {
  private readonly plugin: NotillaPlugin

  constructor(app: App, plugin: NotillaPlugin) {
    super(app, plugin)
    this.plugin = plugin
  }

  private get s(): Settings { return this.plugin.store.data.settings }

  private set(patch: Partial<Settings>, redraw = false): Promise<void> {
    return this.plugin.store.update((d) => ({ ...d, settings: { ...d.settings, ...patch } })).then(() => { if (redraw) this.display() })
  }

  override display(): void {
    const el = this.containerEl
    el.empty()
    this.keywords(el)
    this.literature(el)
    this.attachments(el)
    this.tabs(el)
    this.inbox(el)
    this.sidebar(el)
    this.folderTree(el)
    this.bar(el)
    this.icons(el)
    this.search(el)
  }

  private keywords(el: HTMLElement): void {
    new Setting(el).setName('Stichworte').setHeading()
    new Setting(el)
      .setName('Stichwort-Widget in der Seitenleiste')
      .setDesc('Liste der Stichworte unter den Ordnern.')
      .addToggle((t) => t.setValue(this.s.widget).onChange(async (v) => {
        await this.set({ widget: v })
        await this.showWidget(v)
      }))
    new Setting(el)
      .setName('Name der Eigenschaft')
      .setDesc('Stichworte stehen in der Eigenschaft „stichworte“. Notizen mit der alten Eigenschaft „schlagwörter“ aus Notilla werden weiter gelesen und beim nächsten Ändern umgestellt.')
      .addButton((b) => b.setButtonText('Alle umstellen …').onClick(() => {
        void import('./services/keyword-migrate.ts').then((m) => m.migrateKeywords(this.plugin))
      }))
  }

  private sidebar(el: HTMLElement): void {
    new Setting(el).setName('Seitenleiste').setHeading()
    new Setting(el)
      .setName('Seitenleiste im Notilla-Stil')
      .setDesc('Knöpfe für neue Notiz und neuen Ordner, angepinnte Bereiche, Stichworte und „Mehr“ unten. Aus: Obsidians Dateiliste wie gewohnt.')
      .addToggle((t) => t.setValue(this.s.sidebar).onChange((v) => void this.set({ sidebar: v })))
    new Setting(el)
      .setName('Seitenleiste anpassen')
      .setDesc('Was oben angepinnt ist und in welcher Reihenfolge.')
      .addButton((b) => b.setButtonText('Anpassen …').onClick(() => {
        void import('./sidebar/customize-modal.ts').then((m) => new m.CustomizeModal(this.plugin).open())
      }))
  }

  private tabs(el: HTMLElement): void {
    new Setting(el).setName('Tabs').setHeading()
    new Setting(el)
      .setName('Jede Notiz nur einmal offen')
      .setDesc('Ist eine Notiz schon in einem Tab offen, springst du zu diesem Tab, statt sie ein zweites Mal zu öffnen. Ersetzt das Plugin Mononote, das dann aus sein sollte.')
      .addToggle((t) => t.setValue(this.s.singleOpen).onChange((v) => void this.set({ singleOpen: v })))
  }

  private inbox(el: HTMLElement): void {
    new Setting(el).setName('Inbox').setHeading()
    const location = async (): Promise<void> => {
      const m = await import('./services/new-file-location.ts')
      await m.applyNewFileLocation(this.plugin)
    }
    new Setting(el)
      .setName('Inbox einschalten')
      .setDesc('Ein Ordner sammelt alle neuen Notizen. Die Inbox-Seite zeigt sie, bis du sie einsortierst. Das Plugin stellt dafür Obsidians „Standardort für neue Notizen“ um. Aus stellt Obsidians alten Wert wieder her.')
      .addToggle((t) => t.setValue(this.s.inbox).onChange(async (v) => {
        await this.set({ inbox: v })
        if (v) {
          if (!this.plugin.store.data.inboxPinAdded) {
            const { withInboxPin } = await import('./core/sidebar-pins.ts')
            await this.plugin.store.update((d) => ({ ...d, sidebarPins: withInboxPin(d.sidebarPins), inboxPinAdded: true }))
          }
          await location()
        } else {
          await (await import('./services/new-file-location.ts')).restoreNewFileLocation(this.plugin)
        }
        this.display()
      }))
    if (!this.s.inbox) return
    new Setting(el)
      .setName('Ordner der Inbox')
      .setDesc('Fehlt der Ordner, legt das Plugin ihn an.')
      .addText((t) => {
        t.setPlaceholder('Inbox').setValue(this.s.inboxFolder)
        t.inputEl.addEventListener('blur', async () => {
          if (t.getValue().trim() === this.s.inboxFolder) return
          await this.set({ inboxFolder: t.getValue() })
          t.setValue(this.s.inboxFolder)
          await location()
        })
      })
    new Setting(el)
      .setName('Neue Notizen anlegen in')
      .addDropdown((d) => d
        .addOption('inbox', 'Inbox')
        .addOption('root', 'Direkt im Tresor')
        .addOption('folder', 'Anderer Ordner')
        .setValue(this.s.newNotesIn)
        .onChange(async (v) => {
          const next = v === 'root' || v === 'folder' ? v : 'inbox'
          await this.set({ newNotesIn: next }, true)
          await location()
        }))
    if (this.s.newNotesIn !== 'folder') return
    new Setting(el)
      .setName('Anderer Ordner')
      .setDesc('Leer heißt: direkt im Tresor.')
      .addText((t) => {
        t.setPlaceholder('Notizen').setValue(this.s.newNotesFolder)
        t.inputEl.addEventListener('blur', async () => {
          if (t.getValue().trim() === this.s.newNotesFolder) return
          await this.set({ newNotesFolder: t.getValue() })
          t.setValue(this.s.newNotesFolder)
          await location()
        })
      })
  }

  /** Aufgeklappte Ordner in „Ordner im Ordnerbaum“, nur solange die Einstellungen offen sind. */
  private readonly openFolders = new Set<string>()

  private folderTree(el: HTMLElement): void {
    new Setting(el).setName('Ordner im Ordnerbaum').setHeading()
    new Setting(el)
      .setName('Plugin-Ordner von selbst ausblenden')
      .setDesc('Literatur, Projekte, Canvas, Anhänge und Tagesnotizen stehen nicht im Ordnerbaum, weil du sie über ihr Symbol öffnest. Aus: alle Ordner bleiben sichtbar, außer du schaltest unten einzelne aus.')
      .addToggle((t) => t.setValue(this.s.hideFolders).onChange((v) => void this.set({ hideFolders: v }, true)))
    el.createEl('p', {
      cls: 'setting-item-description notilla-folder-tree-desc',
      text: 'Schalter an heißt: Der Ordner steht im Ordnerbaum. Ordner mit eigenem Symbol sind anfangs aus, weil du sie über ihr Symbol öffnest. Neue Ordner erscheinen hier von selbst und sind an. Ein ausgeblendeter Ordner bleibt im Tresor, die Suche findet seine Notizen weiter.',
    })
    const box = el.createDiv({ cls: 'notilla-folder-tree' })
    const special = new Map(this.plugin.folders.special().map((f) => [f.path, f.label]))
    const draw = (): void => {
      box.empty()
      this.folderRows(box, this.plugin.app.vault.getRoot(), 0, false, special, draw)
    }
    draw()
  }

  private folderRows(box: HTMLElement, parent: TFolder, depth: number, parentHidden: boolean, special: Map<string, string>, redraw: () => void): void {
    const folders = parent.children
      .filter((c): c is TFolder => c instanceof TFolder && !c.name.startsWith('.'))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    for (const f of folders) {
      const path = f.path.normalize('NFC')
      const shown = this.plugin.folders.isVisible(path)
      const hasKids = f.children.some((c) => c instanceof TFolder && !c.name.startsWith('.'))
      const open = this.openFolders.has(path)
      const row = new Setting(box).setClass('notilla-folder-row')
      row.settingEl.style.setProperty('--notilla-depth', String(depth))
      if (parentHidden) row.settingEl.addClass('is-under-hidden')
      const name = row.nameEl
      const fold = name.createSpan({ cls: 'notilla-folder-fold' })
      if (hasKids) {
        setIcon(fold, open ? 'chevron-down' : 'chevron-right')
        fold.setAttr('role', 'button')
        fold.setAttr('aria-label', open ? 'Zuklappen' : 'Aufklappen')
        fold.setAttr('aria-expanded', String(open))
        fold.tabIndex = 0
        const toggle = (): void => { if (open) this.openFolders.delete(path); else this.openFolders.add(path); redraw() }
        fold.addEventListener('click', toggle)
        fold.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle() } })
      }
      setIcon(name.createSpan({ cls: 'notilla-folder-icon' }), 'folder')
      name.createSpan({ text: f.name })
      const label = special.get(path)
      if (label !== undefined) name.createSpan({ cls: 'notilla-folder-tag', text: `Symbol: ${label}` })
      if (parentHidden) row.setDesc('Mit dem Elternordner ausgeblendet.')
      row.addToggle((t) => t.setValue(shown).setTooltip(shown ? 'Im Ordnerbaum sichtbar' : 'Ausgeblendet')
        .onChange(async (v) => { await this.plugin.folders.set(path, v); redraw() }))
      if (hasKids && open) this.folderRows(box, f, depth + 1, parentHidden || !shown, special, redraw)
    }
  }

  private attachments(el: HTMLElement): void {
    new Setting(el).setName('Anhänge').setHeading()
    new Setting(el)
      .setName('Anhänge immer in einen festen Ordner')
      .setDesc('Neue Anhänge landen immer in diesem Ordner. Das Plugin überschreibt dafür Obsidians Einstellung „Ordner für neue Anhänge“, auch wenn du sie dort änderst. Aus stellt Obsidians alten Wert wieder her.')
      .addToggle((t) => t.setValue(this.s.attachmentsFixed).onChange(async (v) => {
        await this.set({ attachmentsFixed: v })
        const m = await import('./services/attachment-folder.ts')
        await (v ? m.applyAttachmentFolder(this.plugin) : m.restoreAttachmentFolder(this.plugin))
      }))
    new Setting(el)
      .setName('Anhänge-Ordner')
      .setDesc('Fehlt der Ordner, legt das Plugin ihn an.')
      .addText((t) => {
        t.setPlaceholder('Anhänge').setValue(this.s.attachmentFolder)
        t.inputEl.addEventListener('blur', async () => {
          if (t.getValue().trim() === this.s.attachmentFolder) return
          await this.set({ attachmentFolder: t.getValue() })
          t.setValue(this.s.attachmentFolder)
          if (this.s.attachmentsFixed) await (await import('./services/attachment-folder.ts')).applyAttachmentFolder(this.plugin)
        })
      })
    new Setting(el)
      .setName('Canvas-Ordner')
      .setDesc('Hier landet „Neues Canvas“ auf der Canvas-Seite. Fehlt der Ordner, legt das Plugin ihn an.')
      .addText((t) => {
        t.setPlaceholder('Spaces').setValue(this.s.canvasFolder)
        t.inputEl.addEventListener('blur', async () => {
          if (t.getValue().trim() === this.s.canvasFolder) return
          await this.set({ canvasFolder: t.getValue() })
          t.setValue(this.s.canvasFolder)
        })
      })
    new Setting(el).setName('Projekte und Aufgaben').setHeading()
    new Setting(el)
      .setName('Projektordner')
      .setDesc('Jedes Projekt ist ein Ordner darin mit einer Notiz gleichen Namens.')
      .addText((t) => {
        t.setPlaceholder('Projekte').setValue(this.s.projectFolder)
        t.inputEl.addEventListener('blur', async () => {
          if (t.getValue().trim() === this.s.projectFolder) return
          await this.set({ projectFolder: t.getValue() })
          t.setValue(this.s.projectFolder)
        })
      })
    new Setting(el)
      .setName('Eingangsnotiz')
      .setDesc('Hier landen Aufgaben ohne Projekt.')
      .addText((t) => {
        t.setPlaceholder('Aufgaben.md').setValue(this.s.inboxNote)
        t.inputEl.addEventListener('blur', async () => {
          if (t.getValue().trim() === this.s.inboxNote) return
          await this.set({ inboxNote: t.getValue() })
          t.setValue(this.s.inboxNote)
        })
      })
  }

  private literature(el: HTMLElement): void {
    new Setting(el).setName('Literatur').setHeading()
    new Setting(el)
      .setName('Literatur an')
      .setDesc('Bücher, Filme, Serien, Podcasts und Artikel mit Regal und Werkseite. Aus: kein Symbol, kein Befehl, kein Eintrag in der Seitenleiste.')
      .addToggle((t) => t.setValue(this.s.literature).onChange((v) => void this.set({ literature: v })))
    new Setting(el)
      .setName('Literatur-Ordner')
      .setDesc('Notizen direkt in diesem Ordner sind Werke. Auf den Stichwortseiten zählen sie als Werke, nicht als Notizen.')
      .addText((t) => {
        // Erst beim Verlassen speichern: jeder Tastendruck hätte die ganze Literatur neu eingelesen
        t.setPlaceholder('Literatur').setValue(this.s.literatureFolder)
        t.inputEl.addEventListener('blur', async () => {
          if (t.getValue().trim() === this.s.literatureFolder) return
          await this.set({ literatureFolder: t.getValue() })
          t.setValue(this.s.literatureFolder)
        })
      })
    new Setting(el)
      .setName('Ordner für neue Zettel')
      .setDesc('Hier landen Zettel, die du auf der Seite einer Quelle anlegst. Leer: der Ordner „Zettelkasten“ oben im Tresor (oder einer, dessen Name auf „Zettelkasten“ endet), sonst die oberste Ebene.')
      .addText((t) => {
        t.setPlaceholder('automatisch').setValue(this.s.zettelFolder)
        t.inputEl.addEventListener('blur', async () => {
          if (t.getValue().trim() === this.s.zettelFolder) return
          await this.set({ zettelFolder: t.getValue() })
          t.setValue(this.s.zettelFolder)
        })
      })
    new Setting(el)
      .setName('Start-Ansicht')
      .setDesc('So öffnet sich eine Seite, für die du noch nichts umgestellt hast.')
      .addDropdown((d) => d.addOption('shelf', 'Regal').addOption('list', 'Liste').setValue(this.s.literatureView)
        .onChange((v) => void this.set({ literatureView: v === 'list' ? 'list' : 'shelf' })))
    new Setting(el)
      .setName('Werke als Werkseite öffnen')
      .setDesc('Ein Werk öffnet sich immer als Werkseite, egal ob aus der Dateiliste, über einen Link oder die Suche. Den Text gibt es über „⋯ → Notiz bearbeiten“.')
      .addToggle((t) => t.setValue(this.s.worksAsPage).onChange((v) => void this.set({ worksAsPage: v })))
    new Setting(el)
      .setName('Literatur.base neu anlegen')
      .setDesc('Schreibt die Bases-Datei im Literatur-Ordner neu, mit den Ansichten „Regal“ und „Tabelle“. Eigene Änderungen daran gehen verloren.')
      .addButton((b) => b.setButtonText('Neu anlegen').onClick(() => {
        new ConfirmModal(this.app, 'Literatur.base wird mit dem Standard überschrieben. Deine Werke bleiben unverändert.', 'Neu anlegen', () => {
          void import('./literature/bases.ts').then(async (m) => {
            await m.ensureBaseFile(this.plugin, true)
            new Notice('Literatur.base neu angelegt.')
          })
        }).open()
      }))
  }

  private bar(el: HTMLElement): void {
    new Setting(el).setName('Untere Leiste').setHeading()
    new Setting(el)
      .setName('Leiste unter den Notizen zeigen')
      .addToggle((t) => t.setValue(this.s.bar).onChange((v) => void this.set({ bar: v })))
    new Setting(el)
      .setName('Speicherstand zeigen')
      .setDesc('„Alle Änderungen gespeichert“ und „Bearbeitet am …“ rechts in der Leiste.')
      .addToggle((t) => t.setValue(this.s.saveState).onChange((v) => void this.set({ saveState: v })))
    new Setting(el)
      .setName('Ansicht der Werkzeuge')
      .setDesc('Gilt für jedes Werkzeug, bis du es im Werkzeug selbst umstellst.')
      .addDropdown((d) => d.addOption('tiles', 'Kacheln').addOption('list', 'Liste').setValue(this.s.toolStyle)
        .onChange((v) => void this.set({ toolStyle: v === 'list' ? 'list' : 'tiles' })))
    new Setting(el)
      .setName('Höhe des Werkzeug-Fachs')
      .setDesc('Anteil der Notiz, den ein offenes Werkzeug einnimmt.')
      .addSlider((sl) => sl.setLimits(20, 80, 5).setValue(Math.round(this.plugin.store.data.drawerRatio * 100)).setDynamicTooltip()
        .onChange((v) => void this.plugin.store.update((d) => ({ ...d, drawerRatio: v / 100 }))))

    new Setting(el).setName('Werkzeuge in der Leiste').setDesc('Was in der zweiten Zeile steht und in welcher Reihenfolge. Der Rest steht unter „Mehr“.')
    const tools = this.plugin.store.data.tools
    const order = [...tools, ...TOOL_KINDS.filter((k) => !tools.includes(k))]
    for (const kind of order) {
      const meta = TOOLS.find((t) => t.kind === kind)
      if (!meta) continue
      const on = tools.includes(kind)
      const i = tools.indexOf(kind)
      const row = new Setting(el).setName(meta.title).setClass('notilla-setting-tool')
      if (on) {
        row.addExtraButton((b) => b.setIcon('arrow-up').setTooltip('Nach vorn').setDisabled(i === 0)
          .onClick(() => void this.moveTool(kind, -1)))
        row.addExtraButton((b) => b.setIcon('arrow-down').setTooltip('Nach hinten').setDisabled(i === tools.length - 1)
          .onClick(() => void this.moveTool(kind, 1)))
      }
      row.addToggle((t) => t.setValue(on).onChange((v) => void this.plugin.store.update((d) => ({
        ...d, tools: v ? [...d.tools.filter((k) => k !== kind), kind] : d.tools.filter((k) => k !== kind),
      })).then(() => this.display())))
    }
  }

  private moveTool(kind: string, by: number): Promise<void> {
    return this.plugin.store.update((d) => {
      const i = d.tools.indexOf(kind), j = i + by
      if (i < 0 || j < 0 || j >= d.tools.length) return d
      const tools = [...d.tools]
      ;[tools[i], tools[j]] = [tools[j]!, tools[i]!]
      return { ...d, tools }
    }).then(() => this.display())
  }

  private icons(el: HTMLElement): void {
    new Setting(el).setName('Ordner-Icons').setHeading()
    new Setting(el)
      .setName('Farbige Icons zeigen')
      .setDesc('Icons vor Ordnern und Notizen; ändern per Rechtsklick (iPhone: lange drücken) → „Icon ändern …“.')
      .addToggle((t) => t.setValue(this.s.icons).onChange((v) => void this.set({ icons: v })))
    new Setting(el)
      .setName('Standard-Icons')
      .setDesc('Jeder Ordner bekommt ein Ordner-Icon und jede Notiz ein Notiz-Icon, auch ohne eigene Wahl.')
      .addToggle((t) => t.setValue(this.s.standardIcons).onChange((v) => void this.set({ standardIcons: v })))
    const n = Object.keys(this.plugin.store.data.icons).length
    new Setting(el)
      .setName('Alle Icons zurücksetzen')
      .setDesc(n === 1 ? '1 Ordner oder Notiz hat ein eigenes Icon.' : `${n} Ordner und Notizen haben ein eigenes Icon.`)
      .addButton((b) => b.setButtonText('Zurücksetzen').setWarning().setDisabled(n === 0).onClick(() => {
        new ConfirmModal(this.app, `Alle ${n} eigenen Icons werden entfernt. Die Ordner und Notizen selbst bleiben unverändert.`, 'Icons zurücksetzen', () => {
          void this.plugin.store.update((d) => ({ ...d, icons: {} })).then(() => this.display())
        }).open()
      }))
  }

  private search(el: HTMLElement): void {
    new Setting(el).setName('Suche').setHeading()
    new Setting(el)
      .setName('Tastenkürzel')
      .setDesc('Kein Kürzel vorgegeben. Festlegen unter Einstellungen → Tastenkürzel → „Notilla: Suchen“.')
    new Setting(el)
      .setName('Tippfehler erlauben')
      .setDesc('Ab 4 Buchstaben 1 Fehler, ab 8 Buchstaben 2 Fehler.')
      .addToggle((t) => t.setValue(this.s.fuzzy).onChange((v) => void this.set({ fuzzy: v })))
    new Setting(el)
      .setName('Füllwörter übergehen')
      .setDesc('Wörter wie „das“, „ist“, „eine“ zählen nicht, solange die Suche auch andere Wörter enthält.')
      .addToggle((t) => t.setValue(this.s.stopwords).onChange((v) => void this.set({ stopwords: v })))
    new Setting(el)
      .setName('Satzsuche ab so vielen Wörtern')
      .setDesc('Dann zeigt die Suche nur Notizen mit genau diesem Satz; gibt es keine, steht „Neue Notiz“ oben. 0 schaltet die Satzsuche aus.')
      .addSlider((sl) => sl.setLimits(0, 8, 1).setValue(this.s.sentenceWords).setDynamicTooltip()
        .onChange((v) => void this.set({ sentenceWords: v })))
    new Setting(el)
      .setName('Letzte Suchanfragen merken')
      .addToggle((t) => t.setValue(this.s.rememberSearches).onChange((v) => void this.set({ rememberSearches: v })))
      .addButton((b) => b.setButtonText('Liste leeren').setDisabled(this.plugin.store.data.recentSearches.length === 0)
        .onClick(() => void this.plugin.store.update((d) => ({ ...d, recentSearches: [] })).then(() => {
          new Notice('Letzte Suchanfragen gelöscht.')
          this.display()
        })))
    new Setting(el)
      .setName('Ordner nicht durchsuchen')
      .setDesc('Ein Ordner je Zeile, z. B. „Archiv“. Unterordner zählen mit.')
      .addTextArea((t) => {
        t.setPlaceholder('Archiv').setValue(this.s.excludeFolders.join('\n'))
        t.inputEl.rows = 3
        t.onChange((v) => void this.set({ excludeFolders: v.split('\n') }))
      })
    new Setting(el).setName('Bereiche unter dem Suchfeld')
    for (const sc of SCOPES) {
      new Setting(el).setName(sc.label).setClass('notilla-setting-tool')
        .addToggle((t) => t.setValue(this.s.scopes.includes(sc.id)).onChange((v) => {
          const next = SEARCH_SCOPES.filter((id): id is SearchScopeId => (id === sc.id ? v : this.s.scopes.includes(id)))
          void this.set({ scopes: next })
        }))
    }
    const p = this.plugin.search.progress()
    new Setting(el)
      .setName('Suchverzeichnis neu aufbauen')
      .setDesc(this.plugin.search.ready
        ? `${this.plugin.search.index.size} Notizen im Verzeichnis. Liegt nur auf diesem Gerät.`
        : `Wird gerade aufgebaut … ${p.done} von ${p.total}`)
      .addButton((b) => b.setButtonText('Neu aufbauen').onClick(async () => {
        b.setDisabled(true)
        await this.plugin.search.rebuild()
        new Notice('Suchverzeichnis neu aufgebaut.')
        this.display()
      }))
  }

  private async showWidget(on: boolean): Promise<void> {
    if (this.plugin.widgetInSidebar()) return
    const ws = this.app.workspace
    const leaves = ws.getLeavesOfType(VIEW_WIDGET)
    if (!on) { leaves.forEach((l) => l.detach()); return }
    if (leaves.length > 0) return
    const explorer = ws.getLeavesOfType('file-explorer')[0]
    const leaf: WorkspaceLeaf | null = explorer ? ws.createLeafBySplit(explorer, 'horizontal') : ws.getLeftLeaf(false)
    await leaf?.setViewState({ type: VIEW_WIDGET, active: false })
  }
}
