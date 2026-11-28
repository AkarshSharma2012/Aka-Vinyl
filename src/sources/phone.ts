// Reads whatever is playing on the phone (Spotify, YouTube Music, any app with a media session)
// through the native NowPlaying plugin. Needs notification access, which the user grants once.
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { Modes, PlayState, Source } from './types'

interface NativeState {
  active: boolean
  app?: string
  title?: string
  artist?: string
  album?: string
  art?: string // base64 JPEG
  duration?: number // ms
  position?: number // ms
  playing?: boolean
}

interface NowPlayingPlugin {
  hasAccess(): Promise<{ granted: boolean }>
  openAccessSettings(): Promise<void>
  openAppInfo(): Promise<void>
  getState(): Promise<NativeState>
  command(o: { action: 'play' | 'pause' | 'next' | 'prev' | 'seek' | 'shuffle' | 'repeat'; position?: number; on?: boolean }): Promise<void>
  addListener(event: 'state', cb: (s: NativeState) => void): Promise<PluginListenerHandle>
}

export const NowPlaying = registerPlugin<NowPlayingPlugin>('NowPlaying')

export class PhoneSource implements Source {
  readonly id = 'phone'
  private handle: PluginListenerHandle | null = null
  private poll = 0
  private lastArtKey = ''
  private lastArt: string | null = null

  async start(onState: (s: PlayState) => void) {
    const map = (n: NativeState): PlayState => {
      if (!n.active || !n.title) return { track: null, playing: false, position: 0, at: performance.now(), app: n.app || '' }
      const key = `${n.title}|${n.artist}|${n.album}`
      if (n.art) {
        this.lastArt = 'data:image/jpeg;base64,' + n.art
        this.lastArtKey = key
      } else if (key !== this.lastArtKey) this.lastArt = null
      return {
        track: { id: key, title: n.title, artist: n.artist || '', album: n.album || '', art: this.lastArt, duration: (n.duration || 0) / 1000 },
        playing: !!n.playing,
        position: (n.position || 0) / 1000,
        at: performance.now(),
        app: n.app || '',
      }
    }
    this.handle = await NowPlaying.addListener('state', (s) => {
      const st = map(s)
      this.loopCheck(st)
      onState(st)
    })
    onState(map(await NowPlaying.getState()))
    // Positions drift on some players that do not push updates; resync gently (and catch song ends for loop).
    this.poll = window.setInterval(async () => {
      const st = map(await NowPlaying.getState())
      this.loopCheck(st)
      onState(st)
    }, 1000)
  }

  stop() {
    clearInterval(this.poll)
    void this.handle?.remove()
    this.handle = null
  }

  play() {
    void NowPlaying.command({ action: 'play' })
  }
  pause() {
    void NowPlaying.command({ action: 'pause' })
  }
  next() {
    void NowPlaying.command({ action: 'next' })
  }
  prev() {
    void NowPlaying.command({ action: 'prev' })
  }
  seek(seconds: number) {
    void NowPlaying.command({ action: 'seek', position: Math.max(0, Math.round(seconds * 1000)) })
  }
  /**
   * Shuffle and repeat: Android's media controls have no standard switch for these, so the native
   * side presses the app's own shuffle/repeat button when it exposes one. Loop also works for every
   * app by jumping back to the start just before the song ends.
   */
  private modes: Modes = { shuffle: false, loop: false }
  private looped = ''
  setModes(m: Modes) {
    const prev = this.modes
    this.modes = { ...m }
    if (m.shuffle !== prev.shuffle) void NowPlaying.command({ action: 'shuffle', on: m.shuffle }).catch(() => {})
    if (m.loop !== prev.loop) void NowPlaying.command({ action: 'repeat', on: m.loop }).catch(() => {})
  }
  private loopCheck(s: PlayState) {
    const t = s.track
    if (!this.modes.loop || !t || !s.playing || t.duration < 5) return
    const left = t.duration - s.position
    if (left < 1.6 && this.looped !== t.id + Math.floor(s.position / 30)) {
      this.looped = t.id + Math.floor(s.position / 30)
      this.seek(0)
    }
  }
}
