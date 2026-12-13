// Obsidians „Standardort für neue Notizen“ (newFileLocation, newFileFolderPath) setzen und zurückstellen.
import { normalizePath, type Vault } from 'obsidian'
import { planLocation, planLocationRestore, wantFor, type Want } from '../core/new-file-location.ts'
import type NotillaPlugin from '../main.ts'

/** getConfig/setConfig sind nicht in den Typen, gibt es aber seit Langem. */
interface ConfigVault { getConfig?: (key: string) => unknown; setConfig?: (key: string, value: unknown) => void }

function config(vault: Vault): Required<ConfigVault> | null {
  const v = vault as unknown as ConfigVault
  return typeof v.getConfig === 'function' && typeof v.setConfig === 'function' ? (v as Required<ConfigVault>) : null
}

function want(plugin: NotillaPlugin): Want {
  const w = wantFor(plugin.store.data.settings)
  return w.location === 'folder' ? { location: 'folder', folder: normalizePath(w.folder) } : w
}

async function ensureFolder(vault: Vault, path: string): Promise<void> {
  if (vault.getAbstractFileByPath(path)) return
  try { await vault.createFolder(path) } catch { /* gibt es schon (iCloud noch nicht geladen) */ }
}

export async function applyNewFileLocation(plugin: NotillaPlugin): Promise<void> {
  const vault = plugin.app.vault
  const s = plugin.store.data.settings
  if (!s.inbox) return
  await ensureFolder(vault, normalizePath(s.inboxFolder))
  const w = want(plugin)
  if (w.location === 'folder') await ensureFolder(vault, w.folder)
  const c = config(vault)
  if (!c) return
  const current = { location: c.getConfig.call(vault, 'newFileLocation'), folder: c.getConfig.call(vault, 'newFileFolderPath') }
  const plan = planLocation(current, plugin.store.data.newFilePrev, w)
  if (plan.set !== null) {
    c.setConfig.call(vault, 'newFileLocation', plan.set.location)
    c.setConfig.call(vault, 'newFileFolderPath', plan.set.folder)
  }
  if (plan.prev !== plugin.store.data.newFilePrev) await plugin.store.update((d) => ({ ...d, newFilePrev: plan.prev }))
}

export async function restoreNewFileLocation(plugin: NotillaPlugin): Promise<void> {
  const vault = plugin.app.vault
  const c = config(vault)
  if (c) {
    const current = { location: c.getConfig.call(vault, 'newFileLocation'), folder: c.getConfig.call(vault, 'newFileFolderPath') }
    const plan = planLocationRestore(current, plugin.store.data.newFilePrev, want(plugin))
    if (plan.set !== null) {
      c.setConfig.call(vault, 'newFileLocation', plan.set.location)
      c.setConfig.call(vault, 'newFileFolderPath', plan.set.folder)
    }
  }
  if (plugin.store.data.newFilePrev !== null) await plugin.store.update((d) => ({ ...d, newFilePrev: null }))
}
