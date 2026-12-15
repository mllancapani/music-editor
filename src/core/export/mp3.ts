import { Mp3Encoder } from '@breezystack/lamejs'
import { pcmLength, type Pcm } from '../edit/pcm'
import { toInt16 } from './pcmUtils'

export type Mp3Bitrate = 128 | 192 | 256 | 320

export const MP3_SAMPLE_RATES = [32000, 44100, 48000]

/** One MPEG-1 Layer III frame. */
const FRAME = 1152

/** Encodes to MP3 (LAME). Stereo or mono; extra channels are dropped. */
export function encodeMp3(pcm: Pcm, kbps: Mp3Bitrate, onProgress?: (ratio: number) => void): Uint8Array {
  if (!MP3_SAMPLE_RATES.includes(pcm.sampleRate)) {
    throw new Error(`MP3 no soporta ${pcm.sampleRate} Hz`)
  }
  const stereo = pcm.channels.length > 1
  const left = toInt16(pcm.channels[0])
  const right = stereo ? toInt16(pcm.channels[1]) : undefined
  const encoder = new Mp3Encoder(stereo ? 2 : 1, pcm.sampleRate, kbps)
  const chunks: Uint8Array[] = []
  const total = pcmLength(pcm)

  const step = FRAME * 64
  for (let i = 0; i < total; i += step) {
    const l = left.subarray(i, i + step)
    const out = right ? encoder.encodeBuffer(l, right.subarray(i, i + step)) : encoder.encodeBuffer(l)
    if (out.length) chunks.push(out.slice())
    onProgress?.(Math.min(1, (i + step) / total))
  }
  const tail = encoder.flush()
  if (tail.length) chunks.push(tail.slice())

  const size = chunks.reduce((n, c) => n + c.length, 0)
  const result = new Uint8Array(size)
  let offset = 0
  for (const c of chunks) {
    result.set(c, offset)
    offset += c.length
  }
  return result
}
