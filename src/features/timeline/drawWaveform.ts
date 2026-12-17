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
const BAND_BORDER = '#4a5568'
const LABEL_COLOR = '#a0aec0'

/** Channels drawn for a track: 2 bands (L/R) if any clip is stereo, else 1. */
export function laneChannels(clips: Clip[]): number {
  return clips.some((c) => c.buffer.numberOfChannels > 1) ? 2 : 1
}

/**
 * Draws the visible portion of each clip on a track lane. Stereo audio gets
 * two bands, L on top and R below; mono audio fills the whole lane.
 */
export function drawClips(ctx: CanvasRenderingContext2D, clips: Clip[], vp: Viewport, dpr: number): void {
  const w = Math.floor(vp.width * dpr)
  const h = Math.floor(vp.height * dpr)
  ctx.clearRect(0, 0, w, h)
  const bands = laneChannels(clips)
  const bandH = h / bands

  for (let b = 0; b < bands; b++) {
    const mid = bandH * b + bandH / 2
    ctx.fillStyle = CENTER_COLOR
    ctx.fillRect(0, Math.floor(mid), w, 1)
    if (b > 0) {
      ctx.fillStyle = BAND_BORDER
      ctx.fillRect(0, Math.floor(bandH * b), w, Math.max(1, dpr))
    }
  }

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

    const samplesPerPixel = buffer.sampleRate / pxPerSec
    const startSample = (x0 - clipX) * samplesPerPixel
    const all = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))

    for (let b = 0; b < bands; b++) {
      // A mono clip on a stereo lane shows the same signal in both bands.
      const channels = bands === 1 ? all : [all[Math.min(b, all.length - 1)]]
      const half = bandH / 2
      const mid = bandH * b + half

      // Zoomed past one sample per pixel: draw the actual sample curve.
      if (samplesPerPixel < 1) {
        drawSamples(ctx, channels, clipX, x0, x1, samplesPerPixel, mid, half, dpr)
        continue
      }

      ctx.fillStyle = WAVE_COLOR
      const { min, max } = computePeaks(channels, startSample, samplesPerPixel, x1 - x0)
      for (let i = 0; i < x1 - x0; i++) {
        const top = mid - max[i] * half
        const bottom = mid - min[i] * half
        ctx.fillRect(x0 + i, top, 1, Math.max(1, bottom - top))
      }
    }
  }

  if (bands === 2) {
    ctx.fillStyle = LABEL_COLOR
    ctx.font = `${11 * dpr}px sans-serif`
    ctx.fillText('L', 6 * dpr, 32 * dpr)
    ctx.fillText('R', 6 * dpr, bandH + 14 * dpr)
  }
}

function drawSamples(
  ctx: CanvasRenderingContext2D,
  channels: Float32Array[],
  clipX: number,
  x0: number,
  x1: number,
  samplesPerPixel: number,
  mid: number,
  half: number,
  dpr: number,
): void {
  const first = Math.max(0, Math.floor((x0 - clipX) * samplesPerPixel))
  const last = Math.min(channels[0].length - 1, Math.ceil((x1 - clipX) * samplesPerPixel))
  const pxPerSample = 1 / samplesPerPixel
  const valueAt = (i: number) => {
    let v = 0
    for (const ch of channels) v += ch[i]
    return v / channels.length
  }

  ctx.strokeStyle = WAVE_COLOR
  ctx.fillStyle = WAVE_COLOR
  ctx.lineWidth = Math.max(1, dpr)
  ctx.beginPath()
  for (let i = first; i <= last; i++) {
    const x = clipX + i * pxPerSample
    const y = mid - valueAt(i) * half
    if (i === first) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()

  // Sample points once they are far enough apart to tell apart.
  if (pxPerSample >= 6 * dpr) {
    const r = 1.5 * dpr
    for (let i = first; i <= last; i++) {
      ctx.fillRect(clipX + i * pxPerSample - r, mid - valueAt(i) * half - r, r * 2, r * 2)
    }
  }
}
