import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Obsidian ruft beim Öffnen view.open(containerEl), onOpen, onClose, load … auf. Ein Feld gleichen Namens in einer
// eigenen Ansicht verdeckt das still: die Seite bleibt leer, ohne Fehler (Literatur, 09.12.).
const RESERVED = ['open', 'close', 'load', 'unload', 'onload', 'onunload', 'setState', 'getState', 'setEphemeralState']

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : []
  })
}

test('keine Ansicht verdeckt Obsidians Methoden mit einem gleichnamigen Feld', () => {
  const bad: string[] = []
  for (const f of files(join(import.meta.dirname, '../src'))) {
    const text = readFileSync(f, 'utf8')
    if (!/extends\s+(ItemView|View|Base|Modal|FuzzySuggestModal)\b/.test(text)) continue
    for (const name of RESERVED) {
      if (new RegExp(`^\\s*(?:private|protected|public)?\\s*(?:readonly\\s+)?${name}\\s*=`, 'm').test(text)) bad.push(`${f}: ${name}`)
    }
  }
  assert.deepEqual(bad, [])
})
