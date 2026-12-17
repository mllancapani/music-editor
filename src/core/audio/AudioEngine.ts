import type { StretchNode } from 'signalsmith-stretch'
import { isAudible, type Clip, type Id, type Track } from '../model/types'
import { PitchShifter } from './PitchShifter'

type Listener = () => void

/**
 * Lead time before scheduled playback starts. Pitch-shift nodes need it to
 * compensate their own latency, so every track starts sample-aligned.
 */
const START_LEAD = 0.15
/** How early the next loop pass is scheduled before the current one ends. */
const LOOP_LOOKAHEAD = 0.4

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
  private looping = false
  private loopTimer: ReturnType<typeof setInterval> | null = null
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

  get isLooping(): boolean {
    return this.playing && this.looping
  }

  get currentTime(): number {
    if (!this.playing) return this.offset
    if (this.looping) {
      const length = this.duration - this.offset
      const elapsed = Math.max(0, this.context.currentTime - this.startedAt)
      return this.offset + (length > 0 ? elapsed % length : 0)
    }
    const t = this.offset + this.context.currentTime - this.startedAt
    return Math.max(this.offset, Math.min(this.duration, t))
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /**
   * Plays from the current position. With `range`, playback starts at
   * `range.start` and ends at `range.end`; the playhead then returns to the
   * start, or with `range.loop` the range repeats until paused.
   */
  async play(tracks: Track[], range?: { start: number; end: number; loop?: boolean }): Promise<void> {
    const ctx = this.context
    const gen = ++this.generation
    if (ctx.state === 'suspended') await ctx.resume()
    this.stopSources()

    if (range) this.offset = range.start
    this.rangeStart = range ? range.start : null
    this.looping = !!range?.loop
    this.duration = range ? Math.min(range.end, projectDuration(tracks)) : projectDuration(tracks)
    if (this.offset >= this.duration) this.offset = 0
    // Until sources are scheduled the clock must not advance: a stale start
    // time from the previous play would report a jump far past the playhead.
    this.startedAt = Number.POSITIVE_INFINITY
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
      // Inaudible tracks still play into a zero gain so mute/solo toggle live.
      gain.gain.value = isAudible(track, tracks) ? track.gain : 0
      gain.connect(this.master!)
      this.trackGains.set(track.id, gain)
      for (const node of track.clips.map((c) => nodes.get(c))) node?.connect(gain)
    }

    const from = this.offset
    const to = this.duration
    this.scheduleWindow(tracks, nodes, from, to, startAt)

    if (this.looping) {
      // Queue each next pass shortly before the current one ends, so passes
      // join sample-accurately with no gap.
      const length = to - from
      let nextAt = startAt + length
      this.loopTimer = setInterval(() => {
        if (gen !== this.generation) return
        while (ctx.currentTime > nextAt - LOOP_LOOKAHEAD) {
          this.scheduleWindow(tracks, nodes, from, to, nextAt)
          nextAt += length
        }
      }, 50)
      return
    }

    // Stop the transport when the range (or the last clip) ends.
    const timer = ctx.createConstantSource()
    timer.onended = () => {
      if (gen !== this.generation || !this.playing) return
      if (this.rangeStart === null) return this.stop()
      this.offset = this.rangeStart
      this.halt()
    }
    timer.start()
    timer.stop(startAt + to - from)
    this.sources.push(timer)
  }

  /** Schedules timeline `[from, to)` to sound starting at context time `when`. */
  private scheduleWindow(
    tracks: Track[],
    nodes: Map<Clip, StretchNode>,
    from: number,
    to: number,
    when: number,
  ): void {
    const ctx = this.context
    for (const track of tracks) {
      const gain = this.trackGains.get(track.id)!
      for (const clip of track.clips) {
        const clipEnd = clip.startTime + clip.buffer.duration
        if (clipEnd <= from || clip.startTime >= to) continue
        const at = when + Math.max(0, clip.startTime - from)
        const clipOffset = Math.max(0, from - clip.startTime)
        const node = nodes.get(clip)
        if (node) {
          PitchShifter.play(node, at, clipOffset, track.pitch)
          continue
        }
        const src = ctx.createBufferSource()
        src.buffer = clip.buffer
        src.connect(gain)
        // Bounded duration so loop passes don't overlap.
        src.start(at, clipOffset, Math.min(clipEnd, to) - Math.max(clip.startTime, from))
        src.onended = () => {
          src.disconnect()
          this.sources = this.sources.filter((s) => s !== src)
        }
        this.sources.push(src)
      }
    }
  }

  /** Pauses at the playhead; a loop stops back at its start. */
  pause(): void {
    if (!this.playing) return
    this.offset = this.looping && this.rangeStart !== null ? this.rangeStart : this.currentTime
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
    if (this.loopTimer) clearInterval(this.loopTimer)
    this.loopTimer = null
    this.looping = false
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
