import { isAudible, type Id, type Track } from '../model/types'
import { PitchShifter } from './PitchShifter'

type Listener = () => void

/**
 * Lead time before scheduled playback starts. Pitch-shift nodes need it to
 * compensate their own latency, so every track starts sample-aligned.
 */
const START_LEAD = 0.15

/**
 * Owns the Web Audio graph and the transport (play/pause/seek).
 * UI code never touches AudioContext directly, so the engine can later move
 * to a native backend without changing components.
 *
 * Graph: clip source (buffer or pitch node) → track gain → master → output
 */
export class AudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private pitch: PitchShifter | null = null
  private sources: AudioScheduledSourceNode[] = []
  private trackGains = new Map<Id, GainNode>()
  private startedAt = 0
  private offset = 0
  private playing = false
  private duration = 0
  /** When playing a range: where the playhead returns once it ends. */
  private rangeStart: number | null = null
  /** Increments on every play/stop so stale async plays can bail out. */
  private generation = 0
  private listeners = new Set<Listener>()

  private get context(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      this.master.connect(this.ctx.destination)
      this.pitch = new PitchShifter(this.ctx)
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
    const t = this.offset + this.context.currentTime - this.startedAt
    return Math.max(this.offset, Math.min(this.duration, t))
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /**
   * Plays from the current position. With `range`, playback starts at
   * `range.start`, ends at `range.end` and the playhead returns to the start.
   */
  async play(tracks: Track[], range?: { start: number; end: number }): Promise<void> {
    const ctx = this.context
    const gen = ++this.generation
    if (ctx.state === 'suspended') await ctx.resume()
    this.stopSources()

    if (range) this.offset = range.start
    this.rangeStart = range ? range.start : null
    this.duration = range ? Math.min(range.end, projectDuration(tracks)) : projectDuration(tracks)
    if (this.offset >= this.duration) this.offset = 0
    this.playing = true
    this.emit()

    // Pitch nodes are created on demand; wait for them before scheduling.
    const pitched = tracks.filter((t) => t.pitch !== 0)
    const nodes = new Map(
      await Promise.all(
        pitched.flatMap((t) => t.clips.map(async (c) => [c, await this.pitch!.nodeFor(c.buffer)] as const)),
      ),
    )
    if (gen !== this.generation) return

    const startAt = ctx.currentTime + START_LEAD
    this.startedAt = startAt
    this.trackGains.clear()

    for (const track of tracks) {
      const gain = ctx.createGain()
      gain.gain.value = isAudible(track, tracks) ? track.gain : 0
      gain.connect(this.master!)
      this.trackGains.set(track.id, gain)
      // Inaudible tracks still play into a zero gain so mute/solo toggle live.

      for (const clip of track.clips) {
        const clipEnd = clip.startTime + clip.buffer.duration
        if (clipEnd <= this.offset) continue
        const when = startAt + Math.max(0, clip.startTime - this.offset)
        const clipOffset = Math.max(0, this.offset - clip.startTime)
        const node = nodes.get(clip)

        if (node) {
          node.connect(gain)
          PitchShifter.play(node, when, clipOffset, track.pitch)
        } else {
          const src = ctx.createBufferSource()
          src.buffer = clip.buffer
          src.connect(gain)
          src.start(when, clipOffset)
          this.sources.push(src)
        }
      }
    }

    // Stop the transport when the last clip ends.
    const timer = ctx.createConstantSource()
    timer.onended = () => {
      if (gen !== this.generation || !this.playing) return
      if (this.rangeStart === null) return this.stop()
      this.offset = this.rangeStart
      this.halt()
    }
    timer.start()
    timer.stop(startAt + this.duration - this.offset)
    this.sources.push(timer)
  }

  pause(): void {
    if (!this.playing) return
    this.offset = this.currentTime
    this.halt()
  }

  stop(): void {
    this.offset = 0
    this.halt()
  }

  /** Moves the playhead; restarts playback from the new position if playing. */
  seek(time: number, tracks: Track[]): void {
    const wasPlaying = this.playing
    this.rangeStart = null
    if (wasPlaying) this.offset = this.currentTime
    this.generation++
    this.playing = false
    this.stopSources()
    this.offset = Math.max(0, time)
    if (wasPlaying) void this.play(tracks)
    else this.emit()
  }

  /**
   * Applies mixer changes. Gain/mute/solo update live; a pitch change needs a
   * different graph, so playback restarts at the current position.
   */
  updateMix(tracks: Track[], restart: boolean): void {
    if (!this.playing) return
    if (restart) return this.seek(this.currentTime, tracks)
    for (const t of tracks) {
      const g = this.trackGains.get(t.id)
      if (g) g.gain.setTargetAtTime(isAudible(t, tracks) ? t.gain : 0, this.context.currentTime, 0.01)
    }
  }

  /** Frees pitch nodes of buffers that left the project (after edits/undo). */
  release(tracks: Track[]): void {
    this.pitch?.prune(new Set(tracks.flatMap((t) => t.clips.map((c) => c.buffer))))
  }

  private halt(): void {
    this.generation++
    this.playing = false
    this.stopSources()
    this.emit()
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
    this.pitch?.stopAll()
    for (const g of this.trackGains.values()) g.disconnect()
    this.trackGains.clear()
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
