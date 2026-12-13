// Kleine Zeichen der Projekte: Farbe, Fortschrittsring (Liste, Kanban) und Tortenkreis (Projektkopf wie Things).
import type { ProjectColor } from '../core/projects.ts'

const COLORS: Record<ProjectColor, string> = {
  akzent: 'var(--interactive-accent)',
  ziegel: '#C2552D',
  blau: '#3B82F6',
  grün: '#22A06B',
  indigo: '#5B5FD6',
}

export function projectColor(c: ProjectColor): string {
  return COLORS[c]
}

const NS = 'http://www.w3.org/2000/svg'

function svg(parent: HTMLElement, size: number, label: string): SVGSVGElement {
  const el = document.createElementNS(NS, 'svg')
  el.setAttribute('width', String(size))
  el.setAttribute('height', String(size))
  el.setAttribute('viewBox', '0 0 20 20')
  el.setAttribute('role', 'img')
  el.setAttribute('aria-label', label)
  parent.appendChild(el)
  return el
}

function node(parent: SVGElement, tag: string, attrs: Record<string, string>): void {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  parent.appendChild(el)
}

const label = (done: number, total: number) => `${done} von ${total} erledigt`

/** Ring wie Entwurf A/B: grauer Kreis, darüber der erledigte Anteil in der Projektfarbe. */
export function progressRing(parent: HTMLElement, done: number, total: number, color: string, size = 20): void {
  const s = svg(parent, size, label(done, total))
  s.addClass('notilla-ring')
  const c = 2 * Math.PI * 8
  const f = total === 0 ? 0 : done / total
  node(s, 'circle', { cx: '10', cy: '10', r: '8', fill: 'none', class: 'notilla-ring-track', 'stroke-width': '2.5' })
  if (f > 0) {
    node(s, 'circle', {
      cx: '10', cy: '10', r: '8', fill: 'none', stroke: color, 'stroke-width': '2.5', 'stroke-linecap': 'round',
      'stroke-dasharray': `${(c * f).toFixed(1)} ${c.toFixed(1)}`, transform: 'rotate(-90 10 10)',
    })
  }
}

/** Tortenkreis wie Things: Kreislinie, innen der erledigte Anteil als gefülltes Stück. */
export function progressPie(parent: HTMLElement, done: number, total: number, color: string, size = 26): void {
  const s = svg(parent, size, label(done, total))
  s.addClass('notilla-pie')
  node(s, 'circle', { cx: '10', cy: '10', r: '8.5', fill: 'none', stroke: color, 'stroke-width': '1.6' })
  const f = total === 0 ? 0 : Math.min(1, done / total)
  if (f >= 1) { node(s, 'circle', { cx: '10', cy: '10', r: '7', fill: color }); return }
  if (f <= 0) return
  const a = f * 2 * Math.PI
  const x = 10 + 7 * Math.sin(a)
  const y = 10 - 7 * Math.cos(a)
  node(s, 'path', { d: `M10 10 L10 3 A7 7 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`, fill: color })
}
