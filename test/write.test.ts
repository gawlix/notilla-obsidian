import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setKeywordsChange } from '../src/vendor/props.ts'
import {
  addKeywordChange, applyChange, diffChange, fileKeywords, fileTags, keywordValues, keywordsLocked, removeKeywordChange, removeTagChange,
} from '../src/core/write.ts'

const add = (doc: string, name: string) => {
  const c = addKeywordChange(doc, name)
  return c === null ? null : applyChange(doc, c)
}

test('hinzufügen ans Ende des Frontmatters als Blockliste', () => {
  assert.equal(add('---\ntitel: x\n---\nText', 'Neu'), '---\ntitel: x\nstichworte:\n  - Neu\n---\nText')
})

test('ohne Frontmatter entsteht eins', () => {
  assert.equal(add('Text', 'Neu'), '---\nstichworte:\n  - Neu\n---\nText')
})

test('schlagwörter wird zu stichworte, maps bleibt unberührt (Oscar, 10.12.)', () => {
  const doc = '---\nmaps:\n  - A\nx: 1\nschlagwörter:\n  - B\n---\nT'
  assert.equal(add(doc, 'Neu'), '---\nmaps:\n  - A\nx: 1\nstichworte:\n  - B\n  - Neu\n---\nT')
})

test('Anführungszeichen wie formatValue', () => {
  const out = ['Ideen & Projekte', 'true', '007', '-x', 'a"b'].reduce((d, n) => add(d, n)!, 'T')
  assert.equal(out, '---\nstichworte:\n  - "Ideen & Projekte"\n  - "true"\n  - "007"\n  - "-x"\n  - "a\\"b"\n---\nT')
})

test('CRLF bleibt CRLF', () => {
  assert.equal(add('---\r\nx: 1\r\n---\r\nT', 'Neu'), '---\r\nx: 1\r\nstichworte:\r\n  - Neu\r\n---\r\nT')
})

test('Doppel wird nicht hinzugefügt (Groß/klein, NFD)', () => {
  const doc = '---\nschlagwörter:\n  - Ängste\n---\nT'
  assert.equal(addKeywordChange(doc, 'ängste'), null)
  assert.equal(addKeywordChange(doc, 'Ängste'), null)
})

test('letztes Schlagwort entfernen: Schlüssel weg, leeres Frontmatter weg', () => {
  const doc = '---\nschlagwörter:\n  - A\n---\nT'
  assert.equal(applyChange(doc, removeKeywordChange(doc, 'a')), 'T')
  const doc2 = '---\nx: 1\nschlagwörter:\n  - A\n  - B\n---\nT'
  assert.equal(applyChange(doc2, removeKeywordChange(doc2, 'A')), '---\nx: 1\nstichworte:\n  - B\n---\nT')
})

test('von Hand gepflegt: gesperrt, nichts geschrieben', () => {
  const doc = '---\nschlagwörter:\n  unter: x\n---\n'
  assert.equal(keywordsLocked(doc), true)
  assert.equal(addKeywordChange(doc, 'Neu'), null)
  assert.equal(keywordsLocked('---\nschlagwörter: [a] # Kommentar\n---\n'), true)
  assert.equal(keywordsLocked('---\nschlagwörter:\n  - a # Kommentar\n---\n'), true)
  assert.equal(keywordsLocked('---\nschlagwörter:\n  - a\n---\n'), false)
})

test('fileKeywords liest in Datei-Reihenfolge, alte Links als Name', () => {
  assert.deepEqual(fileKeywords('---\nschlagwörter:\n  - B\n  - "[[A]]"\nmaps: [C]\n---\n'), ['B', 'A'])
})

test('keywordValues behält rohe Werte, alte Links bleiben beim Hinzufügen stehen', () => {
  const doc = '---\nschlagwörter:\n  - "[[A]]"\n---\nT'
  assert.deepEqual(keywordValues(doc), ['[[A]]'])
  assert.equal(add(doc, 'B'), '---\nstichworte:\n  - "[[A]]"\n  - B\n---\nT')
})

test('stichworte vor schlagwörter; maps zählt nicht und bleibt stehen', () => {
  const doc = '---\nschlagwörter:\n  - B\nstichworte:\n  - A\nmaps: [C]\n---\nT'
  assert.deepEqual(fileKeywords(doc), ['A', 'B'])
  assert.equal(add(doc, 'D'), '---\nstichworte:\n  - A\n  - B\n  - D\nmaps: [C]\n---\nT')
})

test('Tags lesen und entfernen', () => {
  const doc = '---\ntags:\n  - a\n  - b\n---\nT'
  assert.deepEqual(fileTags(doc), ['a', 'b'])
  assert.equal(applyChange(doc, removeTagChange(doc, 'a')), '---\ntags:\n  - b\n---\nT')
  const one = '---\ntags: [x]\n---\nT'
  assert.equal(applyChange(one, removeTagChange(one, 'x')), 'T')
})

// Byte-Vergleich mit Notillas Editor-Logik an echten Notizen aus Notilla (nur lesen; der Test-Vault ist ohne Schlagwörter)
const VAULT = join(homedir(), 'Library/Mobile Documents/com~apple~CloudDocs/Notilla/Oscar')
test('Byte-Vergleich an 20 echten Notizen', { skip: !existsSync(VAULT) }, () => {
  const files: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      if (name.startsWith('.') || files.length >= 400) continue
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (name.endsWith('.md')) files.push(p)
    }
  }
  walk(VAULT)
  const withKeywords = files.filter((f) => readFileSync(f, 'utf8').includes('schlagwörter:')).slice(0, 20)
  assert.ok(withKeywords.length >= 10, `nur ${withKeywords.length} Notizen mit Schlagwörtern`)
  for (const f of withKeywords) {
    const doc = readFileSync(f, 'utf8')
    if (keywordsLocked(doc)) continue
    const c = addKeywordChange(doc, 'Testwort')
    assert.ok(c !== null, f)
    assert.equal(applyChange(doc, c), applyChange(doc, setKeywordsChange(doc, [...keywordValues(doc), 'Testwort'], 'stichworte')), f)
  }
})

test('renameKeywordChange ersetzt den Namen an seiner Stelle', async () => {
  const { renameKeywordChange, applyChange } = await import('../src/core/write.ts')
  const doc = '---\nschlagwörter:\n  - Angst\n  - Psychologie\n---\nText\n'
  const c = renameKeywordChange(doc, 'angst', 'Ängste')
  assert.ok(c)
  assert.equal(applyChange(doc, c), '---\nstichworte:\n  - Ängste\n  - Psychologie\n---\nText\n')
})

test('renameKeywordChange führt zusammen, wenn der neue Name schon da ist', async () => {
  const { renameKeywordChange, applyChange } = await import('../src/core/write.ts')
  const doc = '---\nschlagwörter:\n  - Angst\n  - Ängste\n---\n'
  const c = renameKeywordChange(doc, 'Angst', 'Ängste')
  assert.ok(c)
  assert.equal(applyChange(doc, c), '---\nstichworte:\n  - Ängste\n---\n')
})

test('renameKeywordChange: ohne das Schlagwort keine Änderung, von Hand gepflegt null', async () => {
  const { renameKeywordChange, isNoChange } = await import('../src/core/write.ts')
  const c = renameKeywordChange('---\nschlagwörter:\n  - X\n---\n', 'Y', 'Z')
  assert.ok(c && isNoChange(c))
  assert.equal(renameKeywordChange('---\nschlagwörter:\n  - Y\n  - a # Kommentar\n---\n', 'Y', 'Z'), null)
})

test('diffChange: nur der geänderte Teil, keine Änderung bei Gleichheit', () => {
  assert.deepEqual(diffChange('abcdef', 'abXYef'), { from: 2, to: 4, insert: 'XY' })
  assert.deepEqual(diffChange('abc', 'abc'), { from: 0, to: 0, insert: '' })
  assert.deepEqual(diffChange('aa', 'aaa'), { from: 2, to: 2, insert: 'a' })
  assert.deepEqual(diffChange('---\nx: 1\n---\n', '---\nx: 1\ny: 2\n---\n'), { from: 9, to: 9, insert: 'y: 2\n' })
  for (const [a, b] of [['😀a', '😁a'], ['', 'neu'], ['alt', '']] as const) assert.equal(applyChange(a, diffChange(a, b)), b)
})

test('migrateKeywordsChange: alte Schlüssel werden zu stichworte, sonst nichts', async () => {
  const { migrateKeywordsChange, applyChange, isNoChange } = await import('../src/core/write.ts')
  const doc = '---\ntitel: x\nschlagwörter:\n  - A\nmaps: [B]\n---\nT'
  const c = migrateKeywordsChange(doc)
  assert.ok(c)
  assert.equal(applyChange(doc, c), '---\ntitel: x\nstichworte:\n  - A\nmaps: [B]\n---\nT')
  assert.ok(isNoChange(migrateKeywordsChange('---\nstichworte:\n  - A\n---\nT')!))
  assert.ok(isNoChange(migrateKeywordsChange('Text ohne Kopf')!))
  assert.equal(migrateKeywordsChange('---\nschlagwörter:\n  unter: x\n---\n'), null)
})

test('ensureKeywordChange: schon gesetzt ist kein Fehler, gesperrt schon', async () => {
  const { ensureKeywordChange, isNoChange } = await import('../src/core/write.ts')
  const doc = '---\nstichworte:\n  - Ängste\n---\nT'
  const same = ensureKeywordChange(doc, 'ängste')
  assert.ok(same !== null && isNoChange(same))
  assert.equal(applyChange(doc, ensureKeywordChange(doc, 'Neu')!), '---\nstichworte:\n  - Ängste\n  - Neu\n---\nT')
  assert.equal(ensureKeywordChange('---\nschlagwörter: [a] # x\n---\n', 'b'), null)
})
