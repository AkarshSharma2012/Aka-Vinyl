// The deck: sleeve, platter, record and tonearm on one full-screen canvas, with the physics
// that drive them. The record can be grabbed and spun either way; whatever it moves ahead of
// or behind the motor becomes a seek, so flicking it backwards rewinds the song.

import type { Theme } from './theme'
import { luminance, mix, rgba } from './theme'
import { LightRig, shadowVec, type Light } from './light'
import { GROOVE_IN, GROOVE_OUT, LABEL_R, defaultArt, lightRecord, renderRecord, turned } from './vinyl'

export interface DeckInfo {
  title: string
  artist: string
  art: HTMLImageElement | null
}
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface Layout {
  W: number
  H: number
  land: boolean
  cx: number
  cy: number
  R: number
  sleeve: { x: number; y: number; s: number } | null
  info: Rect
  /** Rotation of the whole tonearm assembly around the spindle (landscape tucks it in). */
  rot: number
}
export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}
export interface DeckEvents {
  onDrop(p: number): void
  onLift(): void
  onScrub(seconds: number | null): void
  onSeek(seconds: number): void
  onTick(kind: 'drop' | 'detent' | 'lift' | 'crack' | 'mend'): void
  onScratch(v: number): void
  onLayout(l: Layout): void
  onLight(l: Light): void
  /** The record was held still too long and shattered. */
  onBreak(): void
}

interface Shard {
  pts: { x: number; y: number }[]
  c: { x: number; y: number }
  v: { x: number; y: number }
  spin: number
  lift: number
}
interface Cut {
  /** Polar points from the spindle out to the rim. */
  pts: { r: number; a: number }[]
}

const BREAK_HOLD = 900 // ms of holding the record still before it gives
const CRACK_FROM = 350 // ms when the first hairline cracks show
const BREAK_FLY = 1.25 // s the shards scatter
const BREAK_MEND = 2.35 // s by which they have flown back together

const TAU = Math.PI * 2
const PIV = { x: 1.22, y: -0.88 } // tonearm pivot, in record radii from the spindle
const TUBE = 1.36
const HEAD = 0.17
const HEAD_ANGLE = 0.34
const REST = -0.1 // swing at rest; tube angle = PI/2 + swing
const MAXS = 0.9
const SECONDS_PER_TURN = 12
const PLATTER = 1.035

const speedOf = (rpm: number) => ((rpm === 33 ? 100 / 3 : rpm) / 60) * TAU

export class Deck {
  private g: CanvasRenderingContext2D
  private dpr = 1
  L: Layout = { W: 1, H: 1, land: false, cx: 0, cy: 0, R: 1, sleeve: null, info: { x: 0, y: 0, w: 1, h: 1 }, rot: 0 }
  insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
  private angle = 0
  private omega = 0
  private s = REST
  private sV = 0
  private sTarget = REST
  private lift = 0
  private liftV = 0
  private holdUntil = 0
  private dragArm: { id: number; off: number } | null = null
  private dragRec: { id: number; last: number; t: number; v: number; t0: number; x0: number; y0: number; moved: boolean } | null = null
  private scrub: { slip: number; settle: number; det: number } | null = null
  private cuts: Cut[] = []
  private shards: Shard[] = []
  private broken: { t: number; angle: number } | null = null
  private tex: HTMLCanvasElement | null = null
  private texKey = ''
  private fallbackArt: { key: string; c: HTMLCanvasElement } | null = null
  private rig = new LightRig()
  private light: Light = { az: 3.9, elev: 0.55, sway: 0 }
  private lastT = 0
  private info: DeckInfo = { title: '', artist: '', art: null }
  playing = false
  progress = 0
  hasTrack = false

  constructor(private canvas: HTMLCanvasElement, private theme: Theme, private ev: DeckEvents) {
    this.g = canvas.getContext('2d')!
    addEventListener('resize', () => this.resize())
    this.resize()
    this.bind()
    requestAnimationFrame(this.frame)
  }

  setTheme(t: Theme) {
    const relayout = t.sleeve !== this.theme.sleeve
    this.theme = t
    this.texKey = ''
    if (relayout) this.resize()
  }

  setInfo(i: DeckInfo) {
    this.info = i
    this.texKey = ''
  }

  setInsets(i: Insets) {
    this.insets = i
    this.resize()
  }

  get armOnRecord() {
    return this.rAt(this.s) < 0.985
  }

  get isBroken() {
    return !!this.broken
  }

  /** Break the record now (used by the #shatter screenshot hash). */
  breakNow() {
    this.shatter(performance.now())
  }

  /** Swing the arm home (paused from a key, or by the music app). */
  park() {
    if (!this.dragArm) this.holdUntil = 0
  }

  // ---------- geometry ----------
  private needle(s: number) {
    const th = Math.PI / 2 + s
    return {
      x: PIV.x + TUBE * Math.cos(th) + HEAD * Math.cos(th + HEAD_ANGLE),
      y: PIV.y + TUBE * Math.sin(th) + HEAD * Math.sin(th + HEAD_ANGLE),
    }
  }
  private rAt(s: number) {
    const n = this.needle(s)
    return Math.hypot(n.x, n.y)
  }
  /** Swing that puts the needle at radius r (radius falls monotonically over the swing). */
  private sFor(r: number) {
    let lo = REST
    let hi = MAXS
    for (let i = 0; i < 26; i++) {
      const mid = (lo + hi) / 2
      if (this.rAt(mid) > r) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }
  private progressFor(s: number): number | null {
    const r = this.rAt(s)
    if (r > 0.985) return null
    return Math.min(1, Math.max(0, (GROOVE_OUT - r) / (GROOVE_OUT - GROOVE_IN)))
  }

  private resize() {
    const W = innerWidth
    const H = innerHeight
    this.dpr = Math.min(3, devicePixelRatio || 1)
    this.canvas.width = Math.round(W * this.dpr)
    this.canvas.height = Math.round(H * this.dpr)
    const i = this.insets
    const m = 16
    const land = W > H * 1.05
    let L: Layout
    if (!land) {
      // The cover edge touches the left edge of the screen; two thirds of the record show.
      // Height is capped so the record is ~55% of the screen and the counterweight stays on it.
      const R = Math.min(H * 0.27, (W - 8) / (LABEL_R + PIV.x + 0.16))
      const cx = R * LABEL_R
      const cy = i.top + 10 + R * 1.3
      const top = cy + R * PLATTER + 8
      L = { W, H, land, cx, cy, R, sleeve: null, info: { x: i.left + m, y: top, w: W - i.left - i.right - 2 * m, h: H - i.bottom - top - 6 }, rot: 0 }
    } else {
      // The whole record is visible in front of its sleeve, ~40% of the width, centred vertically.
      // The arm assembly is turned so the counterweight sits beside the record, not above it.
      // A narrow left gutter keeps the settings button clear of the sleeve.
      const rot = 0.36
      const avail = H - i.top - i.bottom - 2 * m
      const R = Math.min(W * 0.19, avail / 2.1)
      const x0 = i.left + 64
      const cy = (i.top + H - i.bottom) / 2
      const sleeve = this.theme.sleeve ? { x: x0, y: cy - 1.04 * R, s: 2.08 * R } : null
      const cx = sleeve ? x0 + 1.04 * R + 0.36 * R : x0 + R * PLATTER
      const right = cx + 1.82 * R + 12
      L = { W, H, land, cx, cy, R, sleeve, info: { x: right, y: i.top + m, w: W - i.right - m - right, h: avail }, rot }
    }
    this.L = L
    this.texKey = ''
    this.ev.onLayout(L)
  }

  // ---------- input ----------
  private local(e: PointerEvent) {
    const b = this.canvas.getBoundingClientRect()
    return { x: ((e.clientX - b.left) / b.width) * this.L.W, y: ((e.clientY - b.top) / b.height) * this.L.H }
  }
  /** Point in record units relative to the spindle, in the arm assembly's frame. */
  private unit(p: { x: number; y: number }) {
    const x = (p.x - this.L.cx) / this.L.R
    const y = (p.y - this.L.cy) / this.L.R
    const c = Math.cos(-this.L.rot)
    const s = Math.sin(-this.L.rot)
    return { x: x * c - y * s, y: x * s + y * c }
  }
  private hitArm(u: { x: number; y: number }) {
    const th = Math.PI / 2 + this.s
    for (let k = 0.1; k <= 1.001; k += 0.05) {
      if (Math.hypot(PIV.x + TUBE * k * Math.cos(th) - u.x, PIV.y + TUBE * k * Math.sin(th) - u.y) < 0.12) return true
    }
    const n = this.needle(this.s)
    return Math.hypot(n.x - u.x, n.y - u.y) < 0.14
  }

  private bind() {
    const c = this.canvas
    c.addEventListener('pointerdown', (e) => {
      if (this.broken) return
      const p = this.local(e)
      const u = this.unit(p)
      if (this.hitArm(u)) {
        const a = Math.atan2(u.y - PIV.y, u.x - PIV.x) - Math.PI / 2
        this.dragArm = { id: e.pointerId, off: this.s - a }
        c.setPointerCapture(e.pointerId)
        if (this.armOnRecord) this.ev.onTick('lift')
        return
      }
      if (Math.hypot(u.x, u.y) < 1) {
        const now = performance.now()
        this.dragRec = { id: e.pointerId, last: Math.atan2(u.y, u.x), t: now, v: 0, t0: now, x0: p.x, y0: p.y, moved: false }
        if (this.hasTrack && !this.scrub) this.scrub = { slip: 0, settle: 0, det: 0 }
        if (this.scrub) this.scrub.settle = 0
        this.omega = 0
        this.cuts = makeCuts()
        c.setPointerCapture(e.pointerId)
      }
    })
    c.addEventListener('pointermove', (e) => {
      const p = this.local(e)
      const u = this.unit(p)
      if (this.dragArm && e.pointerId === this.dragArm.id) {
        const a = Math.atan2(u.y - PIV.y, u.x - PIV.x) - Math.PI / 2 + this.dragArm.off
        this.s = Math.min(MAXS, Math.max(REST - 0.06, a))
        this.sV = 0
      } else if (this.dragRec && e.pointerId === this.dragRec.id) {
        if (!this.dragRec.moved && Math.hypot(p.x - this.dragRec.x0, p.y - this.dragRec.y0) > 9) this.dragRec.moved = true
        const a = Math.atan2(u.y, u.x)
        let d = a - this.dragRec.last
        d = Math.atan2(Math.sin(d), Math.cos(d))
        const now = performance.now()
        const dt = Math.max(0.004, (now - this.dragRec.t) / 1000)
        this.dragRec.v = this.dragRec.v * 0.6 + (d / dt) * 0.4
        this.dragRec.last = a
        this.dragRec.t = now
        this.angle += d
        if (this.scrub) this.scrub.slip += d
      }
    })
    const end = (e: PointerEvent) => {
      if (this.dragArm && e.pointerId === this.dragArm.id) {
        this.dragArm = null
        const p = this.progressFor(this.s)
        if (p === null || !this.hasTrack) {
          this.holdUntil = 0
          this.ev.onLift()
        } else {
          this.holdUntil = performance.now() + 1500
          this.sTarget = this.s
          this.ev.onDrop(p)
        }
      } else if (this.dragRec && e.pointerId === this.dragRec.id) {
        const idle = performance.now() - this.dragRec.t > 80
        const moved = this.dragRec.moved
        this.omega = idle ? 0 : Math.max(-45, Math.min(45, this.dragRec.v))
        this.dragRec = null
        if (!moved && this.scrub) {
          // A tap is not a scrub.
          this.scrub = null
          this.ev.onScrub(null)
        }
        // Let go without a flick: commit the seek now instead of waiting for the platter.
        if (this.scrub && Math.abs(this.omega) < 1.5) this.commitScrub()
      }
    }
    c.addEventListener('pointerup', end)
    c.addEventListener('pointercancel', end)
  }

  // ---------- physics ----------
  private frame = (now: number) => {
    const dt = Math.min(0.05, this.lastT ? (now - this.lastT) / 1000 : 0)
    this.lastT = now
    this.light = this.rig.step(this.theme, dt)
    this.ev.onLight(this.light)
    this.step(dt, now)
    this.draw()
    requestAnimationFrame(this.frame)
  }

  private step(dt: number, now: number) {
    const t = this.theme
    const motor = this.playing && !this.broken ? speedOf(t.rpm) : 0
    let rel = 0
    // Held still long enough, the record gives way.
    if (this.dragRec && !this.dragRec.moved && now - this.dragRec.t0 > BREAK_HOLD) this.shatter(now)
    if (this.broken) {
      const age = (now - this.broken.t) / 1000
      if (age > BREAK_MEND + 0.1) {
        this.broken = null
        this.shards = []
        this.ev.onTick('mend')
      }
    }
    if (this.dragRec) {
      // A held record stops the groove under the needle, so the song falls behind the motor.
      if (this.scrub) this.scrub.slip -= motor * dt
      if (now - this.dragRec.t > 60) this.dragRec.v *= Math.exp(-dt * 12)
      rel = (this.dragRec.v - motor) / speedOf(33)
    } else {
      const torque = this.playing ? 3 * t.motion : 0.7
      this.omega += (motor - this.omega) * (1 - Math.exp(-dt * torque))
      if (!this.broken) this.angle += this.omega * dt
      if (this.scrub) {
        this.scrub.slip += (this.omega - motor) * dt
        rel = (this.omega - motor) / speedOf(33)
        this.scrub.settle = Math.abs(this.omega - motor) < 0.5 ? this.scrub.settle + dt : 0
        if (this.scrub.settle > 0.12) this.commitScrub()
      }
    }
    if (this.scrub) {
      const secs = (this.scrub.slip / TAU) * SECONDS_PER_TURN
      this.ev.onScrub(secs)
      const det = Math.trunc((this.scrub.slip / TAU) * 24)
      if (det !== this.scrub.det) {
        this.scrub.det = det
        this.ev.onTick('detent')
      }
    }
    this.ev.onScratch(this.scrub ? rel : 0)

    // Tonearm: tracks the groove while playing, waits briefly after a drop, else goes home.
    if (!this.dragArm) {
      if (this.hasTrack && this.playing && !this.broken) this.sTarget = this.sFor(GROOVE_OUT - (GROOVE_OUT - GROOVE_IN) * this.progress)
      else if (now > this.holdUntil || this.broken) this.sTarget = REST
      const stiff = 45 * t.motion
      this.sV += (-stiff * (this.s - this.sTarget) - 2 * Math.sqrt(stiff) * this.sV) * dt
      this.s += this.sV * dt
    }
    const was = this.lift
    const liftTarget = this.dragArm || Math.abs(this.s - this.sTarget) > 0.03 ? 1 : 0
    this.liftV += (-160 * (this.lift - liftTarget) - 2 * Math.sqrt(160) * this.liftV) * dt
    this.lift = Math.max(0, Math.min(1.1, this.lift + this.liftV * dt))
    if (was > 0.25 && this.lift <= 0.25 && this.armOnRecord) this.ev.onTick('drop')
  }

  // ---------- breaking ----------
  private crackTicked = false

  private commitScrub() {
    if (!this.scrub) return
    const secs = (this.scrub.slip / TAU) * SECONDS_PER_TURN
    // Ignore an accidental nudge; anything bigger is a seek.
    if (Math.abs(secs) > 0.8) this.ev.onSeek(secs)
    this.ev.onScrub(null)
    this.scrub = null
  }

  /** Shatter the record into its pre-planned wedges; they scatter, then fly back together. */
  private shatter(now: number) {
    if (this.broken) return
    const cuts = this.cuts.length ? this.cuts : makeCuts()
    this.shards = cuts.map((cut, i) => {
      const next = cuts[(i + 1) % cuts.length]
      const a0 = cut.pts[cut.pts.length - 1].a
      let a1 = next.pts[next.pts.length - 1].a
      while (a1 <= a0) a1 += TAU
      const pts: { x: number; y: number }[] = []
      for (const p of cut.pts) pts.push({ x: Math.cos(p.a) * p.r, y: Math.sin(p.a) * p.r })
      for (let a = a0; a < a1; a += 0.08) pts.push({ x: Math.cos(a) * 1.0, y: Math.sin(a) * 1.0 })
      for (let k = next.pts.length - 1; k >= 0; k--) {
        const p = next.pts[k]
        pts.push({ x: Math.cos(p.a) * p.r, y: Math.sin(p.a) * p.r })
      }
      const mid = (a0 + a1) / 2
      const c = { x: Math.cos(mid) * 0.55, y: Math.sin(mid) * 0.55 }
      const speed = 0.35 + Math.random() * 0.45
      return { pts, c, v: { x: Math.cos(mid) * speed, y: Math.sin(mid) * speed }, spin: (Math.random() - 0.5) * 1.6, lift: 0.02 + Math.random() * 0.05 }
    })
    this.broken = { t: now, angle: this.angle }
    this.dragRec = null
    this.scrub = null
    this.omega = 0
    this.ev.onScrub(null)
    this.ev.onBreak()
  }

  /** Hairline cracks that grow while the record is held still. */
  private drawCracks(cx: number, cy: number, R: number, k: number) {
    const g = this.g
    g.save()
    g.translate(cx, cy)
    g.rotate(this.angle)
    g.lineCap = 'round'
    g.lineJoin = 'round'
    for (const cut of this.cuts) {
      const n = Math.max(2, Math.ceil(cut.pts.length * k))
      g.beginPath()
      for (let i = 0; i < n; i++) {
        const p = cut.pts[i]
        const x = Math.cos(p.a) * p.r * R
        const y = Math.sin(p.a) * p.r * R
        i ? g.lineTo(x, y) : g.moveTo(x, y)
      }
      g.strokeStyle = 'rgba(0,0,0,0.55)'
      g.lineWidth = Math.max(1.2, R * 0.008)
      g.stroke()
      g.strokeStyle = 'rgba(255,255,255,0.55)'
      g.lineWidth = Math.max(0.6, R * 0.003)
      g.stroke()
    }
    g.restore()
  }

  private drawShards(cx: number, cy: number, R: number, now: number) {
    const g = this.g
    const b = this.broken!
    const age = (now - b.t) / 1000
    // Out fast with a little bounce, hang, then a magnetic snap back together.
    const f = age < BREAK_FLY ? 1 - Math.pow(1 - Math.min(1, age / 0.55), 3) : 1 - easeInOut(Math.min(1, (age - BREAK_FLY) / (BREAK_MEND - BREAK_FLY)))
    for (const s of this.shards) {
      const ox = s.v.x * f
      const oy = s.v.y * f
      const rot = s.spin * f
      const path = (q: CanvasRenderingContext2D) => {
        q.beginPath()
        s.pts.forEach((p, i) => {
          // rotate the shard about its own centre, then move it out
          const dx = p.x - s.c.x
          const dy = p.y - s.c.y
          const x = s.c.x + ox + dx * Math.cos(rot) - dy * Math.sin(rot)
          const y = s.c.y + oy + dx * Math.sin(rot) + dy * Math.cos(rot)
          const ca = Math.cos(b.angle)
          const sa = Math.sin(b.angle)
          const X = cx + (x * ca - y * sa) * R
          const Y = cy + (x * sa + y * ca) * R
          i ? q.lineTo(X, Y) : q.moveTo(X, Y)
        })
        q.closePath()
      }
      this.shade(0.012 + s.lift * f, 0.02, 0.6, path)
      g.save()
      path(g)
      g.clip()
      // Map the record texture onto the moved shard.
      g.translate(cx, cy)
      g.rotate(b.angle)
      g.translate(s.c.x * R + ox * R, s.c.y * R + oy * R)
      g.rotate(rot)
      g.translate(-s.c.x * R, -s.c.y * R)
      if (this.tex) g.drawImage(this.tex, -R, -R, R * 2, R * 2)
      g.restore()
      // Fresh broken edge catches the light.
      g.save()
      path(g)
      g.strokeStyle = `rgba(255,255,255,${(0.35 * f).toFixed(3)})`
      g.lineWidth = 1
      g.stroke()
      g.restore()
    }
  }

  // ---------- drawing ----------
  /** Paint only the shadow of whatever `draw` fills, offset away from the light. */
  private shade(height: number, blur: number, alpha: number, draw: (g: CanvasRenderingContext2D) => void) {
    const g = this.g
    const k = this.theme.shadow
    if (k <= 0) return
    const v = shadowVec(this.light, this.L.R, height)
    const far = 40000
    const m = g.getTransform()
    g.save()
    // Push the shape far off-canvas in device space and pull only its shadow back.
    g.setTransform(m.a, m.b, m.c, m.d, m.e - far * this.dpr, m.f)
    g.shadowColor = `rgba(0,0,0,${(alpha * k).toFixed(3)})`
    g.shadowBlur = blur * this.L.R * this.dpr * (1.3 - this.light.elev * 0.5)
    g.shadowOffsetX = (far + v.x) * this.dpr
    g.shadowOffsetY = v.y * this.dpr
    g.fillStyle = '#000'
    draw(g)
    g.restore()
  }

  private coverArt(): CanvasImageSource {
    if (this.info.art) return this.info.art
    if (!this.fallbackArt) this.fallbackArt = { key: '', c: defaultArt() }
    return this.fallbackArt.c
  }

  private buildTexture() {
    const t = this.theme
    const R = Math.round(this.L.R * this.dpr)
    const key = [R, t.record, t.recordAlt, t.finish, t.label, t.labelColor, t.rpm, this.info.title, this.info.artist, this.info.art?.src.length ?? 0, this.info.art?.src.slice(-32) ?? ''].join('|')
    if (key === this.texKey && this.tex) return
    this.texKey = key
    this.tex = renderRecord({ record: t.record, recordAlt: t.recordAlt, finish: t.finish, label: t.label, labelColor: t.labelColor, art: this.coverArt(), title: this.info.title, artist: this.info.artist, rpm: t.rpm, seed: 7 }, R)
  }

  private draw() {
    const g = this.g
    const { W, H, cx, cy, R } = this.L
    const t = this.theme
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    g.clearRect(0, 0, W, H)
    const dark = luminance(t.body) < 0.35

    if (this.L.sleeve) this.drawSleeve(this.L.sleeve)

    // Platter: machined rim with strobe dots, sitting proud of the body.
    const P = R * PLATTER
    this.shade(0.06, 0.06, 0.55, (s) => circle(s, cx, cy, P))
    turned(g, cx, cy, mix(t.trim, t.body, 0.2), this.light.az)
    circle(g, cx, cy, P)
    g.fill()
    g.strokeStyle = rgba('#000000', 0.25)
    g.lineWidth = 1
    g.stroke()
    g.fillStyle = mix(t.trim, dark ? '#ffffff' : '#000000', 0.4)
    for (let i = 0; i < 90; i++) {
      const a = this.angle + (i / 90) * TAU
      circle(g, cx + Math.cos(a) * R * 1.018, cy + Math.sin(a) * R * 1.018, Math.max(0.6, R * 0.0045))
      g.fill()
    }

    // Record, with its own thin shadow onto the platter.
    this.buildTexture()
    const now = performance.now()
    if (this.broken) {
      this.drawShards(cx, cy, R, now)
    } else {
      this.shade(0.012, 0.015, 0.6, (s) => circle(s, cx, cy, R))
      if (this.tex) {
        g.save()
        g.translate(cx, cy)
        g.rotate(this.angle)
        g.drawImage(this.tex, -R, -R, R * 2, R * 2)
        g.restore()
        lightRecord(g, cx, cy, R, this.light, t.finish, t.record)
      }
      if (this.dragRec && !this.dragRec.moved) {
        const held = now - this.dragRec.t0
        if (held > CRACK_FROM) {
          if (!this.crackTicked) {
            this.crackTicked = true
            this.ev.onTick('crack')
          }
          this.drawCracks(cx, cy, R, (held - CRACK_FROM) / (BREAK_HOLD - CRACK_FROM))
        }
      } else this.crackTicked = false
    }

    // Spindle and clamp.
    this.shade(0.03, 0.02, 0.5, (s) => circle(s, cx, cy, R * 0.035))
    turned(g, cx, cy, mix(t.trim, '#ffffff', 0.3), this.light.az)
    circle(g, cx, cy, R * 0.035)
    g.fill()

    this.drawArm()
  }
  private drawSleeve(sl: { x: number; y: number; s: number }) {
    const g = this.g
    const r = sl.s * 0.012
    this.shade(0.05, 0.07, 0.6, (s) => rrect(s, sl.x, sl.y, sl.s, sl.s, r))
    g.save()
    rrect(g, sl.x, sl.y, sl.s, sl.s, r)
    g.clip()
    const art = this.coverArt()
    const w = (art as HTMLImageElement).naturalWidth || (art as HTMLCanvasElement).width
    const h = (art as HTMLImageElement).naturalHeight || (art as HTMLCanvasElement).height
    const k = Math.max(sl.s / w, sl.s / h)
    g.drawImage(art, sl.x + (sl.s - w * k) / 2, sl.y + (sl.s - h * k) / 2, w * k, h * k)
    // Card stock: light falloff toward the shaded side.
    const dx = Math.cos(this.light.az)
    const dy = Math.sin(this.light.az)
    const mx = sl.x + sl.s / 2
    const my = sl.y + sl.s / 2
    const lg = g.createLinearGradient(mx + dx * sl.s * 0.7, my + dy * sl.s * 0.7, mx - dx * sl.s * 0.7, my - dy * sl.s * 0.7)
    lg.addColorStop(0, 'rgba(255,255,255,0.16)')
    lg.addColorStop(1, 'rgba(0,0,0,0.22)')
    g.fillStyle = lg
    g.fillRect(sl.x, sl.y, sl.s, sl.s)
    g.restore()
    g.strokeStyle = 'rgba(0,0,0,0.25)'
    g.lineWidth = 1
    rrect(g, sl.x + 0.5, sl.y + 0.5, sl.s - 1, sl.s - 1, r)
    g.stroke()
  }

  private drawArm() {
    const g = this.g
    const { cx, cy, R, rot } = this.L
    g.save()
    g.translate(cx, cy)
    g.rotate(rot)
    g.translate(-cx, -cy)
    this.drawArmLocal(cx, cy, R, this.light.az - rot)
    g.restore()
  }

  private drawArmLocal(cx: number, cy: number, R: number, az: number) {
    const g = this.g
    const t = this.theme
    const px = cx + PIV.x * R
    const py = cy + PIV.y * R
    const onRec = this.armOnRecord
    const th = Math.PI / 2 + this.s + this.light.sway * (onRec ? 0.08 : 1)
    const metal = mix(t.trim, '#ffffff', 0.35)
    const dark = mix(t.trim, '#000000', 0.45)

    // Arm rest post.
    const rx = px + TUBE * 0.8 * R * Math.cos(Math.PI / 2 + REST)
    const ry = py + TUBE * 0.8 * R * Math.sin(Math.PI / 2 + REST)
    this.shade(0.05, 0.02, 0.5, (s) => circle(s, rx, ry, R * 0.04))
    turned(g, rx, ry, mix(t.trim, t.body, 0.3), az)
    circle(g, rx, ry, R * 0.04)
    g.fill()
    g.fillStyle = rgba('#000000', 0.35)
    circle(g, rx, ry, R * 0.016)
    g.fill()

    // Pivot base: a turned aluminium boss.
    this.shade(0.08, 0.04, 0.6, (s) => circle(s, px, py, R * 0.17))
    turned(g, px, py, mix(t.trim, t.body, 0.15), az)
    circle(g, px, py, R * 0.17)
    g.fill()
    g.strokeStyle = rgba('#000000', 0.2)
    g.lineWidth = 1
    for (const k of [0.17, 0.125]) {
      circle(g, px, py, R * k)
      g.stroke()
    }

    // Arm shadow first (it grows and softens as the arm lifts), then the arm.
    const h = 0.07 + this.lift * 0.09
    this.shade(h, 0.02 + this.lift * 0.03, 0.55, (s) => this.armShape(s, px, py, th, R, false, az))
    this.armShape(g, px, py, th, R, true, az, metal, dark)

    // Gimbal cap.
    this.shade(0.12, 0.02, 0.5, (s) => circle(s, px, py, R * 0.08))
    turned(g, px, py, metal, az)
    circle(g, px, py, R * 0.08)
    g.fill()
    g.strokeStyle = rgba('#000000', 0.3)
    g.stroke()
    neon(g, px, py, R * 0.016, t.accent, this.playing)
  }

  private armShape(g: CanvasRenderingContext2D, px: number, py: number, th: number, R: number, paint: boolean, az: number, metal = '#000', dark = '#000') {
    const t = this.theme
    const rel = Math.sin(az - th) // which side of the tube faces the light
    const cyl = (hw: number, base: string) => {
      if (!paint) return '#000'
      const lg = g.createLinearGradient(0, -hw, 0, hw)
      const hiAt = 0.5 - 0.35 * rel
      lg.addColorStop(0, mix(base, '#000000', 0.35))
      lg.addColorStop(Math.max(0.05, hiAt - 0.2), base)
      lg.addColorStop(hiAt, mix(base, '#ffffff', 0.7))
      lg.addColorStop(Math.min(0.95, hiAt + 0.2), base)
      lg.addColorStop(1, mix(base, '#000000', 0.45))
      return lg
    }
    g.save()
    g.translate(px, py)
    g.rotate(th)
    g.scale(R, R)
    g.lineWidth = 1 / R
    // Counterweight with knurled grip rings.
    g.fillStyle = cyl(0.09, dark)
    rrect(g, -0.44, -0.09, 0.25, 0.18, 0.025)
    g.fill()
    if (paint) {
      g.strokeStyle = 'rgba(0,0,0,0.35)'
      for (let x = -0.425; x < -0.2; x += 0.014) {
        g.beginPath()
        g.moveTo(x, -0.087)
        g.lineTo(x, 0.087)
        g.stroke()
      }
    }
    // Tube: a beefy machined rod with a collar where it meets the headshell.
    g.fillStyle = cyl(0.036, metal)
    rrect(g, -0.21, -0.036, TUBE + 0.23, 0.072, 0.036)
    g.fill()
    g.fillStyle = cyl(0.046, metal)
    rrect(g, TUBE - 0.09, -0.046, 0.07, 0.092, 0.012)
    g.fill()
    // Headshell at its offset angle, cartridge and stylus.
    g.translate(TUBE, 0)
    g.rotate(HEAD_ANGLE)
    g.fillStyle = paint ? cyl(0.055, mix(t.trim, '#000000', 0.25)) : '#000'
    rrect(g, -0.03, -0.055, HEAD + 0.09, 0.11, 0.022)
    g.fill()
    g.fillStyle = paint ? mix(t.ink, '#000000', 0.5) : '#000'
    rrect(g, HEAD - 0.065, -0.038, 0.1, 0.076, 0.012)
    g.fill()
    // Finger lift.
    g.strokeStyle = paint ? metal : '#000'
    g.lineWidth = 0.024
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(HEAD + 0.04, -0.05)
    g.lineTo(HEAD + 0.11, -0.12)
    g.stroke()
    if (paint) neon(g, HEAD, 0, 0.016, t.accent, this.playing)
    g.restore()
  }
}

function circle(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath()
  g.arc(x, y, r, 0, TAU)
}

function easeInOut(x: number) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

/** A small neon lamp behind glass: white-hot core, coloured gas, soft bloom. Dim when off. */
function neon(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, lit: boolean) {
  g.save()
  if (lit) {
    const bloom = g.createRadialGradient(x, y, 0, x, y, r * 3.2)
    bloom.addColorStop(0, rgba(color, 0.55))
    bloom.addColorStop(1, rgba(color, 0))
    g.fillStyle = bloom
    circle(g, x, y, r * 3.2)
    g.fill()
  }
  const core = g.createRadialGradient(x - r * 0.25, y - r * 0.25, 0, x, y, r)
  if (lit) {
    core.addColorStop(0, '#ffffff')
    core.addColorStop(0.35, mix(color, '#ffffff', 0.55))
    core.addColorStop(1, color)
  } else {
    core.addColorStop(0, mix(color, '#ffffff', 0.25))
    core.addColorStop(1, mix(color, '#000000', 0.55))
  }
  g.fillStyle = core
  circle(g, x, y, r)
  g.fill()
  // Glass bezel.
  g.strokeStyle = 'rgba(0,0,0,0.45)'
  g.lineWidth = Math.max(0.004, r * 0.22)
  g.stroke()
  g.restore()
}

/** Jagged crack lines from near the spindle to the rim, evenly spread with some wander. */
function makeCuts(): Cut[] {
  const n = 6 + Math.floor(Math.random() * 3)
  const base = Math.random() * TAU
  const cuts: Cut[] = []
  for (let i = 0; i < n; i++) {
    let a = base + (i / n) * TAU + (Math.random() - 0.5) * 0.35
    const pts = [{ r: 0.04, a }]
    for (let r = 0.12; r < 1; r += 0.1 + Math.random() * 0.06) {
      a += (Math.random() - 0.5) * 0.22
      pts.push({ r, a })
    }
    pts.push({ r: 1.0, a: a + (Math.random() - 0.5) * 0.1 })
    cuts.push({ pts })
  }
  // Rim points must increase so neighbouring wedges meet without overlap.
  for (let i = 1; i < cuts.length; i++) {
    const prev = cuts[i - 1].pts[cuts[i - 1].pts.length - 1].a
    const last = cuts[i].pts[cuts[i].pts.length - 1]
    while (last.a <= prev + 0.2) last.a += 0.05
  }
  return cuts
}

function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}
