import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8')

/** Alle Regeln als [Selektor, Rumpf], Kommentare entfernt, @media-Blöcke ausgelassen. */
function rules(src: string): Array<[string, string]> {
  const clean = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
  const out: Array<[string, string]> = []
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) out.push([m[1]!.trim(), m[2]!])
  return out
}

const phone = rules(css).filter(([sel]) => sel.includes('.is-phone'))

test('iPhone: Notilla-Seiten laufen unter Obsidians Kopfzeile durch statt eine leere Leiste oben zu lassen', () => {
  const leaf = phone.find(([sel, body]) => sel.includes('[data-type^="notilla-"]') && /--view-top-spacing:\s*0/.test(body))
  assert.ok(leaf, 'Regel setzt --view-top-spacing für Notilla-Seiten auf 0')
  assert.ok(phone.some(([, body]) => /--notilla-obs-top:\s*var\(--view-top-spacing/.test(body)), 'Obsidians Wert wird am body gemerkt')
  assert.ok(/--notilla-top:\s*var\(--notilla-obs-top/.test(leaf![1]), '--notilla-top gilt nur in Notilla-Seiten des Hauptbereichs')
  for (const [sel, body] of phone) {
    if (/--notilla-top[,)]/.test(body) && !/--notilla-top,\s*0px/.test(body)) assert.fail(`${sel}: var(--notilla-top) ohne Ersatzwert 0px`)
  }
})

test('iPhone: Seitenfeld der Anhänge beginnt unter Obsidians Kopfzeile', () => {
  assert.ok(phone.some(([sel, body]) => sel.includes('.notilla-attach-inspector') && /(?:^|[;\s])top:\s*var\(--notilla-top/.test(body)))
})

test('iPhone: jede Seite endet über Obsidians schwebender Leiste, ohne feste Riesenabstände', () => {
  const ends = ['.notilla-overview-body', '.notilla-page-body', '.notilla-lit-body', '.notilla-work-body', '.notilla-inbox-col',
    '.notilla-projects-body', '.notilla-project-body', '.notilla-tasks-body', '.notilla-attach-body']
  for (const cls of ends) {
    const hit = phone.some(([sel, body]) => sel.includes(cls) && /padding-bottom:\s*calc\(var\(--notilla-bottom/.test(body))
    assert.ok(hit, `${cls}: unterer Abstand richtet sich nach --notilla-bottom`)
  }
})

test('iPhone: keine Schrift unter 13 px in den Handy-Regeln', () => {
  for (const [sel, body] of phone) {
    for (const m of body.matchAll(/font-size:\s*([\d.]+)px/g)) {
      assert.ok(Number(m[1]) >= 13, `${sel}: font-size ${m[1]}px`)
    }
  }
})

test('iPhone: Knöpfe der Suche, Inbox, Schnellerfassung und Leiste sind mindestens 36 px hoch', () => {
  const targets = ['button.notilla-pal-chip', 'button.notilla-inbox-chip', 'button.notilla-quick-chip', '.notilla-bpill', 'button.notilla-tab-btn', 'button.notilla-chip']
  for (const cls of targets) {
    const height = /(?:^|[;\s])(?:min-)?height:\s*(\d+)px/
    const hit = phone.find(([sel, body]) => sel.split(/[\s,]+/).some((part) => part.endsWith(cls)) && height.test(body))
    assert.ok(hit, `${cls}: Handy-Regel mit Höhe`)
    const h = Number(height.exec(hit[1])![1])
    assert.ok(h >= 36, `${cls}: ${h}px`)
  }
})
