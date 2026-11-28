// Record rendering. The static texture (vinyl body, grooves, run-out, label) is drawn once
// per look and size and then just rotated. Light is applied every frame on top, fixed to
// the room, so reflections stay put while the record turns under them, like the real thing.

import type { LabelStyle, RecordFinish } from './theme'
import { luminance, mix, rgba } from './theme'
import type { Light } from './light'

export const LABEL_R = 0.36
export const GROOVE_OUT = 0.94
export const GROOVE_IN = 0.43
const TAU = Math.PI * 2

export interface RecordLook {
  record: string
  recordAlt: string
  finish: RecordFinish
  label: LabelStyle
  labelColor: string
  art: CanvasImageSource | null
  title: string
  artist: string
  rpm: number
  seed?: number
}

export const FONT_WIDE = "'Michroma', 'Eurostile', 'Arial Black', sans-serif"
export const FONT_GEO = "'Jost Variable', 'Jost', 'Futura', system-ui, sans-serif"

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
}

/** Smooth 1D noise from a few detuned sines; used for groove loudness bands. */
function bands(seed: number) {
  const r = rng(seed)
  const w = Array.from({ length: 5 }, () => ({ f: 4 + r() * 40, p: r() * TAU, a: 0.3 + r() }))
  const norm = w.reduce((s, x) => s + x.a, 0)
  return (x: number) => 0.5 + w.reduce((s, k) => s + k.a * Math.sin(x * k.f + k.p), 0) / (2 * norm)
}

/** Placeholder when a track has no cover: brushed grey card with an engraved music note. */
export function defaultArt(_title = '', a = '#c9cacd', b = '#9a9ca0'): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')!
  const lg = g.createLinearGradient(0, 0, 512, 512)
  lg.addColorStop(0, mix(a, '#ffffff', 0.25))
  lg.addColorStop(1, b)
  g.fillStyle = lg
  g.fillRect(0, 0, 512, 512)
  // Fine brushed grain, all straight and even.
  for (let x = 0; x < 512; x += 2) {
    g.fillStyle = x % 4 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.025)'
    g.fillRect(x, 0, 1, 512)
  }
  note(g, 256, 256, 150, 'rgba(60,62,66,0.55)', 'rgba(255,255,255,0.5)')
  return c
}

/** A clean double eighth note, drawn with a light edge so it reads as engraved. */
function note(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, ink: string, edge: string) {
  const p = new Path2D()
  const head = (x: number, y: number) => p.ellipse(x, y, s * 0.17, s * 0.12, -0.45, 0, TAU)
  head(cx - s * 0.28, cy + s * 0.32)
  head(cx + s * 0.32, cy + s * 0.22)
  p.rect(cx - s * 0.15, cy - s * 0.48, s * 0.06, s * 0.8)
  p.rect(cx + s * 0.45, cy - s * 0.58, s * 0.06, s * 0.8)
  p.moveTo(cx - s * 0.15, cy - s * 0.48)
  p.lineTo(cx + s * 0.51, cy - s * 0.58)
  p.lineTo(cx + s * 0.51, cy - s * 0.42)
  p.lineTo(cx - s * 0.15, cy - s * 0.32)
  p.closePath()
  g.save()
  g.translate(0, 2)
  g.fillStyle = edge
  g.fill(p)
  g.restore()
  g.fillStyle = ink
  g.fill(p)
}

function drawCover(g: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, s: number) {
  const w = (img as HTMLImageElement).naturalWidth || (img as HTMLCanvasElement).width || s
  const h = (img as HTMLImageElement).naturalHeight || (img as HTMLCanvasElement).height || s
  const k = Math.max(s / w, s / h)
  g.drawImage(img, x + (s - w * k) / 2, y + (s - h * k) / 2, w * k, h * k)
}

export function renderRecord(look: RecordLook, radiusPx: number): HTMLCanvasElement {
  const R = Math.max(8, Math.round(radiusPx))
  const c = document.createElement('canvas')
  c.width = c.height = R * 2
  const g = c.getContext('2d')!
  g.translate(R, R)
  const rnd = rng(look.seed ?? 7)
  const f = look.finish
  const dark = luminance(look.record) < 0.25
  const translucent = f === 'clear' || f === 'smoke'

  g.save()
  g.beginPath()
  g.arc(0, 0, R, 0, TAU)
  g.clip()

  // ---- body ----
  if (f === 'clear') {
    g.fillStyle = rgba(look.record, 0.5)
    g.fillRect(-R, -R, R * 2, R * 2)
    const rg = g.createRadialGradient(0, 0, R * 0.2, 0, 0, R)
    rg.addColorStop(0, rgba(look.recordAlt, 0.35))
    rg.addColorStop(1, rgba(look.record, 0.15))
    g.fillStyle = rg
    g.fillRect(-R, -R, R * 2, R * 2)
  } else if (f === 'smoke') {
    const rg = g.createRadialGradient(0, 0, R * 0.15, 0, 0, R)
    rg.addColorStop(0, rgba(look.recordAlt, 0.82))
    rg.addColorStop(1, rgba(look.record, 0.92))
    g.fillStyle = rg
    g.fillRect(-R, -R, R * 2, R * 2)
  } else if (f === 'picture') {
    drawCover(g, look.art ?? defaultArt(), -R, -R, R * 2)
    g.fillStyle = 'rgba(0,0,0,0.12)'
    g.fillRect(-R, -R, R * 2, R * 2)
  } else {
    const rg = g.createRadialGradient(0, 0, R * 0.3, 0, 0, R)
    rg.addColorStop(0, mix(look.record, '#ffffff', dark ? 0.03 : 0.04))
    rg.addColorStop(1, mix(look.record, '#000000', 0.12))
    g.fillStyle = rg
    g.fillRect(-R, -R, R * 2, R * 2)
  }
  if (f === 'splatter') {
    for (let i = 0; i < 46; i++) {
      const x = (rnd() - 0.5) * 2 * R
      const y = (rnd() - 0.5) * 2 * R
      const s = R * (0.012 + rnd() * rnd() * 0.075)
      g.fillStyle = rgba(look.recordAlt, 0.75 + rnd() * 0.25)
      g.beginPath()
      g.ellipse(x, y, s, s * (0.55 + rnd() * 0.5), rnd() * TAU, 0, TAU)
      g.fill()
      for (let k = 0; k < 6; k++) {
        const a = rnd() * TAU
        const d = s * (1.2 + rnd() * 2.2)
        g.beginPath()
        g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, s * (0.06 + rnd() * 0.18), 0, TAU)
        g.fill()
      }
    }
  } else if (f === 'marble') {
    g.lineCap = 'round'
    if ('filter' in g) g.filter = `blur(${Math.max(1, R * 0.012)}px)`
    for (let i = 0; i < 34; i++) {
      g.strokeStyle = rgba(look.recordAlt, 0.12 + rnd() * 0.35)
      g.lineWidth = R * (0.01 + rnd() * 0.06)
      g.beginPath()
      const a = rnd() * TAU
      const r0 = R * (0.2 + rnd() * 0.8)
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0)
      g.bezierCurveTo((rnd() - 0.5) * 2 * R, (rnd() - 0.5) * 2 * R, (rnd() - 0.5) * 2 * R, (rnd() - 0.5) * 2 * R, Math.cos(a + 2) * r0, Math.sin(a + 2) * r0)
      g.stroke()
    }
    if ('filter' in g) g.filter = 'none'
  }

  // ---- grooves: fine rings whose sheen varies with the "loudness" of the music ----
  const amp = bands(look.seed ?? 7)
  const out = GROOVE_OUT * R
  const inn = GROOVE_IN * R
  const gaps = [0.18 + rnd() * 0.06, 0.4 + rnd() * 0.08, 0.63 + rnd() * 0.08, 0.84 + rnd() * 0.05].map((k) => out - (out - inn) * k)
  const gapW = Math.max(1.5, R * 0.006)
  const hi = dark || translucent ? '255,255,255' : '0,0,0'
  const strength = f === 'picture' ? 0.45 : f === 'matte' ? 0.7 : 1
  g.lineWidth = Math.max(0.5, R / 700)
  for (let r = inn; r <= out; r += Math.max(0.9, R / 600)) {
    const nearGap = gaps.some((x) => Math.abs(x - r) < gapW)
    if (nearGap) continue
    const a = (0.018 + 0.06 * amp(r / R) + rnd() * 0.02) * strength
    g.strokeStyle = `rgba(${hi},${a.toFixed(3)})`
    g.beginPath()
    g.arc(0, 0, r, 0, TAU)
    g.stroke()
  }
  for (let r = inn; r <= out; r += Math.max(1.8, R / 300)) {
    g.strokeStyle = `rgba(0,0,0,${(0.1 * strength).toFixed(3)})`
    g.beginPath()
    g.arc(0, 0, r + 0.4, 0, TAU)
    g.stroke()
  }
  // Track gaps: smooth mirror-like bands.
  for (const x of gaps) {
    g.strokeStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)'
    g.lineWidth = gapW * 1.6
    g.beginPath()
    g.arc(0, 0, x, 0, TAU)
    g.stroke()
  }
  // Lead-in spiral and outer bead.
  g.strokeStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.1)'
  g.lineWidth = Math.max(0.8, R / 500)
  g.beginPath()
  for (let a = 0; a < TAU * 2.5; a += 0.05) {
    const r = out + (0.985 * R - out) * (1 - a / (TAU * 2.5))
    a === 0 ? g.moveTo(Math.cos(a) * r, Math.sin(a) * r) : g.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  g.stroke()
  const bead = g.createRadialGradient(0, 0, R * 0.975, 0, 0, R)
  bead.addColorStop(0, 'rgba(0,0,0,0)')
  bead.addColorStop(0.45, dark ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.18)')
  bead.addColorStop(1, 'rgba(0,0,0,0.45)')
  g.fillStyle = bead
  g.beginPath()
  g.arc(0, 0, R, 0, TAU)
  g.fill()

  // Run-out: lock groove and the hand-etched matrix number.
  g.strokeStyle = dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.12)'
  g.lineWidth = Math.max(0.8, R / 450)
  for (const k of [0.398, 0.412]) {
    g.beginPath()
    g.arc(0, 0, k * R, 0, TAU)
    g.stroke()
  }
  g.fillStyle = dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.22)'
  g.font = `400 ${Math.max(5, R * 0.017)}px ${FONT_WIDE}`
  const matrix = 'AKA-V 001-A  \u25B3 33'
  for (let i = 0; i < matrix.length; i++) {
    g.save()
    g.rotate(-1.1 + i * 0.045)
    g.fillText(matrix[i], 0, -0.378 * R)
    g.restore()
  }
  g.restore()

  drawLabel(g, look, R * LABEL_R)
  // Spindle hole.
  g.fillStyle = 'rgba(0,0,0,0.75)'
  g.beginPath()
  g.arc(0, 0, R * 0.022, 0, TAU)
  g.fill()
  return c
}

function drawLabel(g: CanvasRenderingContext2D, look: RecordLook, r: number) {
  g.save()
  g.beginPath()
  g.arc(0, 0, r, 0, TAU)
  g.clip()
  // The centre label is always the real cover of the playing song (grey music note if none).
  drawCover(g, look.art ?? defaultArt(), -r, -r, r * 2)
  // Very slight paper falloff at the rim so the cover reads as a pressed label, not a sticker.
  const v = g.createRadialGradient(0, 0, r * 0.82, 0, 0, r)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(1, 'rgba(0,0,0,0.14)')
  g.fillStyle = v
  g.fillRect(-r, -r, r * 2, r * 2)
  g.restore()
  // Pressed bead where the label meets the vinyl.
  g.lineWidth = Math.max(1, r * 0.03)
  g.strokeStyle = 'rgba(0,0,0,0.35)'
  g.beginPath()
  g.arc(0, 0, r + g.lineWidth / 2, 0, TAU)
  g.stroke()
}

const SHEEN: Record<RecordFinish, number> = { gloss: 1, matte: 0.35, smoke: 0.85, splatter: 0.85, marble: 0.75, clear: 0.95, picture: 0.9 }

/** Room light on a record at (cx, cy) with radius R. Drawn every frame, does not rotate. */
export function lightRecord(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, l: Light, finish: RecordFinish, record: string) {
  const k = SHEEN[finish]
  const dark = luminance(record) < 0.3
  const low = 1 - l.elev
  const lr = R * LABEL_R
  const ring = () => {
    g.beginPath()
    g.arc(cx, cy, R, 0, TAU)
    g.arc(cx, cy, lr, 0, TAU, true)
  }
  g.save()
  if ('createConicGradient' in g) {
    // The bow-tie: grooves catch the light along the line through the spindle toward the light.
    const w = 0.03 + 0.07 * l.elev
    const peak = k * (0.08 + 0.2 * low) * (dark ? 1 : 0.55)
    const lobe = (width: number, alpha: number, color = '255,250,240') => {
      const cg = g.createConicGradient(l.az, cx, cy)
      const c0 = `rgba(${color},${alpha.toFixed(3)})`
      const z = `rgba(${color},0)`
      cg.addColorStop(0, c0)
      cg.addColorStop(width, z)
      cg.addColorStop(0.5 - width, z)
      cg.addColorStop(0.5, c0)
      cg.addColorStop(0.5 + width, z)
      cg.addColorStop(1 - width, z)
      cg.addColorStop(1, c0)
      g.fillStyle = cg
      ring()
      g.fill('evenodd')
    }
    lobe(w, peak)
    lobe(w * 0.3, peak * 1.3)
    // Faint diffraction colour at the edges of the glint.
    const iri = g.createConicGradient(l.az - w * TAU * 0.9, cx, cy)
    const a = (0.05 * k * (dark ? 1 : 0.4)).toFixed(3)
    iri.addColorStop(0, `rgba(110,150,255,${a})`)
    iri.addColorStop(0.03, 'rgba(110,150,255,0)')
    iri.addColorStop(0.47, 'rgba(255,170,110,0)')
    iri.addColorStop(0.5, `rgba(255,170,110,${a})`)
    iri.addColorStop(0.53, 'rgba(255,170,110,0)')
    iri.addColorStop(1, 'rgba(110,150,255,0)')
    g.fillStyle = iri
    ring()
    g.fill('evenodd')
  }
  // Broad gloss toward the light, falloff away from it.
  const dx = Math.cos(l.az)
  const dy = Math.sin(l.az)
  const sp = g.createRadialGradient(cx + dx * R * 0.55, cy + dy * R * 0.55, 0, cx + dx * R * 0.55, cy + dy * R * 0.55, R * 0.95)
  sp.addColorStop(0, `rgba(255,255,255,${(0.07 * k * (0.5 + low)).toFixed(3)})`)
  sp.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = sp
  g.beginPath()
  g.arc(cx, cy, R, 0, TAU)
  g.fill()
  const shade = g.createLinearGradient(cx + dx * R, cy + dy * R, cx - dx * R, cy - dy * R)
  shade.addColorStop(0, 'rgba(0,0,0,0)')
  shade.addColorStop(1, `rgba(0,0,0,${dark ? 0.12 : 0.18})`)
  g.fillStyle = shade
  g.fill()
  // Rim catches the light on one side.
  const rim = g.createLinearGradient(cx + dx * R, cy + dy * R, cx - dx * R, cy - dy * R)
  rim.addColorStop(0, 'rgba(255,255,255,0.5)')
  rim.addColorStop(0.5, 'rgba(255,255,255,0.05)')
  rim.addColorStop(1, 'rgba(0,0,0,0.35)')
  g.strokeStyle = rim
  g.lineWidth = Math.max(1, R * 0.007)
  g.beginPath()
  g.arc(cx, cy, R - g.lineWidth / 2, 0, TAU)
  g.stroke()
  // Label paper: soft and matte.
  const lab = g.createLinearGradient(cx + dx * lr, cy + dy * lr, cx - dx * lr, cy - dy * lr)
  lab.addColorStop(0, 'rgba(255,255,255,0.07)')
  lab.addColorStop(1, 'rgba(0,0,0,0.05)')
  g.fillStyle = lab
  g.beginPath()
  g.arc(cx, cy, lr, 0, TAU)
  g.fill()
  g.restore()
}

/** Turned-metal fill, like a CNC-machined face: concentric sheen with two light lobes. */
export function turned(g: CanvasRenderingContext2D, x: number, y: number, base: string, az: number) {
  const cg = g.createConicGradient(az, x, y)
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * TAU
    const b = Math.cos(2 * a)
    cg.addColorStop(i / 16, b > 0 ? mix(base, '#ffffff', 0.38 * b) : mix(base, '#000000', -0.22 * b))
  }
  g.fillStyle = cg
}
