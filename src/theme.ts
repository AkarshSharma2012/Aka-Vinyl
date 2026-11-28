// Theme tokens, presets, record skins, persistence and shareable theme codes.

export type Material = 'brushed' | 'anodized' | 'enamel' | 'wood' | 'carbon'
export type RecordFinish = 'gloss' | 'matte' | 'smoke' | 'splatter' | 'marble' | 'clear' | 'picture'
export type LabelStyle = 'art' | 'solid' | 'minimal'
export type Rpm = 33 | 45 | 78
export type LightMode = 'sun' | 'fixed'
export type Placement = 'bottom' | 'under'
export type KeyStyle = 'keys' | 'round'
export type KeySize = 's' | 'm' | 'l'
export type Grip = 'knurl' | 'diamond' | 'smooth'
export type Typeface = 'wide' | 'geo' | 'mono'

export interface Theme {
  name: string
  material: Material
  body: string
  ink: string
  accent: string
  trim: string
  backdrop: string
  skin: string
  record: string
  recordAlt: string
  finish: RecordFinish
  label: LabelStyle
  labelColor: string
  rpm: Rpm
  motion: number // 0.5 .. 1.5 spin-up and arm speed
  light: LightMode
  lightAngle: number // 0 .. 359, where the light comes from (0 = right, 90 = bottom)
  lightHeight: number // 0.2 .. 1, low light = long shadows
  shadow: number // 0 .. 1 shadow strength
  tilt: boolean // light and arm respond to the phone moving
  placement: Placement
  keyStyle: KeyStyle
  keySize: KeySize
  grip: Grip
  typeface: Typeface
  ticks: boolean
  haptics: boolean
  crackle: boolean
  needleToPlay: boolean
  sleeve: boolean
}

export interface Skin {
  id: string
  name: string
  record: string
  recordAlt: string
  finish: RecordFinish
}

/** The crate: every record style, browsed in 3D. */
export const SKINS: Skin[] = [
  { id: 'black', name: 'Classic Black', record: '#0d0d0f', recordAlt: '#222226', finish: 'gloss' },
  { id: 'audiophile', name: 'Audiophile Matte', record: '#151516', recordAlt: '#262628', finish: 'matte' },
  { id: 'smoke', name: 'Smoke', record: '#2c2c33', recordAlt: '#77777f', finish: 'smoke' },
  { id: 'oxblood', name: 'Oxblood', record: '#4a0d12', recordAlt: '#8c1d24', finish: 'gloss' },
  { id: 'cobalt', name: 'Cobalt Splatter', record: '#14306e', recordAlt: '#f2f2ef', finish: 'splatter' },
  { id: 'cream', name: 'Cream Marble', record: '#e8dfcc', recordAlt: '#8a6b4a', finish: 'marble' },
  { id: 'amber', name: 'Clear Amber', record: '#c98a1b', recordAlt: '#f4c66a', finish: 'clear' },
  { id: 'mint', name: 'Mint Splatter', record: '#8fd3b6', recordAlt: '#10322a', finish: 'splatter' },
  { id: 'gold', name: 'Gold Rush', record: '#b08a2e', recordAlt: '#f1d68a', finish: 'marble' },
  { id: 'picture', name: 'Picture Disc', record: '#1a1a1a', recordAlt: '#ffffff', finish: 'picture' },
]

const base = {
  label: 'art', rpm: 33, motion: 1, light: 'sun', lightAngle: 225, lightHeight: 0.55, shadow: 0.7, tilt: true,
  placement: 'bottom', keyStyle: 'keys', keySize: 'm', grip: 'knurl', typeface: 'wide',
  ticks: true, haptics: true, crackle: false, needleToPlay: false, sleeve: true,
} as const

const skin = (id: string) => {
  const s = SKINS.find((k) => k.id === id) ?? SKINS[0]
  return { skin: s.id, record: s.record, recordAlt: s.recordAlt, finish: s.finish }
}

export const PRESETS: Theme[] = [
  { ...base, name: 'Silver', material: 'brushed', body: '#e6e8eb', ink: '#15171a', accent: '#ff5a1f', trim: '#cfd3d8', backdrop: '#dcdfe3', ...skin('black'), labelColor: '#ff5a1f' },
  { ...base, name: 'Graphite', material: 'anodized', body: '#2b2c2f', ink: '#e8e8ea', accent: '#ffb02e', trim: '#4a4b50', backdrop: '#1a1a1c', ...skin('black'), labelColor: '#ffb02e' },
  { ...base, name: 'Enamel', material: 'enamel', body: '#efece5', ink: '#1b1b1b', accent: '#e3342f', trim: '#d8d4cb', backdrop: '#e2ded5', ...skin('smoke'), labelColor: '#e3342f' },
  { ...base, name: 'Walnut', material: 'wood', body: '#5a3b28', ink: '#f3e8d6', accent: '#c9a45c', trim: '#c9a45c', backdrop: '#2a1c13', ...skin('oxblood'), labelColor: '#c9a45c', motion: 0.8, needleToPlay: true, crackle: true },
  { ...base, name: 'Mint', material: 'enamel', body: '#cfe6db', ink: '#10322a', accent: '#0f8a5f', trim: '#b2d3c4', backdrop: '#bcdccd', ...skin('mint'), labelColor: '#10322a', rpm: 45, keyStyle: 'round' },
  { ...base, name: 'Carbon', material: 'carbon', body: '#121214', ink: '#a9a9b0', accent: '#3ad0ff', trim: '#2a2a2e', backdrop: '#050506', ...skin('audiophile'), labelColor: '#3ad0ff', ticks: false, grip: 'diamond' },
]

const KEY = 'akavinyl.theme.v2'
const HEX = /^#[0-9a-f]{6}$/i
const one = <T>(...v: T[]) => v
const ALLOWED = {
  material: one<Material>('brushed', 'anodized', 'enamel', 'wood', 'carbon'),
  finish: one<RecordFinish>('gloss', 'matte', 'smoke', 'splatter', 'marble', 'clear', 'picture'),
  label: one<LabelStyle>('art', 'solid', 'minimal'),
  rpm: one<Rpm>(33, 45, 78),
  light: one<LightMode>('sun', 'fixed'),
  placement: one<Placement>('bottom', 'under'),
  keyStyle: one<KeyStyle>('keys', 'round'),
  keySize: one<KeySize>('s', 'm', 'l'),
  grip: one<Grip>('knurl', 'diamond', 'smooth'),
  typeface: one<Typeface>('wide', 'geo', 'mono'),
  skin: SKINS.map((s) => s.id),
}

/** Coerce untrusted input (storage, imported codes) into a valid theme, falling back per field. */
export function sanitize(input: unknown, b: Theme = PRESETS[0]): Theme {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const pick = <K extends keyof typeof ALLOWED>(k: K, d: (typeof ALLOWED)[K][number]) =>
    ((ALLOWED[k] as readonly unknown[]).includes(o[k]) ? o[k] : d) as (typeof ALLOWED)[K][number]
  const col = (k: keyof Theme) => (typeof o[k] === 'string' && HEX.test(o[k] as string) ? (o[k] as string).toLowerCase() : (b[k] as string))
  const bool = (k: keyof Theme) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : (b[k] as boolean))
  const num = (k: keyof Theme, lo: number, hi: number, round = false) => {
    const v = o[k]
    if (typeof v !== 'number' || !Number.isFinite(v)) return b[k] as number
    const c = Math.min(hi, Math.max(lo, v))
    return round ? Math.round(c) : c
  }
  return {
    name: typeof o.name === 'string' ? o.name.slice(0, 24) : b.name,
    material: pick('material', b.material),
    body: col('body'),
    ink: col('ink'),
    accent: col('accent'),
    trim: col('trim'),
    backdrop: col('backdrop'),
    skin: pick('skin', b.skin),
    record: col('record'),
    recordAlt: col('recordAlt'),
    finish: pick('finish', b.finish),
    label: pick('label', b.label),
    labelColor: col('labelColor'),
    rpm: pick('rpm', b.rpm),
    motion: num('motion', 0.5, 1.5),
    light: pick('light', b.light),
    lightAngle: num('lightAngle', 0, 359, true),
    lightHeight: num('lightHeight', 0.2, 1),
    shadow: num('shadow', 0, 1),
    tilt: bool('tilt'),
    placement: pick('placement', b.placement),
    keyStyle: pick('keyStyle', b.keyStyle),
    keySize: pick('keySize', b.keySize),
    grip: pick('grip', b.grip),
    typeface: pick('typeface', b.typeface),
    ticks: bool('ticks'),
    haptics: bool('haptics'),
    crackle: bool('crackle'),
    needleToPlay: bool('needleToPlay'),
    sleeve: bool('sleeve'),
  }
}

export function withSkin(t: Theme, id: string): Theme {
  return sanitize({ ...t, ...skin(id), name: t.name })
}

export function load(): Theme {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? sanitize(JSON.parse(raw)) : { ...PRESETS[0] }
  } catch {
    return { ...PRESETS[0] }
  }
}

export function save(t: Theme) {
  try {
    localStorage.setItem(KEY, JSON.stringify(t))
  } catch {
    /* storage full or blocked: theme still applies for this session */
  }
}

const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)))
const unb64 = (s: string) => decodeURIComponent(escape(atob(s)))

export function encode(t: Theme): string {
  return 'AKV1.' + b64(JSON.stringify(t)).replace(/=+$/, '')
}

export function decode(code: string): Theme | null {
  const m = /^AKV1\.([A-Za-z0-9+/]+)$/.exec(code.trim())
  if (!m || m[1].length > 6000) return null
  try {
    return sanitize(JSON.parse(unb64(m[1])))
  } catch {
    return null
  }
}

const KEY_PX: Record<KeySize, number> = { s: 50, m: 60, l: 70 }

/** Push tokens into CSS custom properties and data attributes on the root. */
export function apply(t: Theme, root: HTMLElement = document.documentElement) {
  const s = root.style
  const dark = luminance(t.body) < 0.35
  s.setProperty('--body', t.body)
  s.setProperty('--ink', t.ink)
  s.setProperty('--accent', t.accent)
  s.setProperty('--trim', t.trim)
  s.setProperty('--backdrop', t.backdrop)
  s.setProperty('--ink-soft', mix(t.ink, t.body, 0.42))
  s.setProperty('--ink-faint', mix(t.ink, t.body, 0.72))
  s.setProperty('--key', mix(t.trim, t.body, 0.35))
  s.setProperty('--key-hi', mix(t.trim, '#ffffff', dark ? 0.18 : 0.55))
  s.setProperty('--key-lo', mix(t.trim, '#000000', dark ? 0.45 : 0.3))
  s.setProperty('--well', mix(t.body, '#000000', dark ? 0.35 : 0.12))
  s.setProperty('--shadow-k', String(t.shadow))
  s.setProperty('--ks', KEY_PX[t.keySize] + 'px')
  root.dataset.material = t.material
  root.dataset.tone = dark ? 'dark' : 'light'
  root.dataset.placement = t.placement
  root.dataset.keys = t.keyStyle
  root.dataset.grip = t.grip
  root.dataset.type = t.typeface
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t.body)
}

export function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function mix(a: string, b: string, k: number): string {
  const x = hexToRgb(a)
  const y = hexToRgb(b)
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * k))
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('')
}

export function rgba(h: string, a: number): string {
  const [r, g, b] = hexToRgb(h)
  return `rgba(${r},${g},${b},${a})`
}

export function luminance(h: string): number {
  const [r, g, b] = hexToRgb(h).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
