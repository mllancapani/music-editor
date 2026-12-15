import type { Pcm } from '../edit/pcm'

/** Highest absolute sample value across channels. */
export function peakOf(pcm: Pcm): number {
  let peak = 0
  for (const ch of pcm.channels) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]))
  return peak
}

/** Scales the mix so its peak sits at `targetDb` dBFS (e.g. -1). */
export function normalize(pcm: Pcm, targetDb = -1): Pcm {
  const peak = peakOf(pcm)
  if (peak === 0) return pcm
  const gain = 10 ** (targetDb / 20) / peak
  return { sampleRate: pcm.sampleRate, channels: pcm.channels.map((c) => c.map((v) => v * gain)) }
}

/** Float [-1, 1] to signed 16-bit, clamping overs. */
export function toInt16(data: Float32Array): Int16Array {
  const out = new Int16Array(data.length)
  for (let i = 0; i < data.length; i++) {
    const v = Math.max(-1, Math.min(1, data[i]))
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff
  }
  return out
}
