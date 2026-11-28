// Local fallback build with esbuild only (used when Vite cannot start on this machine).
// Produces the same dist/ layout the screenshot script serves. CI uses `vite build`.
import { build } from 'esbuild'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

rmSync('dist', { recursive: true, force: true })
mkdirSync('dist/assets', { recursive: true })
await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  outdir: 'dist/assets',
  entryNames: 'app',
  loader: { '.woff2': 'file' },
  assetNames: '[name]',
  minify: true,
  logLevel: 'warning',
})
cpSync('public', 'dist', { recursive: true })
const html = readFileSync('index.html', 'utf8')
  .replace('<script type="module" src="/src/main.ts"></script>', '<script type="module" src="./assets/app.js"></script>')
  .replace('</head>', '    <link rel="stylesheet" href="./assets/app.css" />\n  </head>')
writeFileSync('dist/index.html', html)
console.log('built dist/ with esbuild')
