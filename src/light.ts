// Where the light comes from. "Sun" follows the time of day, "fixed" uses the angle and
// height from settings. With tilt on, the light stays put in the room while the phone
// moves, so shadows and reflections slide as you turn it.

import type { Theme } from './theme'

export interface Light {
  /** Direction the light comes from, screen radians (0 = right, PI/2 = below). */
  az: number
  /** 0.2 low (long shadows) .. 1 overhead (short, soft). */
  elev: number
  /** Smoothed phone sway in radians, for the tonearm's inertia. */
  sway: number
}

const DEG = Math.PI / 180
let gamma = 0
let beta = 0
let baseG = 0
let baseB = 0
let seen = false

export function startTilt() {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return
  window.addEventListener('deviceorientation', (e) => {
    if (e.gamma == null || e.beta == null) return
    // Express the tilt relative to the screen, so "left" means the screen's left in any orientation.
    const turn = (screen.orientation?.angle ?? 0) % 360
    const roll = turn === 90 ? -e.beta : turn === 270 ? e.beta : turn === 180 ? -e.gamma : e.gamma
    const pitch = turn === 90 ? e.gamma : turn === 270 ? -e.gamma : turn === 180 ? -e.beta : e.beta
    if (seen && Math.abs(roll - gamma) > 120) {
      // Crossed a gimbal flip or rotated the screen: take the new pose as neutral.
      baseG = roll
      baseB = pitch
    }
    gamma = roll
    beta = pitch
    if (!seen) {
      baseG = gamma
      baseB = beta
      seen = true
    }
  })
}

/** Light for "sun" mode from the local clock: morning from the left, noon overhead, evening from the right. */
export function sunAt(d: Date): { az: number; elev: number } {
  const h = d.getHours() + d.getMinutes() / 60
  const f = (h - 6) / 13
  if (f < 0 || f > 1) return { az: 270 * DEG, elev: 0.85 } // night: a room lamp above
  return { az: (205 + 130 * f) * DEG, elev: 0.25 + 0.6 * Math.sin(Math.PI * f) }
}

export class LightRig {
  private az = 225 * DEG
  private elev = 0.55
  private sway = 0
  private swayV = 0
  private sunCache = { at: 0, az: 0, elev: 0 }

  step(t: Theme, dt: number): Light {
    let az: number
    let elev: number
    if (t.light === 'sun') {
      const now = Date.now()
      if (now - this.sunCache.at > 30000) this.sunCache = { at: now, ...sunAt(new Date(now)) }
      az = this.sunCache.az
      elev = this.sunCache.elev
    } else {
      az = t.lightAngle * DEG
      elev = t.lightHeight
    }
    let dg = 0
    if (t.tilt && seen) {
      // Slowly re-centre so a resting angle becomes the new neutral.
      baseG += (gamma - baseG) * Math.min(1, dt * 0.25)
      baseB += (beta - baseB) * Math.min(1, dt * 0.25)
      dg = Math.max(-35, Math.min(35, gamma - baseG))
      const db = Math.max(-35, Math.min(35, beta - baseB))
      az -= dg * 1.4 * DEG
      elev = Math.min(1, Math.max(0.2, elev - db * 0.008))
    }
    const k = Math.min(1, dt * 6)
    let d = az - this.az
    d = Math.atan2(Math.sin(d), Math.cos(d))
    this.az += d * k
    this.elev += (elev - this.elev) * k
    // Arm sway: a damped spring driven by the phone's roll. The arm hangs from its pivot, so it
    // swings toward the side the phone is lowered on (tilt left, the arm swings left).
    const target = -dg * 0.005
    this.swayV += ((target - this.sway) * 60 - this.swayV * 7) * dt
    this.sway += this.swayV * dt
    return { az: this.az, elev: this.elev, sway: this.sway }
  }
}

/** Shadow offset (unit vector away from the light, scaled by how low the light is). */
export function shadowVec(l: Light, size: number, height: number) {
  const len = size * height * (1.15 - l.elev)
  return { x: -Math.cos(l.az) * len, y: -Math.sin(l.az) * len }
}
