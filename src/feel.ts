// Synthesised mechanical sounds and haptics. No samples are shipped: every click, thump
// and scratch is built from filtered noise and short tones at runtime.
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { Capacitor } from '@capacitor/core'

export type FeelKind = 'press' | 'release' | 'detent' | 'drop' | 'lift' | 'flip' | 'crack' | 'mend' | 'shatter'

let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null
const native = Capacitor.isNativePlatform()

function ac() {
  if (!ctx) {
    ctx = new AudioContext()
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** A burst of band-passed noise: the body of every click. */
function burst(c: AudioContext, t: number, freq: number, q: number, vol: number, len: number) {
  const s = c.createBufferSource()
  s.buffer = noise
  s.playbackRate.value = 0.8 + Math.random() * 0.4
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = q
  const g = c.createGain()
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  s.connect(f).connect(g).connect(c.destination)
  s.start(t, Math.random())
  s.stop(t + len + 0.02)
}

function thump(c: AudioContext, t: number, from: number, to: number, vol: number, len: number) {
  const o = c.createOscillator()
  const g = c.createGain()
  o.frequency.setValueAtTime(from, t)
  o.frequency.exponentialRampToValueAtTime(to, t + len)
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + len + 0.02)
}

export function tick(kind: FeelKind, on: boolean) {
  if (!on) return
  try {
    const c = ac()
    const t = c.currentTime + 0.005
    if (kind === 'press') {
      // Key travel: a firm metal clack.
      burst(c, t, 3800, 3, 0.35, 0.03)
      burst(c, t, 1200, 1.5, 0.25, 0.05)
      thump(c, t, 220, 90, 0.18, 0.06)
    } else if (kind === 'release') {
      burst(c, t, 5200, 4, 0.12, 0.02)
    } else if (kind === 'detent') {
      burst(c, t, 6000, 8, 0.08, 0.012)
    } else if (kind === 'flip') {
      burst(c, t, 2600, 2, 0.12, 0.05)
      burst(c, t + 0.02, 900, 1, 0.08, 0.08)
    } else if (kind === 'drop') {
      // Stylus landing: a soft low thud with a little crackle.
      thump(c, t, 120, 45, 0.45, 0.14)
      burst(c, t, 2400, 1, 0.08, 0.12)
    } else if (kind === 'lift') {
      burst(c, t, 1800, 2, 0.1, 0.06)
    } else if (kind === 'crack') {
      // Vinyl starting to give: a tight creak.
      burst(c, t, 4200, 10, 0.18, 0.04)
      burst(c, t + 0.05, 3100, 12, 0.12, 0.05)
    } else if (kind === 'shatter') {
      // Snap and scatter: a sharp crack, a thump, then pieces skittering.
      burst(c, t, 3000, 1.2, 0.6, 0.08)
      thump(c, t, 160, 50, 0.5, 0.18)
      for (let i = 0; i < 9; i++) burst(c, t + 0.06 + Math.random() * 0.45, 2500 + Math.random() * 4500, 6, 0.05 + Math.random() * 0.08, 0.02)
    } else if (kind === 'mend') {
      // Pieces clicking back into place.
      for (let i = 0; i < 4; i++) burst(c, t + i * 0.05, 5200, 6, 0.1, 0.015)
      thump(c, t + 0.2, 200, 120, 0.12, 0.06)
    }
  } catch {
    /* audio unavailable */
  }
}

export function buzz(kind: FeelKind, on: boolean) {
  if (!on || kind === 'release') return
  if (native) {
    const style = kind === 'drop' || kind === 'press' ? ImpactStyle.Medium : kind === 'shatter' ? ImpactStyle.Heavy : ImpactStyle.Light
    void Haptics.impact({ style }).catch(() => {})
  } else if ('vibrate' in navigator) {
    navigator.vibrate(kind === 'shatter' ? [30, 40, 20] : kind === 'drop' ? 18 : kind === 'press' ? 10 : 4)
  }
}

/** Continuous surface noise and hand-scratch sound, driven every frame. */
export class Surface {
  private src: AudioBufferSourceNode | null = null
  private crackleGain: GainNode | null = null
  private scratchSrc: AudioBufferSourceNode | null = null
  private scratchGain: GainNode | null = null
  private scratchFilter: BiquadFilterNode | null = null
  private pops = 0

  /** crackle: playing with the needle down. scratch: record speed relative to the motor (-n..n). */
  update(crackle: boolean, scratch: number, enabled: boolean) {
    if (!ctx && !crackle && !scratch) return
    if (!enabled) crackle = false
    try {
      const c = ac()
      if (!this.src) {
        this.src = c.createBufferSource()
        this.src.buffer = noise
        this.src.loop = true
        const hp = c.createBiquadFilter()
        hp.type = 'highpass'
        hp.frequency.value = 1800
        this.crackleGain = c.createGain()
        this.crackleGain.gain.value = 0
        this.src.connect(hp).connect(this.crackleGain).connect(c.destination)
        this.src.start()
        this.scratchSrc = c.createBufferSource()
        this.scratchSrc.buffer = noise
        this.scratchSrc.loop = true
        this.scratchFilter = c.createBiquadFilter()
        this.scratchFilter.type = 'bandpass'
        this.scratchFilter.Q.value = 1.4
        this.scratchGain = c.createGain()
        this.scratchGain.gain.value = 0
        this.scratchSrc.connect(this.scratchFilter).connect(this.scratchGain).connect(c.destination)
        this.scratchSrc.start()
      }
      const t = c.currentTime
      this.crackleGain!.gain.setTargetAtTime(crackle ? 0.006 : 0, t, 0.2)
      if (crackle && Math.random() < 0.05 && t > this.pops) {
        this.pops = t + 0.08
        burst(c, t, 3000 + Math.random() * 3000, 0.7, 0.03 + Math.random() * 0.05, 0.006)
      }
      const a = Math.min(1, Math.abs(scratch))
      this.scratchGain!.gain.setTargetAtTime(enabled ? a * 0.22 : 0, t, 0.02)
      this.scratchFilter!.frequency.setTargetAtTime(300 + a * 2600, t, 0.02)
      this.scratchSrc!.playbackRate.setTargetAtTime(0.4 + a * 1.4, t, 0.02)
    } catch {
      /* audio unavailable */
    }
  }
}
