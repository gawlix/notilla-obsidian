import esbuild from 'esbuild'

const prod = process.argv.includes('--production')
await esbuild.build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'cjs',
  target: 'es2022',
  platform: 'browser',
  outfile: 'main.js',
  sourcemap: prod ? false : 'inline',
  minify: prod,
  // Test-Befehle („… (Test)“) nur in der Entwickler-Fassung, nicht in der ausgelieferten
  define: { __NOTILLA_DEV__: prod ? 'false' : 'true' },
  external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*'],
  logLevel: 'info',
})
