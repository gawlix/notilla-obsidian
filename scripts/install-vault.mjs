// Baut Notilla frisch und kopiert es in einen echten Obsidian-Tresor.
//   npm run einbauen -- "/Pfad/zum/Tresor"
// Ohne Pfad: listet die Tresore in iCloud. Kopiert nur main.js, manifest.json und styles.css; data.json (Einstellungen
// des Tresors) bleibt, wie sie ist. Einschalten danach in Obsidian → Einstellungen → Community-Plugins.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pluginDir = resolve(here, '..')
const repoDir = resolve(pluginDir, '..')
const icloud = join(homedir(), 'Library/Mobile Documents/iCloud~md~obsidian/Documents')
const FILES = ['main.js', 'manifest.json', 'styles.css']

const isVault = (p) => existsSync(join(p, '.obsidian')) && statSync(join(p, '.obsidian')).isDirectory()

function listVaults() {
  if (!existsSync(icloud)) return []
  return readdirSync(icloud).map((n) => join(icloud, n)).filter((p) => statSync(p).isDirectory() && isVault(p))
}

function fail(msg) {
  console.error(msg)
  process.exit(1)
}

const arg = process.argv[2]
if (arg === undefined || arg.trim() === '') {
  const vaults = listVaults()
  console.log('Bitte den Tresor angeben:  npm run einbauen -- "/Pfad/zum/Tresor"')
  if (vaults.length > 0) {
    console.log('\nTresore in iCloud:')
    for (const v of vaults) console.log(`  "${v}"`)
  }
  process.exit(1)
}

const vault = resolve(arg.replace(/^~(?=\/|$)/, homedir()))
if (!existsSync(vault) || !statSync(vault).isDirectory()) fail(`Diesen Ordner gibt es nicht: ${vault}`)
if (!isVault(vault)) fail(`Das ist kein Obsidian-Tresor (kein Ordner .obsidian darin): ${vault}`)
if (!relative(repoDir, vault).startsWith('..')) fail('Der Tresor liegt im Projektordner. Abgebrochen.')

// Immer frisch bauen: nie eine alte main.js ausliefern
const started = Date.now()
execFileSync(process.execPath, ['esbuild.config.mjs', '--production'], { cwd: pluginDir, stdio: 'inherit' })
if (statSync(join(pluginDir, 'main.js')).mtimeMs < started - 1000) fail('main.js wurde nicht neu gebaut. Abgebrochen.')

const target = join(vault, '.obsidian/plugins/notilla')
mkdirSync(target, { recursive: true })
for (const f of FILES) copyFileSync(join(pluginDir, f), join(target, f))
console.log(`\nNotilla eingebaut in: ${vault}`)
console.log('In Obsidian: Einstellungen → Community-Plugins → Notilla einschalten (oder Obsidian neu laden).')
