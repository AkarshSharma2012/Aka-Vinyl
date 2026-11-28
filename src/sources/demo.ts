// Built-in demo record: three original procedural pieces synthesised with Web Audio, so the
// player works with zero setup (and on the web demo). Every step is derived from a seed, so
// seeking is exact: the scheduler simply restarts from the step at the new position.
import type { Modes, PlayState, Source, Track } from './types'
import { FONT_WIDE } from '../vinyl'

interface Piece {
  id: string
  title: string
  bpm: number
  steps: number // 16th notes in the piece
  root: number // MIDI
  scale: number[]
  seed: number
  hues: [number, number]
  wave: OscillatorType
}

const PIECES: Piece[] = [
  { id: 'd1', title: 'Low Orbit', bpm: 92, steps: 16 * 4 * 40, root: 45, scale: [0, 3, 5, 7, 10], seed: 11, hues: [18, 210], wave: 'triangle' },
  { id: 'd2', title: 'Brushed Steel', bpm: 104, steps: 16 * 4 * 44, root: 50, scale: [0, 2, 4, 7, 9], seed: 29, hues: [200, 40], wave: 'sine' },
  { id: 'd3', title: 'Night Shift', bpm: 84, steps: 16 * 4 * 36, root: 43, scale: [0, 2, 3, 7, 8], seed: 47, hues: [260, 170], wave: 'triangle' },
]
const ARTIST = 'The Aka Trio'
const ALBUM = 'Side A Demos'

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const hash = (a: number, b: number) => rng(a * 7919 + b * 104729)()

/** Demo cover: clean and graphic, like a modern reissue. A tonal field, one solid disc and a type block. */
function cover(p: Piece): string {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')!
  const lg = g.createLinearGradient(0, 0, 0, 512)
  lg.addColorStop(0, `hsl(${p.hues[0]} 22% 86%)`)
  lg.addColorStop(1, `hsl(${p.hues[0]} 16% 74%)`)
  g.fillStyle = lg
  g.fillRect(0, 0, 512, 512)
  const rg = g.createRadialGradient(220, 210, 10, 256, 236, 150)
  rg.addColorStop(0, `hsl(${p.hues[1]} 55% 58%)`)
  rg.addColorStop(1, `hsl(${p.hues[1]} 50% 38%)`)
  g.fillStyle = rg
  g.beginPath()
  g.arc(256, 236, 140, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = 'rgba(20,20,22,0.85)'
  g.font = `400 26px ${FONT_WIDE}`
  g.textAlign = 'center'
  g.fillText(p.title.toUpperCase(), 256, 440)
  g.font = `400 12px ${FONT_WIDE}`
  g.fillStyle = 'rgba(20,20,22,0.55)'
  g.fillText(ARTIST.toUpperCase(), 256, 470)
  return c.toDataURL('image/jpeg', 0.9)
}

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12)

export class DemoSource implements Source {
  readonly id = 'demo'
  private ctx: AudioContext | null = null
  private bus: AudioNode | null = null
  private out: GainNode | null = null
  private tracks: Track[] = []
  private i = 0
  private playing = false
  private pos = 0 // seconds when paused, or at playStart
  private playStartCtx = 0 // ctx.currentTime when playback (re)started
  private timer = 0
  private nextStep = 0
  private emit: (s: PlayState) => void = () => {}

  async start(onState: (s: PlayState) => void) {
    this.emit = onState
    this.tracks = PIECES.map((p) => ({ id: p.id, title: p.title, artist: ARTIST, album: ALBUM, art: cover(p), duration: (p.steps * 60) / p.bpm / 4 }))
    this.publish()
  }

  stop() {
    this.halt()
    void this.ctx?.close()
    this.ctx = null
  }

  private piece() {
    return PIECES[this.i]
  }

  private ensureCtx() {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      const comp = this.ctx.createDynamicsCompressor()
      comp.connect(this.ctx.destination)
      this.bus = comp
    }
    void this.ctx.resume()
    return this.ctx
  }

  /** Each play session gets its own gain, so notes scheduled ahead die with it on pause or seek. */
  private openSession() {
    const g = this.ctx!.createGain()
    g.gain.value = 0.55
    g.connect(this.bus!)
    this.out = g
  }

  private closeSession() {
    const g = this.out
    if (!g || !this.ctx) return
    g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015)
    setTimeout(() => g.disconnect(), 120)
    this.out = null
  }

  private current(): number {
    if (!this.playing || !this.ctx) return this.pos
    return this.pos + (this.ctx.currentTime - this.playStartCtx)
  }

  private publish() {
    this.emit({ track: this.tracks[this.i] ?? null, playing: this.playing, position: this.current(), at: performance.now(), app: 'Demo' })
  }

  private halt() {
    clearInterval(this.timer)
    this.timer = 0
  }

  private schedule = () => {
    const ctx = this.ctx
    if (!ctx || !this.out) return
    const p = this.piece()
    const stepDur = 60 / p.bpm / 4
    const horizon = ctx.currentTime + 0.25
    while (true) {
      const t = this.playStartCtx + (this.nextStep * stepDur - this.pos)
      if (t > horizon) break
      if (this.nextStep >= p.steps) {
        this.finish()
        return
      }
      if (t >= ctx.currentTime - 0.02) this.voice(p, this.nextStep, Math.max(t, ctx.currentTime))
      this.nextStep++
    }
  }

  private voice(p: Piece, step: number, t: number) {
    const ctx = this.ctx!
    const bar = Math.floor(step / 16)
    const chordRoot = p.scale[Math.floor(hash(p.seed, Math.floor(bar / 2)) * p.scale.length)]
    const fade = Math.min(1, (p.steps - step) / 64, (step + 8) / 32)
    const note = (midi: number, len: number, vol: number, type: OscillatorType, cutoff: number) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      const f = ctx.createBiquadFilter()
      o.type = type
      o.frequency.value = midiHz(midi)
      f.type = 'lowpass'
      f.frequency.value = cutoff
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(vol * fade, t + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t + len)
      o.connect(f).connect(g).connect(this.out!)
      o.start(t)
      o.stop(t + len + 0.05)
    }
    const s = step % 16
    if (s === 0 || s === 8) note(p.root - 12 + chordRoot, 0.5, 0.32, 'sine', 400)
    if (s % 4 === 0) {
      const k = ctx.createOscillator()
      const kg = ctx.createGain()
      k.frequency.setValueAtTime(110, t)
      k.frequency.exponentialRampToValueAtTime(40, t + 0.12)
      kg.gain.setValueAtTime(0.5 * fade * (s === 0 ? 1 : 0.6), t)
      kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
      k.connect(kg).connect(this.out!)
      k.start(t)
      k.stop(t + 0.2)
    }
    if (hash(p.seed + 3, step) > 0.55) {
      const deg = Math.floor(hash(p.seed + 5, step) * p.scale.length)
      const oct = hash(p.seed + 7, step) > 0.7 ? 24 : 12
      note(p.root + oct + chordRoot + p.scale[deg], 0.35, 0.09, p.wave, 2600)
    }
    if (s === 0 && bar % 2 === 0) for (const d of [0, 2, 4]) note(p.root + 12 + chordRoot + p.scale[d % p.scale.length], 2.2, 0.035, 'sawtooth', 900)
  }

  private finish() {
    this.halt()
    this.closeSession()
    this.playing = false
    this.pos = 0
    if (this.modes.loop) {
      this.play()
    } else if (this.modes.shuffle && this.tracks.length > 1) {
      this.i = this.randomOther()
      this.play()
    } else if (this.i < this.tracks.length - 1) {
      this.i++
      this.play()
    } else {
      this.i = 0
      this.publish()
    }
  }

  private modes: Modes = { shuffle: false, loop: false }
  setModes(m: Modes) {
    this.modes = { ...m }
  }
  private randomOther() {
    const j = Math.floor(Math.random() * (this.tracks.length - 1))
    return j >= this.i ? j + 1 : j
  }

  play() {
    if (this.playing) return
    const ctx = this.ensureCtx()
    const p = this.piece()
    const stepDur = 60 / p.bpm / 4
    this.playStartCtx = ctx.currentTime + 0.05
    this.nextStep = Math.ceil(this.pos / stepDur)
    this.playing = true
    this.halt()
    this.openSession()
    this.timer = window.setInterval(this.schedule, 50)
    this.schedule()
    this.publish()
  }

  pause() {
    if (!this.playing) return
    this.pos = this.current()
    this.playing = false
    this.halt()
    this.closeSession()
    this.publish()
  }

  private load(i: number, keepPlaying: boolean) {
    const was = this.playing
    this.pause()
    this.i = (i + this.tracks.length) % this.tracks.length
    this.pos = 0
    if (keepPlaying && was) this.play()
    else this.publish()
  }

  next() {
    this.load(this.modes.shuffle && this.tracks.length > 1 ? this.randomOther() : this.i + 1, true)
  }

  prev() {
    if (this.current() > 3) this.seek(0)
    else this.load(this.i - 1, true)
  }

  seek(seconds: number) {
    const was = this.playing
    if (was) this.pause()
    this.pos = Math.max(0, Math.min(seconds, this.tracks[this.i].duration - 0.5))
    if (was) this.play()
    else this.publish()
  }
}
