// Local visual check: serve dist/ and capture screenshots with headless Chrome.
// Usage: node scripts/shots.mjs [outDir] [only-name,...]
import { createServer } from 'node:http'
import { readFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { join, extname, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'

const out = resolve(process.argv[2] || join(tmpdir(), 'aka-shots'))
const only = process.argv[3] ? process.argv[3].split(',') : null
mkdirSync(out, { recursive: true })
const root = resolve('dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  let p = resolve(join(root, decodeURIComponent(url.pathname)))
  if (!p.startsWith(root)) return res.writeHead(403).end()
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html')
  if (!existsSync(p)) return res.writeHead(404).end()
  res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' })
  res.end(readFileSync(p))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const port = server.address().port
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync)
const P = [412, 892]
const L = [892, 412]
const shots = [
  ['portrait', '#play', P],
  ['portrait-graphite', '#preset=1&play', P],
  ['portrait-walnut', '#preset=3&play', P],
  ['portrait-mint', '#preset=4&play', P],
  ['portrait-small', '#preset=2&play', [360, 740]],
  ['landscape', '#play', L],
  ['landscape-carbon', '#preset=5&play', L],
  ['settings', '#settings', P],
  ['crate', '#crate', P],
  ['connect', '#connect', P],
  ['shatter', '#play&shatter=5200', P],
  ['shuffle-loop', '#play&latched', P],
]
// Headless Chrome will not shrink a window below ~500px wide, so phone sizes render inside an
// exact-size frame on a larger page and the screenshot is taken of that page.
const frame = (w, h, src) => `<!doctype html><body style="margin:0;background:#000"><iframe src="${src}" style="border:0;width:${w}px;height:${h}px;display:block"></iframe></body>`
server.on('request', () => {})
const pages = new Map()
const base = server.listeners('request')[0]
server.removeAllListeners('request')
server.on('request', (req, res) => {
  const p = new URL(req.url, 'http://x').pathname
  if (pages.has(p)) return res.writeHead(200, { 'content-type': 'text/html' }).end(pages.get(p))
  base(req, res)
})
for (const [name, hash, [w, h]] of shots) {
  if (only && !only.includes(name)) continue
  const file = join(out, `${name}.png`)
  pages.set(`/__${name}.html`, frame(w, h, `/index.html${hash}`))
  const err = await new Promise((done) => {
    const args = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2', '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${join(tmpdir(), 'aka-chrome-' + name)}`, '--virtual-time-budget=6000', `--window-size=${Math.max(w, 520)},${h}`, `--screenshot=${file}`, `http://127.0.0.1:${port}/__${name}.html`]
    const child = spawn(chrome, args, { stdio: 'ignore' })
    const t = setTimeout(() => (child.kill(), done('timeout')), 45000)
    child.on('exit', () => (clearTimeout(t), done('')))
    child.on('error', (e) => (clearTimeout(t), done(e.message)))
  })
  console.log(existsSync(file) ? 'ok  ' : 'FAIL', name, file, err)
}
server.close()
