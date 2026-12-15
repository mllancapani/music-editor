export interface Peaks {
  min: Float32Array
  max: Float32Array
}

/**
 * Computes min/max amplitude per pixel column for a window of samples.
 * Only the visible window is processed, so cost depends on viewport width
 * rather than song length, which keeps deep zoom levels cheap.
 */
export function computePeaks(
  channels: Float32Array[],
  startSample: number,
  samplesPerPixel: number,
  width: number,
): Peaks {
  const min = new Float32Array(width)
  const max = new Float32Array(width)
  if (channels.length === 0 || samplesPerPixel <= 0) return { min, max }

  const length = channels[0].length
  for (let x = 0; x < width; x++) {
    const from = Math.floor(startSample + x * samplesPerPixel)
    const to = Math.min(length, Math.max(from + 1, Math.floor(startSample + (x + 1) * samplesPerPixel)))
    if (from >= length || to <= 0) continue

    let lo = 1
    let hi = -1
    for (const data of channels) {
      for (let i = Math.max(0, from); i < to; i++) {
        const v = data[i]
        if (v < lo) lo = v
        if (v > hi) hi = v
      }
    }
    min[x] = lo
    max[x] = hi
  }
  return { min, max }
}
