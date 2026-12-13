// Karte dieser Notiz: Nachbarn in Tiefe 1 auf Canvas, mit d3-force (nur hier importiert). Menü Beide / Eingehend / Ausgehend.
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force'
import { Keymap, TFile } from 'obsidian'
import { registerTool, type ToolContext } from './registry.ts'

type Dir = 'both' | 'in' | 'out'
interface Node extends SimulationNodeDatum { id: string; title: string; center: boolean }
type Link = SimulationLinkDatum<Node>

let lastDir: Dir = 'both'

function graph(ctx: ToolContext, dir: Dir): { nodes: Node[]; links: Link[] } {
  const resolved = ctx.plugin.app.metadataCache.resolvedLinks
  const me = ctx.file.path
  const ids = new Set<string>()
  const links: { source: string; target: string }[] = []
  if (dir !== 'in') for (const t of Object.keys(resolved[me] ?? {})) if (t !== me) { ids.add(t); links.push({ source: me, target: t }) }
  if (dir !== 'out') for (const [src, ts] of Object.entries(resolved)) if (src !== me && ts[me]) { ids.add(src); links.push({ source: src, target: me }) }
  const title = (p: string) => p.slice(p.lastIndexOf('/') + 1).replace(/\.md$/i, '')
  const nodes: Node[] = [{ id: me, title: ctx.file.basename, center: true, x: 0, y: 0 }, ...[...ids].map((id) => ({ id, title: title(id), center: false }))]
  const byId = new Map(nodes.map((n) => [n.id, n]))
  return { nodes, links: links.map((l) => ({ source: byId.get(l.source) as Node, target: byId.get(l.target) as Node })) }
}

registerTool({
  kind: 'localGraph', title: 'Karte dieser Notiz', icon: 'git-fork', fills: true,
  render(el, ctx) {
    const bar = el.createDiv({ cls: 'notilla-graph-bar' })
    const select = bar.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Richtung' } })
    for (const [v, t] of [['both', 'Beide'], ['in', 'Eingehend'], ['out', 'Ausgehend']] as const) select.createEl('option', { value: v, text: t })
    select.value = lastDir
    const canvas = el.createEl('canvas', { cls: 'notilla-graph' })
    const c2d = canvas.getContext('2d')
    if (!c2d) return () => {}
    const css = getComputedStyle(document.body)
    const color = (v: string, f: string) => css.getPropertyValue(v).trim() || f
    let nodes: Node[] = []
    let links: Link[] = []
    let w = 0
    let h = 0
    const sim = forceSimulation<Node>().stop()
    const draw = () => {
      const dpr = window.devicePixelRatio || 1
      c2d.setTransform(dpr, 0, 0, dpr, 0, 0)
      c2d.clearRect(0, 0, w, h)
      c2d.save()
      c2d.translate(w / 2, h / 2)
      c2d.strokeStyle = color('--background-modifier-border', '#ccc')
      c2d.lineWidth = 1
      for (const l of links) {
        const a = l.source as Node, b = l.target as Node
        c2d.beginPath(); c2d.moveTo(a.x ?? 0, a.y ?? 0); c2d.lineTo(b.x ?? 0, b.y ?? 0); c2d.stroke()
      }
      c2d.font = `12px ${color('--font-interface', 'sans-serif')}`
      c2d.textAlign = 'center'
      for (const n of nodes) {
        c2d.beginPath()
        c2d.arc(n.x ?? 0, n.y ?? 0, n.center ? 8 : 5, 0, Math.PI * 2)
        c2d.fillStyle = n.center ? color('--interactive-accent', '#6E7DFF') : color('--text-muted', '#888')
        c2d.fill()
        c2d.fillStyle = color('--text-normal', '#222')
        c2d.fillText(n.title.length > 28 ? n.title.slice(0, 27) + '…' : n.title, n.x ?? 0, (n.y ?? 0) + (n.center ? 22 : 18))
      }
      c2d.restore()
    }
    const size = () => {
      const r = canvas.getBoundingClientRect()
      w = r.width; h = r.height
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
      draw()
    }
    const load = () => {
      const g = graph(ctx, lastDir)
      nodes = g.nodes; links = g.links
      sim.nodes(nodes)
        .force('link', forceLink<Node, Link>(links).distance(90))
        .force('charge', forceManyBody().strength(-220))
        .force('x', forceX(0).strength(0.06))
        .force('y', forceY(0).strength(0.06))
        .force('collide', forceCollide(26))
        .alpha(1).on('tick', draw).restart()
      if (nodes.length === 1) draw()
    }
    select.addEventListener('change', () => { lastDir = select.value as Dir; load() })
    canvas.addEventListener('click', (ev) => {
      const r = canvas.getBoundingClientRect()
      const x = ev.clientX - r.left - w / 2, y = ev.clientY - r.top - h / 2
      const hit = nodes.find((n) => Math.hypot((n.x ?? 0) - x, (n.y ?? 0) - y) < 14)
      if (!hit || hit.center) return
      const f = ctx.plugin.app.vault.getAbstractFileByPath(hit.id)
      if (f instanceof TFile) void ctx.plugin.app.workspace.getLeaf(Keymap.isModEvent(ev)).openFile(f)
    })
    const ro = new ResizeObserver(size)
    ro.observe(canvas)
    load()
    return () => { sim.stop(); ro.disconnect() }
  },
})
