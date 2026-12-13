import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyChange } from '../src/core/write.ts'
import { findByPath, invalidProjectName, newProjectDoc, projectMeta, projectNotePaths, setProjectDueChange, setProjectStatusChange } from '../src/core/projects.ts'

test('Hauptnotizen finden, NFD-Ordner, keine tieferen, lose nur mit typ', () => {
  const files = [
    { path: 'Projekte/Glaube/Glaube.md' }, { path: 'Projekte/Glaube/Hooks.md' },
    { path: 'Projekte/Bär/Bär.md' }, { path: 'Projekte/Archiv/X/X.md' },
    { path: 'Projekte/Lose.md' }, { path: 'Projekte/Nein.md' }, { path: 'Andere/A/A.md' },
  ]
  assert.deepEqual(projectNotePaths(files, 'Projekte', (p) => p === 'Projekte/Lose.md').sort(),
    ['Projekte/Bär/Bär.md', 'Projekte/Glaube/Glaube.md', 'Projekte/Lose.md'])
})

test('Meta mit Vorgaben', () => {
  const m = projectMeta('P', '---\ntyp: projekt\nstatus: pausiert\nfrist: 2026-12-31\nfarbe: blau\n---\nZiel: Alles klar.\n')
  assert.deepEqual(m, { name: 'P', status: 'pausiert', due: '2026-12-31', color: 'blau', goal: 'Alles klar.', finished: null })
  assert.equal(projectMeta('Q', 'nix').status, 'aktiv')
  assert.equal(projectMeta('Q', '---\nfarbe: lila\n---\n').color, 'akzent')
  assert.equal(projectMeta('Q', '---\nstatus: Fertig\n---\n').status, 'fertig')
})

test('Status fertig setzt abgeschlossen, zurück leert es', () => {
  const d = '---\ntyp: projekt\nstatus: aktiv\nabgeschlossen:\n---\nZiel: X\n'
  const f = applyChange(d, setProjectStatusChange(d, 'fertig', '2026-12-09'))
  assert.equal(projectMeta('P', f).status, 'fertig')
  assert.equal(projectMeta('P', f).finished, '2026-12-09')
  assert.ok(f.endsWith('Ziel: X\n'))
  const back = applyChange(f, setProjectStatusChange(f, 'aktiv', '2026-12-09'))
  assert.equal(projectMeta('P', back).finished, null)
  assert.equal(projectMeta('P', back).status, 'aktiv')
})

test('Status in Notiz ohne Frontmatter', () => {
  const d = 'Ziel: Y\n'
  assert.equal(projectMeta('P', applyChange(d, setProjectStatusChange(d, 'pausiert', '2026-12-09'))).status, 'pausiert')
})

test('Neues Projekt', () => {
  const d = newProjectDoc({ goal: 'Ziel A', color: 'grün', due: null })
  assert.equal(d, '---\ntyp: projekt\nstatus: aktiv\nfrist:\nfarbe: grün\nabgeschlossen:\n---\nZiel: Ziel A\n\n## Aufgaben\n\n## Zettel\n')
  assert.ok(newProjectDoc({ goal: '', color: 'akzent', due: '2026-12-31' }).includes('frist: 2026-12-31\n'))
  assert.equal(invalidProjectName('A/B'), true)
  assert.equal(invalidProjectName(' '), true)
  assert.equal(invalidProjectName('.geheim'), true)
  assert.equal(invalidProjectName('Webseite 2'), false)
})

test('findByPath: Eingangsnotiz mit Umlaut wird auch in NFD-Schreibweise gefunden', () => {
  const files = [{ path: 'Einkäufe.md' }, { path: 'Andere.md' }]
  assert.equal(findByPath(files, 'Einkäufe.md')?.path, 'Einkäufe.md')
  assert.equal(findByPath(files, 'Fehlt.md'), undefined)
})

test('Status archiv: wird gelesen, ein schon gesetztes abgeschlossen bleibt', () => {
  assert.equal(projectMeta('Q', '---\nstatus: archiv\n---\n').status, 'archiv')
  const d = '---\nstatus: fertig\nabgeschlossen: 2026-12-01\n---\nZiel: X\n'
  const a = applyChange(d, setProjectStatusChange(d, 'archiv', '2026-12-10'))
  assert.equal(projectMeta('P', a).status, 'archiv')
  assert.equal(projectMeta('P', a).finished, '2026-12-01')
  const e = '---\nstatus: aktiv\n---\nZiel: X\n'
  assert.equal(projectMeta('P', applyChange(e, setProjectStatusChange(e, 'archiv', '2026-12-10'))).finished, '2026-12-10')
})

test('Frist nachträglich setzen und entfernen', () => {
  const d = '---\ntyp: projekt\nstatus: aktiv\nfrist:\n---\nZiel: X\n'
  const s = applyChange(d, setProjectDueChange(d, '2026-12-31'))
  assert.equal(projectMeta('P', s).due, '2026-12-31')
  assert.equal(projectMeta('P', applyChange(s, setProjectDueChange(s, null))).due, null)
  assert.equal(projectMeta('P', applyChange('Ziel: Y\n', setProjectDueChange('Ziel: Y\n', '2027-01-15'))).due, '2027-01-15')
})
