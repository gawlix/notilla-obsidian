// Stichwort in allen Notizen umbenennen oder entfernen, danach data.json nachziehen.
import { TFile } from 'obsidian'
import { copyKeywordData, deleteKeywordData, renameKeywordData } from '../core/data.ts'
import { keywordName, normalizeKey } from '../core/keywords.ts'
import { fileKeywords, keywordsLocked, removeKeywordChange, renameKeywordChange, type Change } from '../core/write.ts'
import type NotillaPlugin from '../main.ts'
import { VIEW_OVERVIEW, VIEW_PAGE } from '../views/open.ts'
import { applyToFile } from './writer.ts'

export interface OpResult { changed: number; skipped: string[] }

async function eachNote(plugin: NotillaPlugin, name: string, make: (doc: string) => Change | null): Promise<OpResult> {
  const paths = plugin.index.entry(name)?.paths ?? []
  const result: OpResult = { changed: 0, skipped: [] }
  for (const path of paths) {
    const file = plugin.app.vault.getAbstractFileByPath(path)
    if (!(file instanceof TFile)) continue
    try {
      if (await applyToFile(plugin.app, file, make)) result.changed++
      else result.skipped.push(path)
    } catch (err) {
      console.error('Notilla: Stichwort nicht geschrieben', path, err)
      result.skipped.push(path)
    }
  }
  return result
}

/**
 * Offene Stichwortseiten des Stichworts nachziehen: zum neuen Namen, oder (gelöscht) zur Übersicht. Sonst zeigte die Seite
 * einen Namen, den es nicht mehr gibt, und „+ Notiz“ legte ihn wieder an (Prüfung 10.12.).
 */
function followPages(plugin: NotillaPlugin, name: string, next: string | null): void {
  const id = normalizeKey(name)
  for (const leaf of plugin.app.workspace.getLeavesOfType(VIEW_PAGE)) {
    const shown = leaf.getViewState().state?.['name']
    if (typeof shown !== 'string' || normalizeKey(shown) !== id) continue
    void leaf.setViewState(next === null ? { type: VIEW_OVERVIEW } : { type: VIEW_PAGE, state: { name: next } })
  }
}

export async function renameKeyword(plugin: NotillaPlugin, oldName: string, raw: string): Promise<OpResult> {
  // Derselbe Name wie in den Notizen (ohne [[ ]]), sonst hinge die Farbe am falschen Namen
  const newName = keywordName(raw) ?? raw.trim()
  const result = await eachNote(plugin, oldName, (doc) => renameKeywordChange(doc, oldName, newName))
  // Wurden Notizen übersprungen, steht dort noch das alte Stichwort: dann Farbe und Pins nur mitnehmen, nicht wegnehmen
  await plugin.store.update((d) => result.skipped.length === 0 ? renameKeywordData(d, oldName, newName) : copyKeywordData(d, oldName, newName))
  if (result.skipped.length === 0) followPages(plugin, oldName, newName)
  return result
}

export async function deleteKeyword(plugin: NotillaPlugin, name: string): Promise<OpResult> {
  const result = await eachNote(plugin, name, (doc) =>
    // Von Hand gepflegt und noch andere Stichworte daneben: nicht anfassen.
    keywordsLocked(doc) && fileKeywords(doc).length > 1 ? null : removeKeywordChange(doc, name))
  // Notizen übersprungen: das Stichwort gibt es dort noch, also Farbe und Pins behalten
  if (result.skipped.length === 0) {
    await plugin.store.update((d) => deleteKeywordData(d, name))
    followPages(plugin, name, null)
  }
  return result
}

/** Neues Stichwort ohne Notiz anlegen (keywordNames). Gibt den Namen zurück, unter dem es jetzt steht. */
export async function createKeyword(plugin: NotillaPlugin, raw: string): Promise<string | null> {
  const name = raw.trim().normalize('NFC')
  if (name === '') return null
  const existing = plugin.index.entry(name)
  if (existing) return existing.name
  const id = normalizeKey(name)
  await plugin.store.update((d) => d.keywordNames.some((n) => normalizeKey(n) === id) ? d : { ...d, keywordNames: [...d.keywordNames, name] })
  return name
}
