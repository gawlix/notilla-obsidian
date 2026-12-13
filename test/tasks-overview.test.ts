import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTasks } from '../src/core/tasks/model.ts'
import { buildLists, dayHeading, lateLabel, type SourceLike } from '../src/core/tasks/overview.ts'

const D = '2026-12-09'
const inbox = {
  path: 'Aufgaben.md',
  tasks: parseTasks('- [ ] A ⏳ 2026-12-09\n- [ ] B\n- [-] Weg\n- [ ] I ⏳ 2026-12-12\n- [x] J ✅ 2026-12-08\n- [ ] K 📅 2026-12-15'),
}
const projects: SourceLike[] = [
  { path: 'Projekte/Q/Q.md', name: 'Q', color: 'blau', status: 'pausiert', tasks: parseTasks('- [ ] F ⏳ 2026-12-09\n- [x] Q1 ✅ 2026-12-09') },
  {
    path: 'Projekte/P/P.md', name: 'P', color: 'grün', status: 'aktiv',
    tasks: parseTasks('- [ ] C ⏳ 2026-12-07\n- [x] D\n- [/] E\n- [ ] G ⏳ 2026-12-20\n- [ ] L 📅 2026-12-09\n- [x] M ✅ 2026-12-09'),
  },
  { path: 'Projekte/R/R.md', name: 'R', color: 'akzent', status: 'aktiv', tasks: parseTasks('- [x] H ✅ 2026-12-01') },
  { path: 'Projekte/S/S.md', name: 'S', color: 'ziegel', status: 'archiv', tasks: parseTasks('- [x] S1 ✅ 2026-12-08') },
]
const titles = (rows: readonly { task: { title: string } }[]) => rows.map((r) => r.task.title)

test('Heute: Wann bis heute oder Frist bis heute, aus Eingang und aktiven Projekten', () => {
  const l = buildLists(projects, inbox, D)
  assert.deepEqual(titles(l.today), ['A', 'C', 'L'])
  assert.equal(l.today[0]?.project, null)
  assert.deepEqual(l.today[1]?.project, { name: 'P', color: 'grün' })
  assert.equal(l.today[1]?.lateDays, 2)
  assert.equal(l.today[1]?.path, 'Projekte/P/P.md')
})

test('Eingang: offene Aufgaben der Eingangsnotiz ohne Datum', () => {
  assert.deepEqual(titles(buildLists(projects, inbox, D).inbox), ['B'])
})

test('Geplant: Wann oder Frist in der Zukunft, nach Tag aufsteigend', () => {
  const l = buildLists(projects, inbox, D)
  assert.deepEqual(l.planned.map((g) => [g.day, titles(g.rows)]), [
    ['2026-12-12', ['I']], ['2026-12-15', ['K']], ['2026-12-20', ['G']],
  ])
})

test('Jederzeit: offene Aufgaben aktiver Projekte ohne Datum, nichts aus Heute oder Geplant', () => {
  const l = buildLists(projects, inbox, D)
  assert.deepEqual(l.anytime.map((g) => [g.name, titles(g.rows)]), [['P', ['E']]])
})

test('Logbuch: Erledigtes aus allen Projekten und dem Eingang, neuester Tag oben, ohne Datum unten', () => {
  const l = buildLists(projects, inbox, D)
  assert.deepEqual(l.logbook.map((g) => [g.day, titles(g.rows)]), [
    ['2026-12-09', ['M', 'Q1']], ['2026-12-08', ['J', 'S1']], ['2026-12-01', ['H']], [null, ['D']],
  ])
})

test('Zahlen; in der Leiste nur aktive Projekte mit offenen Aufgaben', () => {
  const l = buildLists(projects, inbox, D)
  assert.deepEqual(l.counts, { eingang: 1, heute: 3, geplant: 3, jederzeit: 1 })
  assert.deepEqual(l.projects, [{ path: 'Projekte/P/P.md', name: 'P', color: 'grün', done: 2, total: 6, open: 4 }])
})

test('ohne Eingangsnotiz', () => {
  const l = buildLists(projects, null, D)
  assert.deepEqual(titles(l.today), ['C', 'L'])
  assert.deepEqual(l.inbox, [])
})

test('dayHeading', () => {
  assert.equal(dayHeading('2026-12-09', D), 'Heute')
  assert.equal(dayHeading('2026-12-10', D), 'Morgen')
  assert.equal(dayHeading('2026-12-08', D), 'Gestern')
  assert.equal(dayHeading('2026-12-14', D), 'Montag, 14. Dezember')
  assert.equal(dayHeading('2027-01-04', D), 'Montag, 4. Januar 2027')
})

test('lateLabel', () => {
  assert.equal(lateLabel(0), null)
  assert.equal(lateLabel(1), 'seit gestern')
  assert.equal(lateLabel(3), 'seit 3 Tagen')
})
