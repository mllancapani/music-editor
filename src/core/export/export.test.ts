import { describe, expect, it } from 'vitest'
import type { Pcm } from '../edit/pcm'
import { encodeMp3 } from './mp3'
import { normalize, peakOf, toInt16 } from './pcmUtils'
import { encodeWav } from './wav'

const sine = (sr: number, seconds: number, amp = 0.5): Pcm => {
  const n = Math.round(sr * seconds)
  const ch = new Float32Array(n).map((_, i) => amp * Math.sin((2 * Math.PI * 440 * i) / sr))
  return { sampleRate: sr, channels: [ch, ch.slice()] }
}

describe('encodeWav', () => {
  it('writes a valid 16-bit header and samples', () => {
    const pcm: Pcm = { sampleRate: 8000, channels: [Float32Array.from([0, 1, -1]), Float32Array.from([0.5, 2, -2])] }
    const bytes = encodeWav(pcm, 16)
    const v = new DataView(bytes.buffer)
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe('RIFF')
    expect(new TextDecoder().decode(bytes.subarray(8, 12))).toBe('WAVE')
    expect(v.getUint16(22, true)).toBe(2)
    expect(v.getUint32(24, true)).toBe(8000)
    expect(v.getUint16(34, true)).toBe(16)
    expect(v.getUint32(40, true)).toBe(3 * 2 * 2)
    expect(bytes.length).toBe(44 + 12)
    // Interleaved L/R, clamped.
    expect([0, 1, 2, 3, 4, 5].map((i) => v.getInt16(44 + i * 2, true))).toEqual([0, 16384, 32767, 32767, -32768, -32768])
  })

  it('writes 24-bit samples', () => {
    const pcm: Pcm = { sampleRate: 44100, channels: [Float32Array.from([1, -1])] }
    const bytes = encodeWav(pcm, 24)
    expect(bytes.length).toBe(44 + 6)
    expect(Array.from(bytes.subarray(44))).toEqual([0xff, 0xff, 0x7f, 0x00, 0x00, 0x80])
  })
})

describe('encodeMp3', () => {
  it('produces MP3 frames roughly matching the bitrate', () => {
    const progress: number[] = []
    const bytes = encodeMp3(sine(44100, 2), 128, (r) => progress.push(r))
    // Frame sync: 11 set bits.
    expect(bytes[0]).toBe(0xff)
    expect(bytes[1] & 0xe0).toBe(0xe0)
    const expected = (128_000 / 8) * 2
    expect(bytes.length).toBeGreaterThan(expected * 0.8)
    expect(bytes.length).toBeLessThan(expected * 1.2)
    expect(progress.at(-1)).toBe(1)
  })

  it('rejects unsupported sample rates', () => {
    expect(() => encodeMp3(sine(22050, 0.1), 128)).toThrow()
  })
})

describe('pcm utils', () => {
  it('normalizes the peak to the target level', () => {
    const out = normalize(sine(8000, 0.1, 0.25), -6)
    expect(peakOf(out)).toBeCloseTo(10 ** (-6 / 20), 3)
  })

  it('clamps when converting to int16', () => {
    expect(Array.from(toInt16(Float32Array.from([2, -2, 0])))).toEqual([32767, -32768, 0])
  })
})
