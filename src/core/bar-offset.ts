// Untere Leiste am iPhone: Obsidians schwebende Leiste liegt über dem unteren Rand des Inhalts.
// Um so viel muss unsere Leiste nach oben rücken.

export interface NavbarBox {
  top: number
  height: number
}

/** Verdeckte Höhe in ganzen Pixeln: vom oberen Rand der schwebenden Leiste bis zum unteren Rand des Inhalts. */
export function navbarOverlap(contentBottom: number, navbar: NavbarBox | null): number {
  if (navbar === null || navbar.height <= 0) return 0
  return Math.max(0, Math.ceil(contentBottom - navbar.top))
}
