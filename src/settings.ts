// Settings: a live preview of the player at the top, then tabbed controls for every part
// of the look and feel. Nothing is locked; every option is free.
import { PRESETS, SKINS, decode, encode, luminance, sanitize, withSkin, type Theme } from './theme'

export interface SettingsHost {
  get(): Theme
  set(t: Theme): void
  source: { native: boolean; current: 'demo' | 'phone'; granted: boolean }
  useSource(s: 'demo' | 'phone'): void
  grantAccess(): void
  openCrate(): void
  feel(kind: 'press' | 'detent'): void
}

type Opt = { v: string | number; label: string }
type Field =
  | { key: keyof Theme; label: string; kind: 'color'; hint?: string }
  | { key: keyof Theme; label: string; kind: 'seg'; options: Opt[]; hint?: string }
  | { key: keyof Theme; label: string; kind: 'toggle'; hint?: string }
  | { key: keyof Theme; label: string; kind: 'range'; min: number; max: number; step: number; unit?: string; hint?: string }

const TABS = ['Look', 'Record', 'Light', 'Layout', 'Feel', 'Source'] as const
type Tab = (typeof TABS)[number]

const FIELDS: Record<Exclude<Tab, 'Source'>, { title: string; fields: Field[] }[]> = {
  Look: [
    {
      title: 'Body',
      fields: [
        { key: 'material', label: 'Finish', kind: 'seg', options: [{ v: 'brushed', label: 'Brushed' }, { v: 'anodized', label: 'Anodized' }, { v: 'enamel', label: 'Enamel' }, { v: 'wood', label: 'Wood' }, { v: 'carbon', label: 'Carbon' }] },
        { key: 'body', label: 'Body', kind: 'color' },
        { key: 'trim', label: 'Metal parts', kind: 'color', hint: 'Platter, tonearm and keys' },
        { key: 'ink', label: 'Engraving', kind: 'color' },
        { key: 'accent', label: 'Accent', kind: 'color', hint: 'Stylus, lamps and progress' },
      ],
    },
  ],
  Record: [
    {
      title: 'Vinyl',
      fields: [
        { key: 'finish', label: 'Pressing', kind: 'seg', options: [{ v: 'gloss', label: 'Gloss' }, { v: 'matte', label: 'Matte' }, { v: 'smoke', label: 'Smoke' }, { v: 'clear', label: 'Clear' }, { v: 'splatter', label: 'Splatter' }, { v: 'marble', label: 'Marble' }, { v: 'picture', label: 'Picture' }] },
        { key: 'record', label: 'Vinyl colour', kind: 'color' },
        { key: 'recordAlt', label: 'Second colour', kind: 'color', hint: 'Splatter, marble and smoke' },
      ],
    },
  ],
  Light: [
    {
      title: 'Light source',
      fields: [
        { key: 'light', label: 'Follow', kind: 'seg', options: [{ v: 'sun', label: 'The sun' }, { v: 'fixed', label: 'Custom' }], hint: 'The sun moves with the time of day' },
        { key: 'lightHeight', label: 'Height', kind: 'range', min: 0.2, max: 1, step: 0.05, hint: 'Low light casts long shadows' },
        { key: 'shadow', label: 'Shadow depth', kind: 'range', min: 0, max: 1, step: 0.05 },
        { key: 'tilt', label: 'Move with the phone', kind: 'toggle', hint: 'Reflections and the tonearm react as you tilt' },
      ],
    },
  ],
  Layout: [
    {
      title: 'Controls',
      fields: [
        { key: 'placement', label: 'Position', kind: 'seg', options: [{ v: 'bottom', label: 'Bottom' }, { v: 'under', label: 'Under title' }] },
        { key: 'keyStyle', label: 'Key shape', kind: 'seg', options: [{ v: 'keys', label: 'Keys' }, { v: 'round', label: 'Round' }] },
        { key: 'keySize', label: 'Key size', kind: 'seg', options: [{ v: 's', label: 'S' }, { v: 'm', label: 'M' }, { v: 'l', label: 'L' }] },
        { key: 'grip', label: 'Grip', kind: 'seg', options: [{ v: 'knurl', label: 'Dotted' }, { v: 'diamond', label: 'Diamond' }, { v: 'smooth', label: 'Smooth' }] },
      ],
    },
    {
      title: 'Type and deck',
      fields: [
        { key: 'typeface', label: 'Lettering', kind: 'seg', options: [{ v: 'wide', label: 'Wide' }, { v: 'geo', label: 'Round' }, { v: 'mono', label: 'Mono' }] },
        { key: 'sleeve', label: 'Sleeve in landscape', kind: 'toggle' },
      ],
    },
  ],
  Feel: [
    {
      title: 'Turntable',
      fields: [
        { key: 'rpm', label: 'Speed', kind: 'seg', options: [{ v: 33, label: '33\u2153' }, { v: 45, label: '45' }, { v: 78, label: '78' }] },
        { key: 'motion', label: 'Motor torque', kind: 'range', min: 0.5, max: 1.5, step: 0.05, unit: '\u00d7' },
        { key: 'needleToPlay', label: 'Needle to play', kind: 'toggle', hint: 'Play only starts when you drop the arm' },
      ],
    },
    {
      title: 'Sound and touch',
      fields: [
        { key: 'ticks', label: 'Mechanical sounds', kind: 'toggle', hint: 'Key clicks, stylus drop and scratching' },
        { key: 'crackle', label: 'Surface crackle', kind: 'toggle' },
        { key: 'haptics', label: 'Haptics', kind: 'toggle' },
      ],
    },
  ],
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function mountSettings(sheet: HTMLElement, host: SettingsHost) {
  let tab: Tab = 'Look'
  let frame: HTMLIFrameElement | null = null

  const shell = () => {
    sheet.innerHTML = `
      <header class="sheet-head">
        <span class="engrave">SETTINGS</span>
        <button class="chip" data-close type="button">Done</button>
      </header>
      <div class="preview" aria-hidden="true"></div>
      <div class="sheet-body" tabindex="-1"></div>`
    const box = sheet.querySelector<HTMLElement>('.preview')!
    frame = document.createElement('iframe')
    frame.title = 'Preview'
    frame.tabIndex = -1
    frame.src = `${location.pathname}?preview=1#theme=${encode(host.get())}`
    box.appendChild(frame)
    fitPreview()
    renderBody()
  }

  const fitPreview = () => {
    const box = sheet.querySelector<HTMLElement>('.preview')
    if (!box || !frame) return
    const w = innerWidth
    const h = innerHeight
    const k = Math.min(box.clientWidth / w, box.clientHeight / h)
    frame.style.width = w + 'px'
    frame.style.height = h + 'px'
    frame.style.marginLeft = -w / 2 + 'px'
    frame.style.transform = `scale(${k})`
  }

  const pushPreview = () => frame?.contentWindow?.postMessage({ akaTheme: host.get() }, location.origin)

  const renderBody = () => {
    const body = sheet.querySelector<HTMLElement>('.sheet-body')
    if (!body) return
    const t = host.get()
    const tabs = `<nav class="tabs" role="tablist">${TABS.map((x) => `<button type="button" role="tab" class="chip" data-tab="${x}" aria-pressed="${x === tab}" aria-selected="${x === tab}">${x}</button>`).join('')}</nav>`
    let html = ''
    if (tab === 'Look') {
      html += `<section class="group"><h3 class="engrave">Presets</h3><div class="presets">${PRESETS.map(
        (p, i) => `<button type="button" class="preset" data-preset="${i}" aria-pressed="${p.name === t.name}" style="--pb:${p.body};--pi:${luminance(p.body) > 0.35 ? '#1a1a1a' : '#f0f0f0'};--pa:${p.labelColor};--pr:${p.record};--pt:${p.trim}"><i></i><span>${esc(p.name)}</span></button>`,
      ).join('')}</div></section>`
    }
    if (tab === 'Record') {
      html += `<section class="group"><h3 class="engrave">Crate</h3><p class="hint">Browse ${SKINS.length} pressings in 3D and put one on the deck.</p><button type="button" class="chip accent" data-crate>Open the crate</button></section>`
    }
    if (tab === 'Light') {
      html += `<section class="group"><h3 class="engrave">Direction</h3><div class="dial" data-dial role="slider" tabindex="0" aria-label="Light direction" aria-valuemin="0" aria-valuemax="359" aria-valuenow="${t.lightAngle}"><b></b><i style="transform:translate(${Math.cos((t.lightAngle * Math.PI) / 180) * 50}px,${Math.sin((t.lightAngle * Math.PI) / 180) * 50}px)"></i></div><p class="hint" style="text-align:center">${t.light === 'sun' ? 'Following the sun. Drag the light to place it yourself.' : 'Drag the light around the dial.'}</p></section>`
    }
    if (tab === 'Source') {
      const s = host.source
      html += `<section class="group"><h3 class="engrave">Music source</h3>
        <div class="seg" role="radiogroup" aria-label="Source">
          <button type="button" role="radio" aria-checked="${s.current === 'demo'}" data-src="demo">Demo record</button>
          <button type="button" role="radio" aria-checked="${s.current === 'phone'}" data-src="phone" ${s.native ? '' : 'disabled'}>Any music app</button>
        </div>
        <p class="hint">${
          !s.native
            ? 'In the Android app, Aka Vinyl follows Spotify, YouTube Music, Apple Music, Tidal and any other player through the media notification.'
            : s.granted
              ? 'Following whatever is playing on this phone.'
              : 'Allow notification access once so Aka Vinyl can see what is playing. Only the current track is read.'
        }</p>
        ${s.native && !s.granted ? '<button type="button" class="chip accent" data-grant>Allow access</button>' : ''}
      </section>
      <section class="group"><h3 class="engrave">Theme code</h3>
        <p class="hint">Copy to share or back up your setup. Paste one to load it.</p>
        <textarea class="code" rows="3" spellcheck="false" aria-label="Theme code">${encode(t)}</textarea>
        <div class="row">
          <button type="button" class="chip" data-copy>Copy</button>
          <button type="button" class="chip" data-load>Load code</button>
          <span class="hint" data-msg role="status" aria-live="polite"></span>
        </div>
      </section>
      <section class="group"><h3 class="engrave">About</h3><p class="hint">Aka Vinyl is free and open source under the MIT licence. No ads, no accounts, no paywalls.</p></section>`
    } else {
      html += FIELDS[tab].map((sec) => `<section class="group"><h3 class="engrave">${sec.title}</h3>${sec.fields.map((f) => field(f, t)).join('')}</section>`).join('')
    }
    body.innerHTML = tabs + html
  }

  const field = (f: Field, t: Theme) => {
    const v = t[f.key]
    const id = `f-${f.key}`
    const hint = f.hint ? `<small>${f.hint}</small>` : ''
    if (f.kind === 'color')
      return `<label class="line" for="${id}"><span>${f.label}${hint}</span><span class="swatch" style="background:${v}"><input id="${id}" type="color" value="${v}" data-key="${f.key}" /></span><code>${String(v).toUpperCase()}</code></label>`
    if (f.kind === 'toggle')
      return `<label class="line" for="${id}"><span>${f.label}${hint}</span><input id="${id}" class="switch" type="checkbox" role="switch" ${v ? 'checked' : ''} data-key="${f.key}" /></label>`
    if (f.kind === 'range')
      return `<label class="line" for="${id}"><span>${f.label}${hint}</span><input id="${id}" type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${v}" data-key="${f.key}" /><code>${fmt(Number(v), f.unit)}</code></label>`
    return `<div class="line"><span>${f.label}${hint}</span><div class="seg" role="radiogroup" aria-label="${f.label}">${f.options
      .map((o) => `<button type="button" role="radio" aria-checked="${o.v === v}" data-key="${f.key}" data-val="${o.v}">${o.label}</button>`)
      .join('')}</div></div>`
  }
  const fmt = (n: number, unit = '') => (unit ? n.toFixed(2) + unit : Math.round(n * 100) + '%')

  const update = (patch: Partial<Theme>) => {
    host.set(sanitize({ ...host.get(), ...patch, name: 'Custom' }))
    pushPreview()
  }

  sheet.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement
    const key = el.dataset.key as keyof Theme | undefined
    if (!key) return
    if (el.type === 'color') {
      update({ [key]: el.value } as Partial<Theme>)
      const sw = el.parentElement as HTMLElement
      sw.style.background = el.value
      const code = sw.nextElementSibling
      if (code) code.textContent = el.value.toUpperCase()
    } else if (el.type === 'range') {
      update({ [key]: Number(el.value) } as Partial<Theme>)
      const code = el.nextElementSibling
      if (code) code.textContent = fmt(Number(el.value), key === 'motion' ? '\u00d7' : '')
    }
  })
  sheet.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement
    const key = el.dataset.key as keyof Theme | undefined
    if (key && el.type === 'checkbox') {
      host.feel('detent')
      update({ [key]: el.checked } as Partial<Theme>)
    }
  })

  // Light dial: drag the sun around the deck.
  const dialAt = (e: PointerEvent, el: HTMLElement) => {
    const b = el.getBoundingClientRect()
    const a = Math.round(((Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) * 180) / Math.PI + 360) % 360)
    update({ light: 'fixed', lightAngle: a })
    const dot = el.querySelector<HTMLElement>('i')!
    dot.style.transform = `translate(${Math.cos((a * Math.PI) / 180) * 50}px,${Math.sin((a * Math.PI) / 180) * 50}px)`
    el.setAttribute('aria-valuenow', String(a))
  }
  sheet.addEventListener('pointerdown', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-dial]')
    if (!el) return
    el.setPointerCapture(e.pointerId)
    dialAt(e, el)
    const move = (m: PointerEvent) => dialAt(m, el)
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      renderBody()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  })
  sheet.addEventListener('keydown', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-dial]')
    if (el && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      update({ light: 'fixed', lightAngle: (host.get().lightAngle + (e.key === 'ArrowRight' ? 10 : 350)) % 360 })
      renderBody()
      sheet.querySelector<HTMLElement>('[data-dial]')?.focus()
    }
    if (e.key === 'Escape') close()
  })

  const msg = (m: string) => {
    const el = sheet.querySelector<HTMLElement>('[data-msg]')
    if (!el) return
    el.textContent = m
    setTimeout(() => el.textContent === m && (el.textContent = ''), 2500)
  }

  sheet.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest('button')
    if (!b) return
    host.feel('detent')
    if (b.dataset.close !== undefined) return close()
    if (b.dataset.tab) {
      tab = b.dataset.tab as Tab
      renderBody()
      sheet.querySelector('.sheet-body')!.scrollTop = 0
      return
    }
    if (b.dataset.grant !== undefined) return host.grantAccess()
    if (b.dataset.crate !== undefined) return host.openCrate()
    if (b.dataset.src) {
      host.useSource(b.dataset.src as 'demo' | 'phone')
      return renderBody()
    }
    if (b.dataset.preset) {
      host.set({ ...PRESETS[+b.dataset.preset] })
      pushPreview()
      return renderBody()
    }
    if (b.dataset.key && b.dataset.val !== undefined) {
      const raw = b.dataset.val
      update({ [b.dataset.key]: /^\d+$/.test(raw) ? Number(raw) : raw } as Partial<Theme>)
      b.parentElement?.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)))
      return
    }
    if (b.dataset.copy !== undefined) {
      try {
        await navigator.clipboard.writeText(encode(host.get()))
        msg('Copied')
      } catch {
        sheet.querySelector<HTMLTextAreaElement>('.code')?.select()
        msg('Select and copy')
      }
      return
    }
    if (b.dataset.load !== undefined) {
      const t = decode(sheet.querySelector<HTMLTextAreaElement>('.code')?.value ?? '')
      if (!t) return msg('That code is not valid')
      host.set(t)
      pushPreview()
      renderBody()
      return msg('Loaded')
    }
  })

  addEventListener('resize', fitPreview)

  const open = () => {
    shell()
    sheet.hidden = false
    requestAnimationFrame(() => {
      sheet.classList.add('open')
      fitPreview()
    })
    sheet.querySelector<HTMLElement>('.sheet-body')?.focus({ preventScroll: true })
  }
  const close = () => {
    sheet.classList.remove('open')
    setTimeout(() => {
      sheet.hidden = true
      sheet.innerHTML = ''
      frame = null
    }, 280)
  }

  return {
    open,
    close,
    render: renderBody,
    refresh: pushPreview,
    skin: (id: string) => {
      host.set(withSkin(host.get(), id))
      pushPreview()
    },
    get isOpen() {
      return !sheet.hidden
    },
  }
}
