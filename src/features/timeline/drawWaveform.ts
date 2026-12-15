import { computePeaks } from '../../core/audio/peaks'
import type { Clip } from '../../core/model/types'

export interface Viewport {
  /** Timeline time (s) at the left edge of the canvas. */
  startTime: number
  pxPerSec: number
  width: number
  height: number
}

const WAVE_COLOR = '#4fd1c5'
const CENTER_COLOR = '#2d3748'
const CLIP_BG = 'rgba(79, 209, 197, 0.07)'

/** Draws the visible portion of each clip on a track lane. */
export function drawClips(ctx: CanvasRenderingContext2D, clips: Clip[], vp: Viewport, dpr: number): void {
  const w = Math.floor(vp.width * dpr)
  const h = Math.floor(vp.height * dpr)
  ctx.clearRect(0, 0, w, h)
  const mid = h / 2

  ctx.fillStyle = CENTER_COLOR
  ctx.fillRect(0, Math.floor(mid), w, 1)
  ctx.fillStyle = WAVE_COLOR

  const pxPerSec = vp.pxPerSec * dpr
  for (const clip of clips) {
    const { buffer } = clip
    const clipX = (clip.startTime - vp.startTime) * pxPerSec
    const clipW = buffer.duration * pxPerSec
    const x0 = Math.max(0, Math.floor(clipX))
    const x1 = Math.min(w, Math.ceil(clipX + clipW))
    if (x1 <= x0) continue

    ctx.fillStyle = CLIP_BG
    ctx.fillRect(x0, 0, x1 - x0, h)
    ctx.fillStyle = WAVE_COLOR

    const samplesPerPixel = buffer.sampleRate / pxPerSec
    const startSample = (x0 - clipX) * samplesPerPixel
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
    const { min, max } = computePeaks(channels, startSample, samplesPerPixel, x1 - x0)

    for (let i = 0; i < x1 - x0; i++) {
      const top = mid - max[i] * mid
      const bottom = mid - min[i] * mid
      ctx.fillRect(x0 + i, top, 1, Math.max(1, bottom - top))
    }
  }
}
