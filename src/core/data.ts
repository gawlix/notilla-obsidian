// Was Notilla außerhalb der Notizen speicherte, hier in der data.json des Plugins.
import { isColorId, normalizeKey, type ColorId } from './keywords.ts'
import { isPinId } from './sidebar-pins.ts'

export interface IconChoice { name: string; color?: ColorId }

export type ToolStyle = 'list' | 'tiles'

/** Bereiche der Suchpalette (gleich wie `Scope` in core/search/palette.ts). */
export const SEARCH_SCOPES = ['notes', 'text', 'keywords', 'folders', 'tasks', 'attachments'] as const
export type SearchScopeId = typeof SEARCH_SCOPES[number]

/** Einstellungen (Einstellungen → Notilla). */
export interface Settings {
  widget: boolean
  literatureFolder: string
  bar: boolean
  saveState: boolean
  toolStyle: ToolStyle
  icons: boolean
  /** Ordner- und Notiz-Icon auch ohne eigene Wahl (wie Notilla). */
  standardIcons: boolean
  fuzzy: boolean
  stopwords: boolean
  /** Ab so vielen Wörtern gilt die Eingabe als Satz; 0 = aus. */
  sentenceWords: number
  rememberSearches: boolean
  excludeFolders: string[]
  scopes: SearchScopeId[]
  /** Literatur-Seite an (Ribbon, Befehl, Widget-Eintrag). */
  literature: boolean
  /** Start-Ansicht der Übersicht. */
  literatureView: LitView
  /** Werke öffnen immer als Werkseite. */
  worksAsPage: boolean
  /** Neue Anhänge immer in `attachmentFolder` (überschreibt Obsidians Einstellung). */
  attachmentsFixed: boolean
  attachmentFolder: string
  /** Ordner für „Neues Canvas“ auf der Canvas-Seite. */
  canvasFolder: string
  /** Obsidians Dateiliste im Notilla-Stil. */
  sidebar: boolean
  /** Ordner mit den Projekten (`<Ordner>/<Name>/<Name>.md`). */
  projectFolder: string
  /** Notiz für Aufgaben ohne Projekt. */
  inboxNote: string
  /** Liste oder Kanban auf der Projekte-Seite und auf der Projektseite. */
  projectsView: BoardView
  projectView: BoardView
  /** Stichworte unten in der Seitenleiste eingeklappt. */
  keywordsCollapsed: boolean
  /** Höhe der Stichwortliste in der Seitenleiste in px; null = automatisch. */
  keywordsHeight: number | null
  /** Inbox-Seite und Inbox-Ordner an. */
  inbox: boolean
  inboxFolder: string
  /** Wohin neue Notizen kommen (setzt Obsidians „Standardort für neue Notizen“). */
  newNotesIn: NewNotesIn
  newNotesFolder: string
  /** Jede Notiz nur einmal offen: schon offen heißt, zu diesem Tab springen. */
  singleOpen: boolean
  /** Ordner für neue Zettel; leer = automatisch (Ordner „Zettelkasten“ oben im Tresor). */
  zettelFolder: string
  /** Plugin-Ordner (Literatur, Projekte, Anhänge …) im Ordnerbaum von selbst ausblenden. */
  hideFolders: boolean
}

export type NewNotesIn = 'inbox' | 'root' | 'folder'

export type BoardView = 'list' | 'kanban'

/** Spalten der Anhänge-Seite. */
export const ATTACH_KEYS = ['date', 'name', 'kind', 'size', 'used'] as const
export type AttachKey = typeof ATTACH_KEYS[number]
export interface AttachSort { key: AttachKey; desc: boolean }

export const DEFAULT_PINS: readonly string[] = Object.freeze(['literature', 'keywords', 'projects', 'attachments'])

export type LitView = 'shelf' | 'list'
/** Sortierungen der Literatur (gleich wie `LitSort` in core/literature/page.ts). */
export const LIT_SORTS = ['recent', 'title', 'creator', 'year', 'status', 'progress', 'keywords', 'zettel', 'rating', 'runs', 'platform'] as const
export interface LitMemory { view: LitView; sort: typeof LIT_SORTS[number]; desc?: boolean }

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  widget: true,
  literatureFolder: 'Literatur',
  bar: true,
  saveState: true,
  toolStyle: 'tiles' as ToolStyle,
  icons: true,
  standardIcons: true,
  fuzzy: true,
  stopwords: true,
  sentenceWords: 3,
  rememberSearches: true,
  excludeFolders: [] as string[],
  scopes: [...SEARCH_SCOPES] as SearchScopeId[],
  literature: true,
  literatureView: 'shelf' as LitView,
  worksAsPage: true,
  attachmentsFixed: true,
  attachmentFolder: 'Anhänge',
  canvasFolder: 'Spaces',
  sidebar: true,
  projectFolder: 'Projekte',
  inboxNote: 'Aufgaben.md',
  projectsView: 'list' as BoardView,
  projectView: 'list' as BoardView,
  keywordsCollapsed: false,
  keywordsHeight: null as number | null,
  inbox: false,
  inboxFolder: 'Inbox',
  newNotesIn: 'inbox' as NewNotesIn,
  newNotesFolder: '',
  singleOpen: true,
  zettelFolder: '',
  hideFolders: true,
})

/** Was das Plugin an Obsidian ändert; in einem neuen Tresor erst nach Rückfrage (Oscar, 10.12.). */
export const SETUP_KEYS = ['attachmentsFixed', 'sidebar', 'hideFolders', 'singleOpen'] as const
export type SetupChoice = Record<typeof SETUP_KEYS[number], boolean>

/** Einstellungen in einem neuen Tresor, bis die Frage beim ersten Start beantwortet ist. */
const FRESH_SETTINGS: Readonly<Settings> = Object.freeze({
  ...DEFAULT_SETTINGS, attachmentsFixed: false, sidebar: false, hideFolders: false, singleOpen: false,
})

const folderName = (s: string) => s.normalize('NFC').trim().replace(/\/+$/, '')
/** Wie `folderName`, zusätzlich ohne führende Schrägstriche. */
const cleanFolder = (s: string) => folderName(s).replace(/^\/+/, '').trim()

/** Liegt `path` im Ordner (oder ist er es)? */
export function isExcluded(path: string, folders: readonly string[]): boolean {
  const p = path.normalize('NFC')
  return folders.some((f) => p === f || p.startsWith(f + '/'))
}

function normalizeSettings(raw: unknown): Settings {
  const r = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  const bool = (k: keyof Settings): boolean => (typeof r[k] === 'boolean' ? r[k] as boolean : DEFAULT_SETTINGS[k] as boolean)
  const attach = typeof r['attachmentFolder'] === 'string' ? cleanFolder(r['attachmentFolder']) : ''
  const canvas = typeof r['canvasFolder'] === 'string' ? cleanFolder(r['canvasFolder']) : ''
  const project = typeof r['projectFolder'] === 'string' ? cleanFolder(r['projectFolder']) : ''
  const lit = typeof r['literatureFolder'] === 'string' ? cleanFolder(r['literatureFolder']) : ''
  const inboxFolder = typeof r['inboxFolder'] === 'string' ? cleanFolder(r['inboxFolder']) : ''
  const n = typeof r['sentenceWords'] === 'number' && Number.isFinite(r['sentenceWords']) ? Math.round(r['sentenceWords']) : DEFAULT_SETTINGS.sentenceWords
  const known = new Set<string>(SEARCH_SCOPES)
  const scopes = Array.isArray(r['scopes'])
    ? r['scopes'].filter((x): x is SearchScopeId => typeof x === 'string' && known.has(x))
    : [...DEFAULT_SETTINGS.scopes]
  const exclude = Array.isArray(r['excludeFolders'])
    ? r['excludeFolders'].filter((x): x is string => typeof x === 'string').map(cleanFolder).filter((x) => x !== '')
    : []
  return {
    widget: bool('widget'),
    literatureFolder: lit === '' ? DEFAULT_SETTINGS.literatureFolder : lit,
    bar: bool('bar'),
    saveState: bool('saveState'),
    toolStyle: r['toolStyle'] === 'list' ? 'list' : 'tiles',
    icons: bool('icons'),
    standardIcons: bool('standardIcons'),
    fuzzy: bool('fuzzy'),
    stopwords: bool('stopwords'),
    sentenceWords: Math.min(8, Math.max(0, n)),
    rememberSearches: bool('rememberSearches'),
    excludeFolders: [...new Set(exclude)],
    scopes,
    literature: bool('literature'),
    literatureView: r['literatureView'] === 'list' ? 'list' : 'shelf',
    worksAsPage: bool('worksAsPage'),
    attachmentsFixed: bool('attachmentsFixed'),
    attachmentFolder: attach === '' ? DEFAULT_SETTINGS.attachmentFolder : attach,
    canvasFolder: canvas === '' ? DEFAULT_SETTINGS.canvasFolder : canvas,
    sidebar: bool('sidebar'),
    projectFolder: project === '' ? DEFAULT_SETTINGS.projectFolder : project,
    inboxNote: inboxName(r['inboxNote']),
    projectsView: r['projectsView'] === 'kanban' ? 'kanban' : 'list',
    projectView: r['projectView'] === 'kanban' ? 'kanban' : 'list',
    keywordsCollapsed: bool('keywordsCollapsed'),
    keywordsHeight: typeof r['keywordsHeight'] === 'number' && Number.isFinite(r['keywordsHeight']) ? clampKeywordsHeight(r['keywordsHeight']) : null,
    inbox: bool('inbox'),
    inboxFolder: inboxFolder === '' ? DEFAULT_SETTINGS.inboxFolder : inboxFolder,
    newNotesIn: r['newNotesIn'] === 'root' || r['newNotesIn'] === 'folder' ? r['newNotesIn'] : 'inbox',
    newNotesFolder: typeof r['newNotesFolder'] === 'string' ? cleanFolder(r['newNotesFolder']) : '',
    singleOpen: bool('singleOpen'),
    zettelFolder: typeof r['zettelFolder'] === 'string' ? cleanFolder(r['zettelFolder']) : '',
    hideFolders: bool('hideFolders'),
  }
}

/** Höhe der Stichwortliste: ganze Pixel, mindestens 80, höchstens `max` (Standard 1200). */
export function clampKeywordsHeight(h: number, max = 1200): number {
  return Math.round(Math.min(Math.max(h, 80), Math.max(80, max)))
}

/** Pfad der Eingangsnotiz: NFC, ohne führenden Schrägstrich, immer mit `.md`. */
function inboxName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.normalize('NFC').trim().replace(/^\/+/, '') : ''
  if (s === '' || s === '.md') return DEFAULT_SETTINGS.inboxNote
  return s.toLowerCase().endsWith('.md') ? s : `${s}.md`
}

/** Der Ordner-Pin des Projektordners wird zum Bereich `projects` (einmalig beim Laden). */
function migratePins(pins: string[], projectFolder: string): string[] {
  return [...new Set(pins.map((p) => (p === `folder:${projectFolder}` ? 'projects' : p)))]
}

export interface NotillaData {
  keywordNames: string[]
  keywordPins: Record<string, string[]>
  keywordColors: Record<string, ColorId>
  icons: Record<string, IconChoice>
  drawerRatio: number
  tools: string[]
  toolStyles: Record<string, ToolStyle>
  widgetPlaced: boolean
  recentSearches: string[]
  /** Ansicht und Sortierung je Art („“ = Übersicht). */
  litMemory: Record<string, LitMemory>
  /** Sortierung der Anhänge-Seite. */
  attachSort: AttachSort
  /** Obsidians „Ordner für neue Anhänge“ vor dem ersten Überschreiben; null = nie überschrieben. */
  attachmentPrev: string | null
  /** Angepinnte Einträge der Seitenleiste, in dieser Reihenfolge. */
  sidebarPins: string[]
  /** Obsidians Standardort für neue Notizen vor dem ersten Überschreiben; null = nie überschrieben. */
  newFilePrev: { location: string; folder: string } | null
  /** Zuletzt benutzte Ziele beim Einsortieren aus der Inbox (höchstens 5). */
  inboxTargets: string[]
  /** Inbox-Pin wurde beim ersten Einschalten schon einmal vorne eingefügt. */
  inboxPinAdded: boolean
  /** Ausdrückliche Wahl je Ordner: im Ordnerbaum sichtbar ja/nein. */
  folderChoices: Record<string, boolean>
  /** 'ask': neuer Tresor, beim Start fragen, was das Plugin an Obsidian ändern darf. */
  setup: 'ask' | 'done'
  settings: Settings
}

/** Alle Werkzeuge in der Reihenfolge der Spec. */
export const TOOL_KINDS = ['connections', 'toc', 'randnotiz', 'outlinks', 'unlinked', 'backlinks', 'localGraph', 'noteTasks', 'noteInfo'] as const
export const DEFAULT_TOOLS = ['connections', 'toc', 'randnotiz']

export const DEFAULT_DATA: Readonly<NotillaData> = Object.freeze({
  keywordNames: [],
  keywordPins: {},
  keywordColors: {},
  icons: {},
  drawerRatio: 0.4,
  tools: DEFAULT_TOOLS,
  toolStyles: {},
  widgetPlaced: false,
  recentSearches: [],
  litMemory: {},
  attachSort: Object.freeze({ key: 'date', desc: true }) as AttachSort,
  attachmentPrev: null,
  sidebarPins: DEFAULT_PINS as string[],
  newFilePrev: null,
  inboxTargets: [],
  inboxPinAdded: false,
  folderChoices: {},
  setup: 'ask' as const,
  settings: FRESH_SETTINGS,
})

const nfc = (s: string) => s.normalize('NFC')
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map(nfc) : [])

export function normalizeData(raw: unknown): NotillaData {
  const r = isRecord(raw) ? raw : {}
  const pins: Record<string, string[]> = {}
  if (isRecord(r['keywordPins'])) {
    for (const [k, v] of Object.entries(r['keywordPins'])) {
      const list = strings(v)
      if (list.length) pins[nfc(k)] = list
    }
  }
  const colors: Record<string, ColorId> = {}
  if (isRecord(r['keywordColors'])) {
    for (const [k, v] of Object.entries(r['keywordColors'])) if (isColorId(v)) colors[nfc(k)] = v
  }
  const icons: Record<string, IconChoice> = {}
  if (isRecord(r['icons'])) {
    for (const [k, v] of Object.entries(r['icons'])) {
      if (!isRecord(v) || typeof v['name'] !== 'string' || v['name'] === '') continue
      const color = v['color']
      icons[nfc(k)] = isColorId(color) ? { name: v['name'], color } : { name: v['name'] }
    }
  }
  const known = new Set<string>(TOOL_KINDS)
  const tools = Array.isArray(r['tools'])
    ? [...new Set(strings(r['tools']).filter((t) => known.has(t)))]
    : [...DEFAULT_TOOLS]
  const styles: Record<string, ToolStyle> = {}
  if (isRecord(r['toolStyles'])) {
    for (const [k, v] of Object.entries(r['toolStyles'])) if (v === 'list' || v === 'tiles') styles[k] = v
  }
  // Keine data.json: neuer Tresor. Vorhandene Daten ohne `setup` stammen von vor der Frage und gelten als eingerichtet.
  const fresh = !isRecord(raw)
  const settings = fresh ? { ...FRESH_SETTINGS, excludeFolders: [], scopes: [...FRESH_SETTINGS.scopes] } : normalizeSettings(r['settings'])
  const ratio = typeof r['drawerRatio'] === 'number' && Number.isFinite(r['drawerRatio']) ? r['drawerRatio'] : DEFAULT_DATA.drawerRatio
  return {
    keywordNames: strings(r['keywordNames']),
    keywordPins: pins,
    keywordColors: colors,
    icons,
    drawerRatio: Math.min(0.8, Math.max(0.2, ratio)),
    tools,
    toolStyles: styles,
    widgetPlaced: r['widgetPlaced'] === true,
    recentSearches: strings(r['recentSearches']).slice(0, RECENT_LIMIT),
    litMemory: litMemory(r['litMemory']),
    attachSort: attachSort(r['attachSort']),
    attachmentPrev: typeof r['attachmentPrev'] === 'string' ? r['attachmentPrev'] : null,
    sidebarPins: Array.isArray(r['sidebarPins']) ? migratePins(strings(r['sidebarPins']).filter(isPinId), settings.projectFolder) : [...DEFAULT_PINS],
    newFilePrev: newFilePrev(r['newFilePrev']),
    inboxTargets: [...new Set(strings(r['inboxTargets']).map((x) => x.normalize('NFC')))].slice(0, 5),
    inboxPinAdded: r['inboxPinAdded'] === true,
    folderChoices: folderChoices(r['folderChoices']),
    setup: fresh || r['setup'] === 'ask' ? 'ask' : 'done',
    settings,
  }
}

/** Antwort auf die Frage beim ersten Start übernehmen. */
export function applySetup(d: NotillaData, choice: SetupChoice): NotillaData {
  return { ...d, setup: 'done', settings: { ...d.settings, ...choice } }
}

const RECENT_LIMIT = 10

function newFilePrev(raw: unknown): { location: string; folder: string } | null {
  if (!isRecord(raw) || typeof raw['location'] !== 'string') return null
  return { location: raw['location'], folder: typeof raw['folder'] === 'string' ? raw['folder'] : '' }
}

function folderChoices(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  if (!isRecord(raw)) return out
  for (const [k, v] of Object.entries(raw)) if (typeof v === 'boolean' && k !== '') out[nfc(k)] = v
  return out
}

function attachSort(raw: unknown): AttachSort {
  if (!isRecord(raw)) return { key: 'date', desc: true }
  const keys = new Set<string>(ATTACH_KEYS)
  const key = typeof raw['key'] === 'string' && keys.has(raw['key']) ? raw['key'] as AttachKey : 'date'
  return { key, desc: raw['desc'] === true }
}

function litMemory(raw: unknown): Record<string, LitMemory> {
  const out: Record<string, LitMemory> = {}
  if (!isRecord(raw)) return out
  const sorts = new Set<string>(LIT_SORTS)
  for (const [k, v] of Object.entries(raw)) {
    if (!isRecord(v)) continue
    const sort = typeof v['sort'] === 'string' && sorts.has(v['sort']) ? v['sort'] as LitMemory['sort'] : 'recent'
    const m: LitMemory = { view: v['view'] === 'list' ? 'list' : 'shelf', sort }
    if (v['desc'] === true) m.desc = true
    out[nfc(k)] = m
  }
  return out
}

/** Letzte Suchanfrage merken: vorn, ohne Doppel (Groß/klein egal), höchstens 10. */
export function rememberSearch(d: NotillaData, query: string): NotillaData {
  const q = nfc(query.trim())
  if (q === '') return d
  const key = q.toLowerCase()
  return { ...d, recentSearches: [q, ...d.recentSearches.filter((x) => x.toLowerCase() !== key)].slice(0, RECENT_LIMIT) }
}

export function forgetSearch(d: NotillaData, query: string): NotillaData {
  return { ...d, recentSearches: d.recentSearches.filter((x) => x !== query) }
}

function movedPath(path: string, oldPath: string, newPath: string): string | null {
  if (path === oldPath) return newPath
  if (path.startsWith(oldPath + '/')) return newPath + path.slice(oldPath.length)
  return null
}

function under(path: string, root: string): boolean {
  return path === root || path.startsWith(root + '/')
}

export function renamePath(d: NotillaData, oldPath: string, newPath: string): NotillaData {
  const o = nfc(oldPath)
  const n = nfc(newPath)
  const pins: Record<string, string[]> = {}
  for (const [k, list] of Object.entries(d.keywordPins)) pins[k] = list.map((p) => movedPath(p, o, n) ?? p)
  const icons: Record<string, IconChoice> = {}
  for (const [k, v] of Object.entries(d.icons)) icons[movedPath(k, o, n) ?? k] = v
  return { ...d, keywordPins: pins, icons }
}

/** Ordner- und Notiz-Einstellungen folgen einem umbenannten Ordner oder einer umbenannten Notiz; unverändert: dasselbe Objekt. */
export function renameSettings(d: NotillaData, oldPath: string, newPath: string): NotillaData {
  const o = nfc(oldPath)
  const n = nfc(newPath)
  const s = d.settings
  const move = (p: string): string => (p === '' ? p : movedPath(nfc(p), o, n) ?? p)
  const next: Settings = {
    ...s,
    literatureFolder: move(s.literatureFolder),
    attachmentFolder: move(s.attachmentFolder),
    canvasFolder: move(s.canvasFolder),
    projectFolder: move(s.projectFolder),
    inboxFolder: move(s.inboxFolder),
    inboxNote: move(s.inboxNote),
    newNotesFolder: move(s.newNotesFolder),
    zettelFolder: move(s.zettelFolder),
    excludeFolders: s.excludeFolders.map(move),
  }
  const changed = (Object.keys(next) as (keyof Settings)[]).some((k) => JSON.stringify(next[k]) !== JSON.stringify(s[k]))
  return changed ? { ...d, settings: next } : d
}

export function removePath(d: NotillaData, path: string): NotillaData {
  const p = nfc(path)
  const pins: Record<string, string[]> = {}
  for (const [k, list] of Object.entries(d.keywordPins)) {
    const rest = list.filter((x) => !under(x, p))
    if (rest.length) pins[k] = rest
  }
  const icons = Object.fromEntries(Object.entries(d.icons).filter(([k]) => !under(k, p)))
  return { ...d, keywordPins: pins, icons }
}

function pinKey(d: NotillaData, name: string): string | undefined {
  const id = normalizeKey(name)
  return Object.keys(d.keywordPins).find((k) => normalizeKey(k) === id)
}

export function pinsFor(d: NotillaData, name: string): string[] {
  const k = pinKey(d, name)
  return k === undefined ? [] : d.keywordPins[k] ?? []
}

export function togglePin(d: NotillaData, name: string, path: string): NotillaData {
  const key = pinKey(d, name) ?? nfc(name)
  const p = nfc(path)
  const list = d.keywordPins[key] ?? []
  const next = list.includes(p) ? list.filter((x) => x !== p) : [...list, p]
  const pins = { ...d.keywordPins }
  if (next.length) pins[key] = next
  else delete pins[key]
  return { ...d, keywordPins: pins }
}

export function colorFor(d: NotillaData, name: string): ColorId | undefined {
  const id = normalizeKey(name)
  const k = Object.keys(d.keywordColors).find((x) => normalizeKey(x) === id)
  return k === undefined ? undefined : d.keywordColors[k]
}

export function setColor(d: NotillaData, name: string, color: ColorId | null): NotillaData {
  const id = normalizeKey(name)
  const colors = Object.fromEntries(Object.entries(d.keywordColors).filter(([k]) => normalizeKey(k) !== id))
  if (color) colors[nfc(name)] = color
  return { ...d, keywordColors: colors }
}

/** Stichwort umbenennen: Name in keywordNames, Farbe und Pins wandern mit. Gibt es den neuen schon, wird zusammengeführt. */
export function renameKeywordData(d: NotillaData, oldName: string, newName: string): NotillaData {
  const oldId = normalizeKey(oldName)
  const newId = normalizeKey(newName)
  const name = nfc(newName.trim())
  const isOld = (k: string) => normalizeKey(k) === oldId
  const isEither = (k: string) => isOld(k) || normalizeKey(k) === newId

  let names = d.keywordNames
  if (names.some(isOld)) {
    const rest = names.filter((n) => !isEither(n))
    const at = names.findIndex(isEither)
    names = [...rest.slice(0, at), name, ...rest.slice(at)]
  }

  const oldColor = colorFor(d, oldName)
  const color = oldColor ?? colorFor(d, newName)
  const colors = Object.fromEntries(Object.entries(d.keywordColors).filter(([k]) => !isEither(k)))
  if (color) colors[name] = color

  const merged = [...pinsFor(d, newName), ...pinsFor(d, oldName)].filter((p, i, all) => all.indexOf(p) === i)
  const pins = Object.fromEntries(Object.entries(d.keywordPins).filter(([k]) => !isEither(k)))
  if (merged.length) pins[name] = merged

  return { ...d, keywordNames: names, keywordColors: colors, keywordPins: pins }
}

/**
 * Wie renameKeywordData, aber der alte Name bleibt mit Farbe und Pins stehen. Für ein Umbenennen, bei dem einzelne
 * Notizen nicht geändert werden konnten: dort steht das alte Stichwort noch.
 */
export function copyKeywordData(d: NotillaData, oldName: string, newName: string): NotillaData {
  const r = renameKeywordData(d, oldName, newName)
  const oldId = normalizeKey(oldName)
  const isOld = (k: string) => normalizeKey(k) === oldId
  const names = [...r.keywordNames, ...d.keywordNames.filter((n) => isOld(n) && !r.keywordNames.includes(n))]
  return {
    ...r,
    keywordNames: names,
    keywordColors: { ...r.keywordColors, ...Object.fromEntries(Object.entries(d.keywordColors).filter(([k]) => isOld(k))) },
    keywordPins: { ...r.keywordPins, ...Object.fromEntries(Object.entries(d.keywordPins).filter(([k]) => isOld(k))) },
  }
}

/** Stichwort ganz vergessen: aus keywordNames, Farben und Pins. */
export function deleteKeywordData(d: NotillaData, name: string): NotillaData {
  const id = normalizeKey(name)
  const keep = (k: string) => normalizeKey(k) !== id
  return {
    ...d,
    keywordNames: d.keywordNames.filter(keep),
    keywordColors: Object.fromEntries(Object.entries(d.keywordColors).filter(([k]) => keep(k))),
    keywordPins: Object.fromEntries(Object.entries(d.keywordPins).filter(([k]) => keep(k))),
  }
}
