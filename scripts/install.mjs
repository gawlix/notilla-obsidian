// Kopiert das gebaute Plugin in den Test-Vault (nur Mac, nur zum Testen).
import { copyFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const TEST_VAULT = process.env.NOTILLA_TEST_VAULT
  ?? join(homedir(), 'Library/Mobile Documents/iCloud~md~obsidian/Documents/Notilla Test')
const target = join(TEST_VAULT, '.obsidian/plugins/notilla')
mkdirSync(target, { recursive: true })
for (const f of ['main.js', 'manifest.json', 'styles.css']) copyFileSync(f, join(target, f))
console.log('installiert nach', target)
