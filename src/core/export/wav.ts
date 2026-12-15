import { pcmLength, type Pcm } from '../edit/pcm'

export type WavBitDepth = 16 | 24

/** Encodes interleaved little-endian PCM in a RIFF/WAVE container. */
export function encodeWav(pcm: Pcm, bitDepth: WavBitDepth = 16): Uint8Array {
  const channels = pcm.channels.length
  const frames = pcmLength(pcm)
  const bytesPerSample = bitDepth / 8
  const blockAlign = channels * bytesPerSample
  const dataSize = frames * blockAlign
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  const ascii = (offset: number, s: string) => [...s].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
  ascii(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, channels, true)
  view.setUint32(24, pcm.sampleRate, true)
  view.setUint32(28, pcm.sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, bitDepth, true)
  ascii(36, 'data')
  view.setUint32(40, dataSize, true)

  const max = 2 ** (bitDepth - 1)
  let offset = 44
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const v = Math.max(-1, Math.min(1, pcm.channels[c][i]))
      const int = Math.round(v < 0 ? v * max : v * (max - 1))
      if (bitDepth === 16) {
        view.setInt16(offset, int, true)
      } else {
        view.setUint8(offset, int & 0xff)
        view.setUint8(offset + 1, (int >> 8) & 0xff)
        view.setUint8(offset + 2, (int >> 16) & 0xff)
      }
      offset += bytesPerSample
    }
  }
  return new Uint8Array(buffer)
}
