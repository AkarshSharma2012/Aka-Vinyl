// A now-playing source: the built-in demo player or the phone's media sessions.

export interface Track {
  id: string
  title: string
  artist: string
  album: string
  art: string | null // data: or blob: URL
  duration: number // seconds, 0 when unknown
}

export interface PlayState {
  track: Track | null
  playing: boolean
  position: number // seconds at `at`
  at: number // performance.now() when position was sampled
  app: string // e.g. "Spotify", "Demo"
}

export interface Modes {
  shuffle: boolean
  /** Repeat the current song. */
  loop: boolean
}

export interface Source {
  readonly id: string
  start(onState: (s: PlayState) => void): Promise<void>
  stop(): void
  play(): void
  pause(): void
  next(): void
  prev(): void
  seek(seconds: number): void
  setModes(m: Modes): void
}

export function positionNow(s: PlayState): number {
  if (!s.track) return 0
  const p = s.playing ? s.position + (performance.now() - s.at) / 1000 : s.position
  return s.track.duration > 0 ? Math.min(Math.max(0, p), s.track.duration) : Math.max(0, p)
}
