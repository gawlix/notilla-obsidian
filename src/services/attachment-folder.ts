// Obsidians „Ordner für neue Anhänge“ (attachmentFolderPath) auf den Plugin-Ordner setzen und zurückstellen.
import { normalizePath, type Vault } from 'obsidian'
import { planAttach, planRestore } from '../core/attachment-folder.ts'
import type NotillaPlugin from '../main.ts'

const KEY = 'attachmentFolderPath'

/** getConfig/setConfig sind nicht in den Typen, gibt es aber seit Langem. */
interface ConfigVault { getConfig?: (key: string) => unknown; setConfig?: (key: string, value: unknown) => void }

function config(vault: Vault): Required<ConfigVault> | null {
  const v = vault as unknown as ConfigVault
  return typeof v.getConfig === 'function' && typeof v.setConfig === 'function' ? (v as Required<ConfigVault>) : null
}

export async function applyAttachmentFolder(plugin: NotillaPlugin): Promise<void> {
  const vault = plugin.app.vault
  const c = config(vault)
  if (!c) return
  const folder = normalizePath(plugin.store.data.settings.attachmentFolder)
  const plan = planAttach(c.getConfig.call(vault, KEY), plugin.store.data.attachmentPrev, folder)
  if (plan.set !== null) c.setConfig.call(vault, KEY, plan.set)
  if (plan.prev !== plugin.store.data.attachmentPrev) await plugin.store.update((d) => ({ ...d, attachmentPrev: plan.prev }))
  if (!vault.getAbstractFileByPath(folder)) {
    try { await vault.createFolder(folder) } catch { /* gibt es schon (iCloud noch nicht geladen) */ }
  }
}

export async function restoreAttachmentFolder(plugin: NotillaPlugin): Promise<void> {
  const vault = plugin.app.vault
  const c = config(vault)
  if (!c) return
  const folder = normalizePath(plugin.store.data.settings.attachmentFolder)
  const plan = planRestore(c.getConfig.call(vault, KEY), plugin.store.data.attachmentPrev, folder)
  if (plan.set !== null) c.setConfig.call(vault, KEY, plan.set)
  if (plugin.store.data.attachmentPrev !== null) await plugin.store.update((d) => ({ ...d, attachmentPrev: null }))
}
