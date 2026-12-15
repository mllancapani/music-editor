import type { Track } from '../model/types'

type Listener = () => void

/**
 * Owns the Web Audio graph and the transport (play/pause/seek).
 * UI code never touches AudioContext directly, so the engine can later move
 * to an AudioWorklet or a native backend without changing components.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private sources: AudioScheduledSourceNode[] = []
  private startedAt = 0
  private offset = 0
  private playing = false
  private duration = 0
  private listeners = new Set<Listener>()

  private get context(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      this.master.connect(this.ctx.destination)
    }
    return this.ctx
  }

  async decode(data: ArrayBuffer): Promise<AudioBuffer> {
    return this.context.decodeAudioData(data)
  }

  get isPlaying(): boolean {
    return this.playing
  }

  get currentTime(): number {
    if (!this.playing) return this.offset
    return Math.min(this.duration, this.offset + this.context.currentTime - this.startedAt)
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async play(tracks: Track[]): Promise<void> {
    const ctx = this.context
    if (ctx.state === 'suspended') await ctx.resume()
    this.stopSources()

    this.duration = projectDuration(tracks)
    if (this.offset >= this.duration) this.offset = 0
    this.startedAt = ctx.currentTime

    for (const track of tracks) {
      if (track.muted) continue
      const gain = ctx.createGain()
      gain.gain.value = track.gain
      gain.connect(this.master!)
      for (const clip of track.clips) {
        const clipEnd = clip.startTime + clip.buffer.duration
        if (clipEnd <= this.offset) continue
        const src = ctx.createBufferSource()
        src.buffer = clip.buffer
        src.connect(gain)
        const delay = Math.max(0, clip.startTime - this.offset)
        const clipOffset = Math.max(0, this.offset - clip.startTime)
        src.start(ctx.currentTime + delay, clipOffset)
        this.sources.push(src)
      }
    }

    // Stop the transport when the last clip ends.
    const endIn = this.duration - this.offset
    const timer = ctx.createConstantSource()
    timer.onended = () => {
      if (this.playing && this.currentTime >= this.duration - 0.01) this.stop()
    }
    timer.start()
    timer.stop(ctx.currentTime + endIn)
    this.sources.push(timer)

    this.playing = true
    this.emit()
  }

  pause(): void {
    if (!this.playing) return
    this.offset = this.currentTime
    this.playing = false
    this.stopSources()
    this.emit()
  }

  stop(): void {
    this.playing = false
    this.offset = 0
    this.stopSources()
    this.emit()
  }

  /** Moves the playhead; restarts playback from the new position if playing. */
  seek(time: number, tracks: Track[]): void {
    const wasPlaying = this.playing
    this.playing = false
    this.stopSources()
    this.offset = Math.max(0, time)
    if (wasPlaying) void this.play(tracks)
    else this.emit()
  }

  private stopSources(): void {
    for (const src of this.sources) {
      src.onended = null
      try {
        src.stop()
      } catch {
        // Source already stopped.
      }
      src.disconnect()
    }
    this.sources = []
  }

  private emit(): void {
    this.listeners.forEach((l) => l())
  }
}

export function projectDuration(tracks: Track[]): number {
  let end = 0
  for (const t of tracks) for (const c of t.clips) end = Math.max(end, c.startTime + c.buffer.duration)
  return end
}

/** Single engine instance shared by the app. */
export const audioEngine = new AudioEngine()
