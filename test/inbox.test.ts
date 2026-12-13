import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildInbox, firstLine, hasAttachment, isInboxNote, isTagged, pushRecent, targetPath, type InboxNote } from '../src/core/inbox.ts'

test('isInboxNote: nur Markdown direkt im Ordner', () => {
  assert.equal(isInboxNote('Inbox/a.md', 'Inbox'), true)
  assert.equal(isInboxNote('Inbox/sub/a.md', 'Inbox'), false)
  assert.equal(isInboxNote('Inbox/a.png', 'Inbox'), false)
  assert.equal(isInboxNote('Einkäufe/a.md', 'Einkäufe'), true)
  assert.equal(isInboxNote('Einkäufe'.normalize('NFD') + '/a.md', 'Einkäufe'), true)
  assert.equal(isInboxNote('a.md', ''), false)
})

test('firstLine: erste Textzeile ohne Eigenschaften und Überschriften', () => {
  assert.equal(firstLine('---\nstichworte: [x]\n---\n# Titel\n\nErster **Satz** hier.\nZweiter'), 'Erster Satz hier.')
  assert.equal(firstLine('Siehe [[Notiz|Anzeige]] und [Link](http://x)'), 'Siehe Anzeige und Link')
  assert.equal(firstLine('x'.repeat(200)).length, 140)
  assert.equal(firstLine(''), '')
})

test('hasAttachment: Bilder und Dateien, keine eingebetteten Notizen', () => {
  assert.equal(hasAttachment('Text ![[bild.png]]'), true)
  assert.equal(hasAttachment('![[Andere Notiz]]'), false)
  assert.equal(hasAttachment('![](a.pdf)'), true)
  assert.equal(hasAttachment('nichts'), false)
})

test('isTagged: mindestens ein Stichwort', () => {
  assert.equal(isTagged('---\nstichworte:\n  - Preis\n---\n'), true)
  assert.equal(isTagged('---\nstichworte: []\n---\n'), false)
  assert.equal(isTagged('Text'), false)
})

const at = (y: number, m: number, d: number, h = 9, min = 14): number => new Date(y, m - 1, d, h, min).getTime()
const note = (name: string, ctime: number, doc = 'Text'): InboxNote => ({ path: `Inbox/${name}.md`, name, ctime, doc })

test('buildInbox: Gruppen nach Tagen, neueste zuerst', () => {
  const now = new Date(2026, 11, 9, 12, 0)
  const notes = [
    note('alt', at(2026, 11, 20)),
    note('heute', at(2026, 12, 9, 9, 14)),
    note('gestern', at(2026, 12, 8)),
    note('woche', at(2026, 12, 7)),
    note('heute2', at(2026, 12, 9, 11, 0)),
  ]
  const { groups } = buildInbox(notes, now, 'all')
  assert.deepEqual(groups.map((g) => g.name), ['Heute', 'Gestern', 'Diese Woche', 'Älter'])
  assert.deepEqual(groups[0]!.rows.map((r) => r.name), ['heute2', 'heute'])
  assert.equal(groups[0]!.rows[1]!.when, '09:14')
  assert.equal(groups[1]!.rows[0]!.when, 'Gestern')
  assert.equal(groups[2]!.rows[0]!.when, 'Mo')
  assert.equal(groups[3]!.rows[0]!.when, '20.11.')
  assert.deepEqual(buildInbox([note('heute', at(2026, 12, 9))], now, 'all').groups.map((g) => g.name), ['Heute'])
})

test('buildInbox: Zahlen je Filter, Filter wirkt', () => {
  const now = new Date(2026, 11, 9, 12, 0)
  const notes = [
    note('a', at(2026, 12, 9), '---\nstichworte: [X]\n---\nText'),
    note('b', at(2026, 12, 9), 'Bild ![[x.png]]'),
    note('c', at(2026, 12, 9)),
  ]
  const r = buildInbox(notes, now, 'untagged')
  assert.deepEqual(r.counts, { all: 3, untagged: 2, attachments: 1 })
  assert.deepEqual(r.groups.flatMap((g) => g.rows.map((x) => x.name)).sort(), ['b', 'c'])
  assert.deepEqual(buildInbox(notes, now, 'attachments').groups.flatMap((g) => g.rows.map((x) => x.name)), ['b'])
})

test('pushRecent: vorne, ohne Doppel, höchstens 5', () => {
  assert.deepEqual(pushRecent(['A', 'B', 'C', 'D', 'E'], 'C'), ['C', 'A', 'B', 'D', 'E'])
  assert.deepEqual(pushRecent(['A', 'B', 'C', 'D', 'E'], 'F'), ['F', 'A', 'B', 'C', 'D'])
})

test('targetPath: Zielpfad im Ordner oder in der Wurzel', () => {
  assert.equal(targetPath('Inbox/Idee.md', 'Riserity'), 'Riserity/Idee.md')
  assert.equal(targetPath('Inbox/Idee.md', ''), 'Idee.md')
  const nfd = 'Über'.normalize('NFD')
  assert.equal(targetPath('Inbox/Idee.md', nfd), `${nfd}/Idee.md`)
  const name = 'Bär.md'.normalize('NFD')
  assert.equal(targetPath(`Inbox/${name}`, 'X'), `X/${name}`)
})

test('firstLine: leere Eigenschaften, Schlagwort-Zeile, Unterstriche im Wort', () => {
  assert.equal(firstLine('---\n---\nHallo'), 'Hallo')
  assert.equal(firstLine('#idee Text dazu'), '#idee Text dazu')
  assert.equal(firstLine('snake_case bleibt'), 'snake_case bleibt')
})

test('hasAttachment: Notiz mit Punkt im Namen ist kein Anhang', () => {
  assert.equal(hasAttachment('![[Version 1.10]]'), false)
  assert.equal(hasAttachment('![[scan.pdf#page=2]]'), true)
})
