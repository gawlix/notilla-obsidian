import type { Settings } from './data.ts'

/** Ordner mit eigenem Notilla-Symbol; `label` ist der Name der Seite. */
export interface SpecialFolder {
  path: string
  label: string
}

const nfc = (s: string): string => s.normalize('NFC')

function clean(path: string): string {
  return nfc(path.trim()).replace(/^\/+|\/+$/g, '')
}

/** Ordner, die in Notilla eine eigene Seite haben und deshalb anfangs ausgeblendet sind. */
export function specialFolders(s: Settings, dailyFolder: string): SpecialFolder[] {
  const list: SpecialFolder[] = []
  if (!s.hideFolders) return list
  const add = (path: string, label: string): void => {
    const p = clean(path)
    if (p !== '' && !list.some((f) => f.path === p)) list.push({ path: p, label })
  }
  if (s.inbox) add(s.inboxFolder, 'Inbox')
  if (s.literature) add(s.literatureFolder, 'Literatur')
  add(s.projectFolder, 'Projekte')
  add(s.canvasFolder, 'Canvas')
  add(s.attachmentFolder, 'Anhänge')
  add(dailyFolder, 'Tagesnotizen')
  return list
}

/** Eigene Wahl zuerst, sonst sind Symbol-Ordner aus und alle anderen an. */
export function isVisible(path: string, choices: Readonly<Record<string, boolean>>, special: readonly SpecialFolder[]): boolean {
  const p = nfc(path)
  const own = choices[p]
  if (own !== undefined) return own
  return !special.some((f) => nfc(f.path) === p)
}

/** Ausgeblendete Ordner, deren Elternordner alle sichtbar sind (die Kinder verschwinden mit). */
export function hiddenRoots(folders: readonly string[], choices: Readonly<Record<string, boolean>>, special: readonly SpecialFolder[]): string[] {
  // Vergleichen in NFC, ausgeben mit dem echten Pfad: Obsidians data-path kann NFD sein
  const real = folders.filter((p) => !isVisible(p, choices, special))
  const hidden = new Set(real.map(nfc))
  const under = (p: string): boolean => {
    const parts = nfc(p).split('/')
    for (let i = 1; i < parts.length; i++) if (hidden.has(parts.slice(0, i).join('/'))) return true
    return false
  }
  return real.filter((p) => !under(p)).sort()
}

/** Nimmt die Wahl eines Ordners und seiner Unterordner zum neuen Pfad mit. */
export function renameChoice(choices: Readonly<Record<string, boolean>>, from: string, to: string): Record<string, boolean> {
  const f = nfc(from)
  const t = nfc(to)
  const out: Record<string, boolean> = {}
  for (const [k, v] of Object.entries(choices)) {
    if (k === f) out[t] = v
    else if (k.startsWith(f + '/')) out[t + k.slice(f.length)] = v
    else out[k] = v
  }
  return out
}

function cssString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\a ')
}

/** Stilregel, die diese Ordner in Obsidians Ordnerbaum versteckt. */
export function hideCss(paths: readonly string[]): string {
  return paths
    .map((p) => `.nav-folder:has(> .nav-folder-title[data-path="${cssString(p)}"]) { display: none; }`)
    .join('\n')
}

/** Ordner hinter einem Pin der Symbolreihe; null, wenn der Pin keinen Ordner hat. */
export function pinTreeFolder(id: string, s: Settings): string | null {
  if (id.startsWith('folder:')) return clean(id.slice('folder:'.length)) || null
  const map: Record<string, string> = {
    inbox: s.inboxFolder,
    literature: s.literatureFolder,
    projects: s.projectFolder,
    canvas: s.canvasFolder,
    attachments: s.attachmentFolder,
  }
  const f = map[id]
  return f === undefined ? null : clean(f) || null
}
