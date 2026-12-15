import { describe, expect, it } from 'vitest'
import { computePeaks } from './peaks'

describe('computePeaks', () => {
  it('returns min/max per column across channels', () => {
    const left = new Float32Array([0.1, -0.5, 0.3, 0.9])
    const right = new Float32Array([-0.2, 0.4, -0.8, 0.0])
    const { min, max } = computePeaks([left, right], 0, 2, 2)
    expect(Array.from(min)).toEqual([-0.5, -0.8].map(Math.fround))
    expect(Array.from(max)).toEqual([0.4, 0.9].map(Math.fround))
  })

  it('handles sub-sample zoom (more pixels than samples)', () => {
    const data = new Float32Array([0.5, -0.5])
    const { max } = computePeaks([data], 0, 0.5, 4)
    expect(Array.from(max)).toEqual([0.5, 0.5, -0.5, -0.5])
  })

  it('leaves columns past the end empty', () => {
    const { min, max } = computePeaks([new Float32Array([1])], 0, 1, 3)
    expect(Array.from(max)).toEqual([1, 0, 0])
    expect(Array.from(min)).toEqual([1, 0, 0])
  })
})
