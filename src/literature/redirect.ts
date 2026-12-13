// Werke öffnen immer als Werkseite (Oscar, 09.12.). Statt nach dem Öffnen umzuschalten (Zurück-Pfeil liefe dann im
// Kreis) wird schon die Anfrage umgebogen: will ein Tab ein Werk im Editor zeigen, bekommt er die Werkseite. Den Text
// gibt es über „Notiz bearbeiten“: der Tab merkt sich die Datei und bleibt beim Editor, bis er eine andere zeigt.
import { WorkspaceLeaf, type ViewState } from 'obsidian'
import type NotillaPlugin from '../main.ts'
import { VIEW_WORK } from './open.ts'

const raw = new WeakMap<WorkspaceLeaf, string>()
const nfc = (s: string): string => s.normalize('NFC')

type SetViewState = (this: WorkspaceLeaf, state: ViewState, eState?: unknown) => Promise<void>

export function startRedirect(plugin: NotillaPlugin): void {
  const proto = WorkspaceLeaf.prototype as unknown as { setViewState: SetViewState }
  const original = proto.setViewState
  // Hat ein anderes Plugin nach uns ebenfalls umwickelt, lässt sich das Original beim Abschalten nicht zurücksetzen.
  // Dann reicht der Aufruf nur noch durch (Prüfung 09.12., Punkt 2).
  let active = true
  const patched: SetViewState = function (this: WorkspaceLeaf, state: ViewState, eState?: unknown) {
    return original.call(this, active ? redirected(plugin, this, state) : state, eState)
  }
  proto.setViewState = patched
  plugin.register(() => {
    active = false
    if (proto.setViewState === patched) proto.setViewState = original
  })
}

function redirected(plugin: NotillaPlugin, leaf: WorkspaceLeaf, state: ViewState): ViewState {
  if (state.type !== 'markdown') return state
  const file = (state.state as { file?: unknown } | undefined)?.file
  if (typeof file !== 'string') return state
  const keep = raw.get(leaf)
  if (keep !== undefined) {
    if (keep === nfc(file)) return state
    raw.delete(leaf)
  }
  const s = plugin.store.data.settings
  if (!s.literature || !s.worksAsPage || !plugin.literature.isWork(file)) return state
  return { type: VIEW_WORK, state: { file: nfc(file) }, ...(state.active !== undefined ? { active: state.active } : {}) }
}

/** „Notiz bearbeiten“: die Werk-Datei im normalen Editor. */
export async function openRaw(plugin: NotillaPlugin, path: string, newTab: boolean, leaf?: WorkspaceLeaf): Promise<void> {
  const ws = plugin.app.workspace
  const target = leaf ?? ws.getLeaf(newTab ? 'tab' : false)
  raw.set(target, nfc(path))
  const file = plugin.app.vault.getFileByPath(path) ?? plugin.app.vault.getFileByPath(path.normalize('NFD'))
  if (!file) { raw.delete(target); return }
  await target.setViewState({ type: 'markdown', state: { file: file.path, mode: 'source' }, active: true })
  await ws.revealLeaf(target)
}
