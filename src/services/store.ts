// data.json des Plugins. Vor jedem Speichern wird die Datei neu gelesen und nur die eigene Änderung angewandt, damit
// eine Änderung vom anderen Gerät (iCloud) nicht still überschrieben wird.
import type { Plugin } from 'obsidian'
import { applySetup, normalizeData, type NotillaData, type SetupChoice } from '../core/data.ts'

export class Store {
  data: NotillaData = normalizeData(null)
  private listeners = new Set<() => void>()
  private queue: Promise<void> = Promise.resolve()

  private readonly plugin: Plugin
  private readonly onError: (error: unknown) => void
  /** Felder aus data.json, die diese Version nicht kennt (neuere Version auf dem anderen Gerät); beim Speichern behalten. */
  private extra: { top: Record<string, unknown>; settings: Record<string, unknown> } = { top: {}, settings: {} }

  constructor(plugin: Plugin, onError: (error: unknown) => void = () => {}) {
    this.plugin = plugin
    this.onError = onError
  }

  async load(): Promise<void> {
    this.data = await this.read()
  }

  /**
   * data.json lesen, ohne den bekannten Stand zu verlieren: Fehlt die Datei, ist sie kaputt (halb synchronisiert) oder
   * ein leeres Objekt, bleibt es beim bisherigen Stand.
   */
  private async read(): Promise<NotillaData> {
    let raw: unknown
    try {
      raw = await this.plugin.loadData()
    } catch (error: unknown) {
      console.error('Notilla: data.json ist gerade nicht lesbar, es bleibt beim bekannten Stand', error)
      return this.data
    }
    if (!hasKnownKeys(raw)) return this.data
    this.extra = unknownFields(raw as Record<string, unknown>)
    return normalizeData(raw)
  }

  private save(): Promise<void> {
    const { top, settings } = this.extra
    return this.plugin.saveData({ ...top, ...this.data, settings: { ...settings, ...this.data.settings } })
  }

  /** Änderung auf den frischen Stand der Datei anwenden und speichern; Aufrufe laufen nacheinander. */
  update(patch: (d: NotillaData) => NotillaData): Promise<void> {
    this.queue = this.queue.then(async () => {
      // Fehlt data.json gerade (iCloud lädt noch) oder ist sie kaputt, auf den bekannten Stand schreiben, nicht auf Vorgaben
      const fresh = await this.read()
      this.data = normalizeData(patch(fresh))
      // Neuer Tresor oder data.json noch nicht per iCloud da: nur im Speicher halten, bis die Einrichtung beantwortet ist,
      // sonst überschreiben Vorgaben die echten Daten des anderen Geräts (Prüfung 10.12.)
      if (this.data.setup !== 'ask') await this.save()
      this.emit()
    }).catch((error: unknown) => {
      console.error('Notilla: Speichern der Plugin-Daten fehlgeschlagen', error)
      this.onError(error)
    })
    return this.queue
  }

  /**
   * Antwort auf die Einrichtung speichern, mit allem, was bis dahin nur im Speicher lag. Ist data.json inzwischen
   * angekommen, gilt sie und die Antwort wird verworfen (false).
   */
  finishSetup(choice: SetupChoice): Promise<boolean> {
    let applied = false
    const run = this.queue.then(async () => {
      const fresh = await this.read()
      if (fresh.setup === 'done') { this.data = fresh; this.emit(); return }
      this.data = normalizeData(applySetup(fresh, choice))
      await this.save()
      applied = true
      this.emit()
    })
    this.queue = run.catch((error: unknown) => { console.error('Notilla: Speichern der Einrichtung fehlgeschlagen', error) })
    return run.then(() => applied)
  }

  /** data.json wurde von außen geändert (anderes Gerät). */
  async onExternal(): Promise<void> {
    this.data = await this.read()
    this.emit()
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private emit(): void {
    for (const cb of this.listeners) cb()
  }
}

const KNOWN_KEYS = new Set(Object.keys(normalizeData(null)))
const KNOWN_SETTINGS = new Set(Object.keys(normalizeData(null).settings))

function unknownFields(raw: Record<string, unknown>): { top: Record<string, unknown>; settings: Record<string, unknown> } {
  const top = Object.fromEntries(Object.entries(raw).filter(([k]) => !KNOWN_KEYS.has(k)))
  const rs = raw['settings']
  const settings = typeof rs === 'object' && rs !== null && !Array.isArray(rs)
    ? Object.fromEntries(Object.entries(rs).filter(([k]) => !KNOWN_SETTINGS.has(k)))
    : {}
  return { top, settings }
}

/** Sieht wie unsere Daten aus? Ein leeres oder fremdes Objekt (halb synchronisiert) zählt nicht. */
function hasKnownKeys(raw: unknown): boolean {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) && Object.keys(raw).some((k) => KNOWN_KEYS.has(k))
}
