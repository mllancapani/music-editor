import { describe, expect, it } from 'vitest'
import { channelOf, fade, insert, mixInto, onChannel, remove, replace, silence, slice } from './ops'
import type { Pcm } from './pcm'

const pcm = (...chs: number[][]): Pcm => ({ sampleRate: 4, channels: chs.map((c) => Float32Array.from(c)) })
const arr = (p: Pcm, ch = 0) => Array.from(p.channels[ch])

describe('edit ops', () => {
  const src = pcm([0, 1, 2, 3, 4], [10, 11, 12, 13, 14])

  it('slice copies a range on every channel', () => {
    const out = slice(src, { start: 1, end: 3 })
    expect(arr(out)).toEqual([1, 2])
    expect(arr(out, 1)).toEqual([11, 12])
  })

  it('normalizes reversed and out-of-bounds ranges', () => {
    expect(arr(slice(src, { start: 9, end: 3 }))).toEqual([3, 4])
    expect(arr(slice(src, { start: -5, end: 1 }))).toEqual([0])
  })

  it('remove joins the remaining audio', () => {
    expect(arr(remove(src, { start: 1, end: 3 }))).toEqual([0, 3, 4])
  })

  it('insert places clip at position and upmixes mono', () => {
    const out = insert(src, 2, pcm([9, 9]))
    expect(arr(out)).toEqual([0, 1, 9, 9, 2, 3, 4])
    expect(arr(out, 1)).toEqual([10, 11, 9, 9, 12, 13, 14])
  })

  it('replace swaps a range for the clip', () => {
    expect(arr(replace(src, { start: 1, end: 4 }, pcm([7])))).toEqual([0, 7, 4])
  })

  it('rejects clips with another sample rate', () => {
    expect(() => insert(src, 0, { sampleRate: 8, channels: [new Float32Array(1)] })).toThrow()
  })

  it('fade in ramps from 0 to 1, fade out from 1 to 0', () => {
    const ones = pcm([1, 1, 1, 1, 1])
    expect(arr(fade(ones, { start: 0, end: 5 }, 'in'))).toEqual([0, 0.25, 0.5, 0.75, 1])
    expect(arr(fade(ones, { start: 1, end: 4 }, 'out'))).toEqual([1, 1, 0.5, 0, 1])
  })

  it('mixInto sums the clip at the position without shifting', () => {
    const out = mixInto(src, 1, pcm([1, 1], [100, 100]))
    expect(arr(out)).toEqual([0, 2, 3, 3, 4])
    expect(arr(out, 1)).toEqual([10, 111, 112, 13, 14])
  })

  it('mixInto extends the audio when the clip runs past the end', () => {
    expect(arr(mixInto(src, 4, pcm([1, 1, 1])))).toEqual([0, 1, 2, 3, 5, 1, 1])
  })

  it('never mutates its input', () => {
    const before = arr(src)
    fade(src, { start: 0, end: 5 }, 'out')
    remove(src, { start: 0, end: 2 })
    expect(arr(src)).toEqual(before)
  })

  it('edits a single channel and leaves the other untouched', () => {
    const out = onChannel(src, 1, (p) => fade(p, { start: 0, end: 5 }, 'in'))
    expect(arr(out)).toEqual([0, 1, 2, 3, 4])
    expect(arr(out, 1)[0]).toBe(0)
    expect(arr(out, 1)[4]).toBe(14)
  })

  it('silences one channel without changing the length', () => {
    const out = onChannel(src, 0, (p) => silence(p, { start: 1, end: 3 }))
    expect(arr(out)).toEqual([0, 0, 0, 3, 4])
    expect(arr(out, 1)).toEqual([10, 11, 12, 13, 14])
  })

  it('copies one channel as mono, which pastes into both channels', () => {
    const mono = slice(channelOf(src, 1), { start: 0, end: 2 })
    expect(mono.channels.length).toBe(1)
    const out = insert(src, 0, mono)
    expect(arr(out).slice(0, 2)).toEqual([10, 11])
    expect(arr(out, 1).slice(0, 2)).toEqual([10, 11])
  })
})
