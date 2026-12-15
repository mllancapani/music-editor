/// <reference lib="webworker" />
import type { Pcm } from '../edit/pcm'
import { encodeMp3, type Mp3Bitrate } from './mp3'

export type Mp3WorkerRequest = { pcm: Pcm; kbps: Mp3Bitrate }
export type Mp3WorkerResponse =
  | { type: 'progress'; ratio: number }
  | { type: 'done'; bytes: Uint8Array }
  | { type: 'error'; message: string }

// MP3 encoding is CPU-bound; running it here keeps the UI responsive.
self.onmessage = (e: MessageEvent<Mp3WorkerRequest>) => {
  const post = (msg: Mp3WorkerResponse, transfer: Transferable[] = []) => self.postMessage(msg, { transfer })
  try {
    const bytes = encodeMp3(e.data.pcm, e.data.kbps, (ratio) => post({ type: 'progress', ratio }))
    post({ type: 'done', bytes }, [bytes.buffer])
  } catch (err) {
    post({ type: 'error', message: (err as Error).message })
  }
}
