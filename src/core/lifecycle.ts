// Wann das Plugin beim Entladen Obsidians Einstellungen zurückstellt.

/**
 * Hat der Nutzer das Plugin abgeschaltet? Obsidian entlädt Plugins auch beim Update und beim Neuladen; dann steht es
 * weiter unter den eingeschalteten. Unbekannte Form: nichts tun.
 */
export function disabledByUser(enabled: unknown, id: string, loaded?: unknown): boolean {
  if (!(enabled instanceof Set) || enabled.has(id)) return false
  // Läuft schon eine neue Instanz (Update, langsamer Start), nichts anfassen
  const running = typeof loaded === 'object' && loaded !== null && (loaded as Record<string, unknown>)[id] !== undefined
  return !running
}
