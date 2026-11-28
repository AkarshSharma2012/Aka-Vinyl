import './style.css'
import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import { PRESETS, SKINS, apply, decode, load, luminance, sanitize, save, withSkin, type Theme } from './theme'
import { Deck, type Layout } from './deck'
import { mountSettings, type SettingsHost } from './settings'
import { mountCrate } from './crate'
import { Surface, buzz, tick, type FeelKind } from './feel'
import { startTilt, type Light } from './light'
import { DemoSource } from './sources/demo'
import { NowPlaying, PhoneSource } from './sources/phone'
import { positionNow, type Modes, type PlayState, type Source } from './sources/types'

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!
const native = Capacitor.isNativePlatform()
const preview = new URLSearchParams(location.search).has('preview')
// v2: the first version saved 'demo' on every launch, so start everyone fresh on 'any music app'.
const SRC_KEY = 'akavinyl.source.v2'

let theme: Theme = load()
apply(theme)

let state: PlayState = { track: null, playing: false, position: 0, at: performance.now(), app: '' }
let source: Source
let sourceId: 'demo' | 'phone' = native && !preview && localStorage.getItem(SRC_KEY) !== 'demo' ? 'phone' : 'demo'
let granted = false
let scrubBase: number | null = null
let artImg: HTMLImageElement | null = null
let artFor = ''
const surface = new Surface()

const feel = (k: FeelKind) => {
  if (preview) return
  tick(k, theme.ticks)
  buzz(k, theme.haptics)
}

// ---------- deck ----------
const hud = $('#hud')
const deck = new Deck($<HTMLCanvasElement>('#deck'), theme, {
  onDrop(p) {
    if (!state.track || deck.isBroken) return
    const d = state.track.duration
    if (d > 0) source.seek(p * d)
    source.play()
  },
  onLift() {
    if (state.playing) source.pause()
  },
  onScrub(secs) {
    if (!state.track) return
    if (secs === null) return
    if (scrubBase === null) scrubBase = positionNow(state)
    showTime(clampPos(scrubBase + secs))
  },
  onSeek(secs) {
    if (scrubBase === null || !state.track) return
    source.seek(clampPos(scrubBase + secs))
    scrubBase = null
  },
  onTick: (k) => feel(k),
  onScratch(v) {
    if (!preview) surface.update(theme.crackle && state.playing && deck.armOnRecord, v, theme.ticks)
  },
  onBreak() {
    // Held too long: the record shatters and the music stops. It mends itself; the song stays paused.
    feel('shatter')
    if (state.playing) source.pause()
    scrubBase = null
    flash('You broke it. Hang on\u2026')
  },
  onLayout: placeHud,
  onLight: shareLight,
})

function clampPos(p: number) {
  const d = state.track?.duration || 0
  return Math.max(0, d > 0 ? Math.min(d - 0.5, p) : p)
}

function placeHud(L: Layout) {
  const r = L.info
  Object.assign(hud.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' })
  // Keys never overflow: five keys (the main one wider) plus gaps and the pocket padding.
  hud.style.setProperty('--kfit', Math.max(36, (Math.min(r.w, 460) - 24 - 4 * 12) / 5.35) + 'px')
  document.documentElement.dataset.orient = L.land ? 'land' : 'port'
}

let lastAz = -1
function shareLight(l: Light) {
  const deg = (l.az * 180) / Math.PI
  if (Math.abs(deg - lastAz) < 0.5) return
  lastAz = deg
  const s = document.documentElement.style
  s.setProperty('--la', deg.toFixed(1) + 'deg')
  s.setProperty('--lx', Math.cos(l.az).toFixed(3))
  s.setProperty('--ly', Math.sin(l.az).toFixed(3))
}

// ---------- keys ----------
const keys = $('#keys')
keys.addEventListener('pointerdown', (e) => {
  const k = (e.target as HTMLElement).closest<HTMLElement>('.key')
  if (!k) return
  k.classList.add('down')
  feel('press')
  const up = () => {
    k.classList.remove('down')
    feel('release')
    removeEventListener('pointerup', up)
    removeEventListener('pointercancel', up)
  }
  addEventListener('pointerup', up)
  addEventListener('pointercancel', up)
})
keys.addEventListener('click', (e) => {
  const k = (e.target as HTMLElement).closest<HTMLElement>('.key')
  if (!k) return
  if (e.detail === 0) feel('press') // keyboard activation
  const a = k.dataset.k
  if (a === 'shuffle') setMode({ shuffle: !modes.shuffle })
  else if (a === 'loop') setMode({ loop: !modes.loop })
  else if (a === 'next') source.next()
  else if (a === 'prev') source.prev()
  else togglePlay()
})

// Shuffle and loop are latching keys: one press locks them down, the next releases them.
const MODE_KEY = 'akavinyl.modes'
let modes: Modes = (() => {
  try {
    const m = JSON.parse(localStorage.getItem(MODE_KEY) || '{}')
    return { shuffle: m.shuffle === true, loop: m.loop === true }
  } catch {
    return { shuffle: false, loop: false }
  }
})()
function setMode(patch: Partial<Modes>) {
  modes = { ...modes, ...patch }
  if (!preview) localStorage.setItem(MODE_KEY, JSON.stringify(modes))
  source.setModes(modes)
  showModes()
  if (patch.shuffle !== undefined) flash(modes.shuffle ? 'Shuffle on' : 'Shuffle off')
  if (patch.loop !== undefined) flash(modes.loop ? 'Looping this song' : 'Loop off')
}
function showModes() {
  $('.key[data-k="shuffle"]').setAttribute('aria-pressed', String(modes.shuffle))
  $('.key[data-k="loop"]').setAttribute('aria-pressed', String(modes.loop))
}
showModes()

// Settings: the round button in the top-left corner. It stays pushed in while the sheet is open.
const menuBtn = $('#menu')
menuBtn.addEventListener('pointerdown', () => feel('press'))
menuBtn.addEventListener('click', () => settings.open())
new MutationObserver(() => menuBtn.setAttribute('aria-pressed', String(!$('#sheet').hidden))).observe($('#sheet'), { attributes: true, attributeFilter: ['hidden'] })

function togglePlay() {
  if (!state.track) return
  if (state.playing) {
    source.pause()
    deck.park()
  } else if (deck.isBroken) {
    flash('Wait for the record to come back together')
  } else if (theme.needleToPlay && !deck.armOnRecord) {
    flash('Drop the needle on the record to play')
  } else source.play()
}

// ---------- settings and crate ----------
function setTheme(t: Theme) {
  theme = t
  apply(t)
  deck.setTheme(t)
  if (!preview) save(t)
  render()
  void tintBars()
}

const settingsHost: SettingsHost = {
  get: () => theme,
  set: setTheme,
  source: {
    native,
    get current() {
      return sourceId
    },
    get granted() {
      return granted
    },
  },
  useSource: (s) => void switchSource(s),
  grantAccess: () => connect(),
  openCrate: () => crate.open(),
  feel: (k) => feel(k),
}
const settings = mountSettings($('#sheet'), settingsHost)
const crate = mountCrate($('#crate'), {
  theme: () => theme,
  art: () => artImg,
  title: () => state.track?.title ?? '',
  pick(id) {
    setTheme(withSkin(theme, id))
    settings.refresh()
    flash(`${SKINS.find((s) => s.id === id)?.name ?? 'Record'} is on the deck`)
  },
  feel: (k) => feel(k),
})
$('#grant').addEventListener('click', () => connect())

// ---------- one-tap connect ----------
// Android only lets the user grant media access in system settings. Keep it to one tap: a card
// with a single button that opens Aka Vinyl's own switch, and closes itself once access is on.
const connectEl = $('#connect')
const stuckEl = $('#connect-stuck')
let connectTries = 0
function showConnect(on: boolean) {
  connectEl.hidden = !on
  if (on) $('#connect-go').focus()
}
function connect() {
  connectTries++
  void NowPlaying.openAccessSettings()
}
$('#connect-go').addEventListener('click', () => {
  feel('press')
  connect()
})
$('#connect-info').addEventListener('click', () => void NowPlaying.openAppInfo())
$('#connect-skip').addEventListener('click', () => {
  showConnect(false)
  void switchSource('demo')
})

// ---------- display ----------
const title = $('#title')
const artist = $('#artist')
const srcEl = $('#src')
const rpmEl = $('#rpm')
const elapsed = $('#elapsed')
const remain = $('#remain')
const bar = $<HTMLElement>('#bar')
const led = $('#led')
const status = $('#status')
const grant = $('#grant')
const playKey = $('.key-main')

const fmt = (s: number) => {
  if (!Number.isFinite(s) || s < 0) s = 0
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

function showTime(pos: number) {
  const d = state.track?.duration || 0
  elapsed.textContent = fmt(pos)
  remain.textContent = d > 0 ? '-' + fmt(d - pos) : '--:--'
  bar.style.transform = `scaleX(${d > 0 ? Math.min(1, pos / d) : 0})`
}

let flashTimer = 0
function flash(msg: string) {
  if (!msg || preview) return
  status.textContent = msg
  status.classList.add('on')
  clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => status.classList.remove('on'), 2400)
}

function render() {
  const t = state.track
  title.textContent = t?.title || (sourceId === 'phone' ? 'Nothing playing' : 'No record')
  artist.textContent = t ? [t.artist, t.album].filter(Boolean).join(' \u00b7 ') : sourceId === 'phone' ? (granted ? 'Start music in any app' : 'Tap Connect to follow Spotify or any app') : ''
  srcEl.textContent = (sourceId === 'phone' ? state.app || 'Phone' : 'Demo').toUpperCase()
  rpmEl.textContent = theme.rpm === 33 ? '33\u2153 RPM' : `${theme.rpm} RPM`
  led.classList.toggle('on', state.playing)
  document.body.classList.toggle('playing', state.playing)
  playKey.setAttribute('aria-label', state.playing ? 'Pause' : 'Play')
  playKey.setAttribute('aria-pressed', String(state.playing))
  grant.hidden = !(native && sourceId === 'phone' && !granted)
  deck.hasTrack = !!t
  if (t && t.id + (t.art ?? '').length !== artFor) {
    artFor = t.id + (t.art ?? '').length
    if (t.art) {
      const img = new Image()
      img.onload = () => {
        artImg = img
        deck.setInfo({ title: t.title, artist: t.artist, art: img })
      }
      img.src = t.art
    } else {
      artImg = null
      deck.setInfo({ title: t.title, artist: t.artist, art: null })
    }
  }
}

function onState(s: PlayState) {
  const wasPlaying = state.playing
  state = preview ? { ...s, playing: true, position: 74, at: performance.now() } : s
  deck.playing = state.playing
  if (wasPlaying && !state.playing) deck.park()
  render()
}

function loop() {
  const pos = positionNow(state)
  const d = state.track?.duration || 0
  deck.progress = d > 0 ? pos / d : 0
  if (scrubBase === null) showTime(pos)
  requestAnimationFrame(loop)
}

async function switchSource(id: 'demo' | 'phone') {
  if (id === 'phone' && !native) return
  source?.stop()
  sourceId = id
  if (!preview) localStorage.setItem(SRC_KEY, id)
  state = { track: null, playing: false, position: 0, at: performance.now(), app: '' }
  if (id === 'phone') {
    granted = (await NowPlaying.hasAccess().catch(() => ({ granted: false }))).granted
    source = new PhoneSource()
    if (granted) await source.start(onState).catch(() => flash('Could not read the player'))
    showConnect(!granted)
  } else {
    showConnect(false)
    source = new DemoSource()
    await source.start(onState)
  }
  source.setModes(modes)
  render()
  settings.render()
}

async function recheckAccess() {
  if (document.visibilityState !== 'visible' || sourceId !== 'phone' || granted) return
  granted = (await NowPlaying.hasAccess().catch(() => ({ granted: false }))).granted
  if (granted) {
    await switchSource('phone')
    flash('Connected. Play something in any music app')
  } else if (connectTries > 0) stuckEl.hidden = false
}
// Returning from system settings: WebView visibility and Capacitor's resume event, whichever fires.
document.addEventListener('visibilitychange', () => void recheckAccess())
document.addEventListener('resume', () => void recheckAccess())

// ---------- system bars and safe areas ----------
async function tintBars() {
  if (!native) return
  try {
    await StatusBar.setOverlaysWebView({ overlay: true })
    await StatusBar.setStyle({ style: luminance(theme.body) > 0.35 ? Style.Light : Style.Dark })
  } catch {
    /* not available */
  }
}

function readInsets() {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
  document.body.appendChild(probe)
  const cs = getComputedStyle(probe)
  const i = { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 }
  probe.remove()
  if (native && i.top === 0) i.top = 28
  if (native && i.bottom === 0) i.bottom = 16
  deck.setInsets(i)
}
addEventListener('resize', readInsets)

// ---------- start ----------
if (!preview) startTilt()
void tintBars()
readInsets()
void switchSource(sourceId).then(() => {
  const h = new URLSearchParams(location.hash.slice(1))
  const n = h.has('preset') ? Number(h.get('preset')) : NaN
  const shared = h.get('theme') ? decode(h.get('theme')!) : null
  if (shared) setTheme(shared)
  else if (Number.isInteger(n) && PRESETS[n]) setTheme({ ...PRESETS[n] })
  if (h.has('skin')) setTheme(withSkin(theme, h.get('skin')!))
  if (h.has('settings')) settings.open()
  if (h.has('crate')) crate.open()
  if (h.has('play') && !preview) source.play()
  if (h.has('connect')) showConnect(true)
  if (h.has('shatter')) setTimeout(() => deck.breakNow(), Number(h.get('shatter')) || 400)
  if (h.has('latched') && preview === false) {
    modes = { shuffle: true, loop: true }
    source.setModes(modes)
    showModes()
  }
})
requestAnimationFrame(loop)

// The settings preview is this page in an iframe; it takes live theme updates by message.
if (preview) {
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data?.akaTheme) return
    setTheme(sanitize(e.data.akaTheme))
  })
}

window.addEventListener('keydown', (e) => {
  if (preview || settings.isOpen || crate.isOpen || (e.target as HTMLElement).closest('input,textarea')) return
  if (e.key === ' ') (e.preventDefault(), togglePlay())
  else if (e.key === 'ArrowRight') source.next()
  else if (e.key === 'ArrowLeft') source.prev()
  else if (e.key === 'm') settings.open()
  else if (e.key === 'c') crate.open()
  else if (e.key === 's') setMode({ shuffle: !modes.shuffle })
  else if (e.key === 'l') setMode({ loop: !modes.loop })
})
