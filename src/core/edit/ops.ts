import { pcmLength, type Pcm } from './pcm'

/** Sample range [start, end) in frames. */
export interface Range {
  start: number
  end: number
}

export type FadeCurve = 'linear' | 'equal-power'

function clampRange(pcm: Pcm, { start, end }: Range): Range {
  const len = pcmLength(pcm)
  const s = Math.max(0, Math.min(len, Math.round(Math.min(start, end))))
  const e = Math.max(0, Math.min(len, Math.round(Math.max(start, end))))
  return { start: s, end: e }
}

const map = (pcm: Pcm, fn: (data: Float32Array) => Float32Array): Pcm => ({
  sampleRate: pcm.sampleRate,
  channels: pcm.channels.map(fn),
})

/** Copies a range into a new Pcm. All ops are immutable: inputs are never modified. */
export function slice(pcm: Pcm, range: Range): Pcm {
  const { start, end } = clampRange(pcm, range)
  return map(pcm, (d) => d.slice(start, end))
}

/** Removes a range, joining what was before and after it. */
export function remove(pcm: Pcm, range: Range): Pcm {
  const { start, end } = clampRange(pcm, range)
  return map(pcm, (d) => {
    const out = new Float32Array(d.length - (end - start))
    out.set(d.subarray(0, start), 0)
    out.set(d.subarray(end), start)
    return out
  })
}

/**
 * Inserts `clip` at frame `at`. Channel counts are reconciled: a mono clip is
 * copied to every channel, extra clip channels are dropped.
 */
export function insert(pcm: Pcm, at: number, clip: Pcm): Pcm {
  if (clip.sampleRate !== pcm.sampleRate) {
    throw new Error(`Sample rate mismatch: ${clip.sampleRate} vs ${pcm.sampleRate}`)
  }
  const pos = Math.max(0, Math.min(pcmLength(pcm), Math.round(at)))
  return {
    sampleRate: pcm.sampleRate,
    channels: pcm.channels.map((d, i) => {
      const src = clip.channels[Math.min(i, clip.channels.length - 1)]
      const out = new Float32Array(d.length + src.length)
      out.set(d.subarray(0, pos), 0)
      out.set(src, pos)
      out.set(d.subarray(pos), pos + src.length)
      return out
    }),
  }
}

/** Replaces a range with `clip` (paste over a selection). */
export function replace(pcm: Pcm, range: Range, clip: Pcm): Pcm {
  const { start } = clampRange(pcm, range)
  return insert(remove(pcm, range), start, clip)
}

function gainAt(t: number, direction: 'in' | 'out', curve: FadeCurve): number {
  const x = direction === 'in' ? t : 1 - t
  return curve === 'equal-power' ? Math.sin((x * Math.PI) / 2) : x
}

/** Applies a fade in or out over the range. */
export function fade(pcm: Pcm, range: Range, direction: 'in' | 'out', curve: FadeCurve = 'linear'): Pcm {
  const { start, end } = clampRange(pcm, range)
  const n = end - start
  if (n === 0) return pcm
  return map(pcm, (d) => {
    const out = d.slice()
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 1 : i / (n - 1)
      out[start + i] *= gainAt(t, direction, curve)
    }
    return out
  })
}

/**
 * Mixes `clip` on top of `pcm` starting at frame `at` (both sound together).
 * Nothing shifts; the result grows only if the clip runs past the end.
 * Samples are summed without clamping: export clamps or normalizes.
 */
export function mixInto(pcm: Pcm, at: number, clip: Pcm): Pcm {
  if (clip.sampleRate !== pcm.sampleRate) {
    throw new Error(`Sample rate mismatch: ${clip.sampleRate} vs ${pcm.sampleRate}`)
  }
  const pos = Math.max(0, Math.round(at))
  return {
    sampleRate: pcm.sampleRate,
    channels: pcm.channels.map((d, i) => {
      const src = clip.channels[Math.min(i, clip.channels.length - 1)]
      const out = new Float32Array(Math.max(d.length, pos + src.length))
      out.set(d)
      for (let j = 0; j < src.length; j++) out[pos + j] += src[j]
      return out
    }),
  }
}

/** Fills a range with silence, keeping the length (used to erase one channel). */
export function silence(pcm: Pcm, range: Range): Pcm {
  const { start, end } = clampRange(pcm, range)
  return map(pcm, (d) => {
    const out = d.slice()
    out.fill(0, start, end)
    return out
  })
}

/** A single channel as a mono Pcm (shares no memory with the input). */
export function channelOf(pcm: Pcm, channel: number): Pcm {
  return { sampleRate: pcm.sampleRate, channels: [pcm.channels[channel].slice()] }
}

/**
 * Runs a length-preserving op on one channel only, leaving the others as
 * they are. With no channel (or a mono file) the op applies to all of them.
 */
export function onChannel(pcm: Pcm, channel: number | undefined, op: (p: Pcm) => Pcm): Pcm {
  if (channel === undefined || pcm.channels.length < 2) return op(pcm)
  const out = op({ sampleRate: pcm.sampleRate, channels: [pcm.channels[channel]] }).channels[0]
  if (out.length !== pcm.channels[channel].length) throw new Error('onChannel needs a length-preserving op')
  return { sampleRate: pcm.sampleRate, channels: pcm.channels.map((d, i) => (i === channel ? out : d)) }
}
