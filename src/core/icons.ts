// Welches Icon vor einem Ordner oder einer Datei steht: das eigene (mit Farbe), sonst ein Standard-Icon wie in Notilla.
import type { IconChoice } from './data.ts'

export type ShownIcon = IconChoice & { standard: boolean }

const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|heic|avif)$/i

export function iconFor(path: string, folder: boolean, icons: Readonly<Record<string, IconChoice>>, standard: boolean): ShownIcon | null {
  const own = icons[path.normalize('NFC')]
  if (own) return { ...own, standard: false }
  if (!standard) return null
  if (folder) return { name: 'folder', standard: true }
  if (/\.md$/i.test(path)) return { name: 'file-text', standard: true }
  if (IMAGE.test(path)) return { name: 'image', standard: true }
  if (/\.canvas$/i.test(path)) return { name: 'layout-dashboard', standard: true }
  return { name: 'file', standard: true }
}
