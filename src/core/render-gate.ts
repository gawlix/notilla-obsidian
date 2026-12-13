// Seitenleiste ohne verschluckte Klicks: nur neu zeichnen, wenn sich das Sichtbare ändert, und nie, solange die Maus
// gedrückt ist. Sonst tauscht ein Neuzeichnen den Knopf zwischen Drücken und Loslassen aus und der Klick geht verloren.

export class RenderGate {
  private last: string | null = null
  private pressed = false
  private pending: (() => void) | null = null

  /** true, wenn `key` vom zuletzt gezeichneten Stand abweicht; merkt ihn sich dann. */
  changed(key: string): boolean {
    if (key === this.last) return false
    this.last = key
    return true
  }

  /** Nächstes Zeichnen auf jeden Fall erlauben (etwa nach einem Neuaufbau). */
  reset(): void { this.last = null }

  /** Jetzt zeichnen oder, bei gedrückter Maus, bis zum Loslassen warten (nur das letzte zählt). */
  run(draw: () => void): void {
    if (this.pressed) { this.pending = draw; return }
    draw()
  }

  press(): void { this.pressed = true }

  release(): void {
    this.pressed = false
    const draw = this.pending
    this.pending = null
    if (draw) draw()
  }
}
