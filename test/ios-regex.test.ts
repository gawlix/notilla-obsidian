import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// iOS-Safari kennt Lookbehind erst ab 16.4. Ein Muster mit (?<= oder (?<! auf Modulebene würde das ganze Plugin
// auf älteren iPhones am Laden hindern, in einer Funktion die Funktion abstürzen lassen.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : []
  })
}

test('kein Lookbehind in regulären Ausdrücken', () => {
  const hits = files('src').filter((f) => /\(\?<[=!]/.test(readFileSync(f, 'utf8')))
  assert.deepEqual(hits, [])
})
