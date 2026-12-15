import { renderMix } from '../audio/renderMix'
import { fromAudioBuffer, type Pcm } from '../edit/pcm'
import type { Track } from '../model/types'
import type { Mp3Bitrate } from './mp3'
import type { Mp3WorkerResponse } from './mp3.worker'
import { normalize } from './pcmUtils'
import { encodeWav, type WavBitDepth } from './wav'

export type ExportFormat = { kind: 'wav'; bitDepth: WavBitDepth } | { kind: 'mp3'; kbps: Mp3Bitrate }

export interface ExportOptions {
  format: ExportFormat
  normalize: boolean
  onProgress?: (stage: 'render' | 'encode', ratio: number) => void
}

function encodeMp3InWorker(pcm: Pcm, kbps: Mp3Bitrate, onProgress: (r: number) => void): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./mp3.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<Mp3WorkerResponse>) => {
      const msg = e.data
      if (msg.type === 'progress') return onProgress(msg.ratio)
      worker.terminate()
      if (msg.type === 'done') resolve(msg.bytes)
      else reject(new Error(msg.message))
    }
    worker.onerror = (e) => {
      worker.terminate()
      reject(new Error(e.message))
    }
    worker.postMessage({ pcm, kbps })
  })
}

/** Renders the project and encodes it to the chosen format. */
export async function exportMix(tracks: Track[], opts: ExportOptions): Promise<Uint8Array> {
  const progress = opts.onProgress ?? (() => {})
  const rendered = await renderMix(tracks, { onProgress: (r) => progress('render', r) })
  let pcm = fromAudioBuffer(rendered)
  if (opts.normalize) pcm = normalize(pcm, -1)

  if (opts.format.kind === 'wav') {
    const bytes = encodeWav(pcm, opts.format.bitDepth)
    progress('encode', 1)
    return bytes
  }
  return encodeMp3InWorker(pcm, opts.format.kbps, (r) => progress('encode', r))
}
