// The crate: flick through records in 3D, like thumbing through a shelf of vinyl.
// Each record is a pre-rendered disc; position is a spring with momentum, and every
// record that passes the centre gives a small click.

import { SKINS, type Theme } from './theme'
import { renderRecord, type RecordLook } from './vinyl'

export interface CrateHost {
  theme(): Theme
  art(): CanvasImageSource | null
  title(): string
  pick(skinId: string): void
  feel(kind: 'detent' | 'press' | 'flip'): void
}

export function mountCrate(root: HTMLElement, host: CrateHost) {
  const track = root.querySelector<HTMLElement>('#crate-track')!
  const name = root.querySelector<HTMLElement>('#crate-name')!
  let items: HTMLElement[] = []
  let pos = 0
  let vel = 0
  let target: number | null = null
  let drag: { x: number; pos: number; t: number; moved: number } | null = null
  let lastIdx = -1
  let raf = 0
  let last = 0

  const build = () => {
    const t = host.theme()
    const px = Math.min(innerWidth * 0.62, innerHeight * 0.46, 340) * Math.min(2, devicePixelRatio || 1)
    track.innerHTML = ''
    items = SKINS.map((s, i) => {
      const el = document.createElement('div')
      el.className = 'crate-item'
      el.setAttribute('role', 'option')
      el.setAttribute('aria-label', s.name)
      el.dataset.i = String(i)
      const look: RecordLook = { record: s.record, recordAlt: s.recordAlt, finish: s.finish, label: t.label, labelColor: t.labelColor, art: host.art(), title: host.title(), artist: '', rpm: t.rpm, seed: 7 + i }
      el.appendChild(renderRecord(look, px / 2))
      track.appendChild(el)
      return el
    })
    pos = Math.max(0, SKINS.findIndex((s) => s.id === t.skin))
    lastIdx = Math.round(pos)
  }

  const layout = () => {
    const n = items.length
    items.forEach((el, i) => {
      const d = i - pos
      const a = Math.max(-1, Math.min(1, d))
      const x = d * 26 + a * 28
      const z = -Math.abs(a) * 220 - Math.abs(d) * 6
      const ry = -a * 62
      el.style.transform = `translate3d(${x}%, 0, ${z}px) rotateY(${ry}deg)`
      el.style.zIndex = String(n * 2 - Math.round(Math.abs(d) * 2))
      el.style.opacity = Math.abs(d) > 4.5 ? '0' : String(1 - Math.max(0, Math.abs(d) - 3) * 0.6)
      el.style.filter = `brightness(${1 - Math.min(0.45, Math.abs(d) * 0.12)})`
      el.classList.toggle('current', i === Math.round(pos) && SKINS[i].id === host.theme().skin)
    })
    const idx = Math.round(Math.max(0, Math.min(n - 1, pos)))
    if (idx !== lastIdx) {
      lastIdx = idx
      host.feel('detent')
    }
    name.textContent = SKINS[idx].name
  }

  const tick = (now: number) => {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
    last = now
    if (!drag) {
      const n = items.length - 1
      if (target === null && Math.abs(vel) < 0.4) target = Math.round(Math.max(0, Math.min(n, pos)))
      if (target !== null) {
        const k = 90
        vel += (-(pos - target) * k - vel * 2 * Math.sqrt(k)) * dt
      } else {
        vel *= Math.exp(-dt * 3.2)
        if (pos < 0 || pos > n) vel += -(pos - Math.max(0, Math.min(n, pos))) * 80 * dt
      }
      pos += vel * dt
    }
    layout()
    raf = requestAnimationFrame(tick)
  }

  track.addEventListener('pointerdown', (e) => {
    track.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, pos, t: performance.now(), moved: 0 }
    vel = 0
    target = null
  })
  track.addEventListener('pointermove', (e) => {
    if (!drag) return
    const w = track.clientWidth * 0.3
    const now = performance.now()
    const np = drag.pos - (e.clientX - drag.x) / w
    const dt = Math.max(0.004, (now - drag.t) / 1000)
    vel = vel * 0.5 + ((np - pos) / dt) * 0.5
    drag.moved = Math.max(drag.moved, Math.abs(e.clientX - drag.x))
    drag.t = now
    pos = np
  })
  const end = (e: PointerEvent) => {
    if (!drag) return
    const moved = drag.moved
    const lastMove = drag.t
    drag = null
    if (moved < 8) {
      const hit = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('.crate-item')
      const i = hit ? Number(hit.dataset.i) : Math.round(pos)
      if (i === Math.round(pos)) return choose(i)
      target = i
      return
    }
    if (performance.now() - lastMove > 90) vel = 0
    target = null
  }
  track.addEventListener('pointerup', end)
  track.addEventListener('pointercancel', () => (drag = null))
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') target = Math.min(items.length - 1, Math.round(pos) + 1)
    else if (e.key === 'ArrowLeft') target = Math.max(0, Math.round(pos) - 1)
    else if (e.key === 'Enter' || e.key === ' ') choose(Math.round(pos))
    else if (e.key === 'Escape') close()
  })
  root.querySelector('[data-crate-close]')!.addEventListener('click', () => (host.feel('press'), close()))

  const choose = (i: number) => {
    host.feel('press')
    host.pick(SKINS[i].id)
    close()
  }

  const open = () => {
    build()
    root.hidden = false
    host.feel('flip')
    requestAnimationFrame(() => root.classList.add('open'))
    last = 0
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(tick)
    track.focus()
  }
  const close = () => {
    root.classList.remove('open')
    setTimeout(() => {
      root.hidden = true
      cancelAnimationFrame(raf)
      track.innerHTML = ''
    }, 250)
  }
  return { open, close, get isOpen() { return !root.hidden } }
}
