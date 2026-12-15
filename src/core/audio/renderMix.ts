import SignalsmithStretch from 'signalsmith-stretch'
import { isAudible, type Track } from '../model/types'
import { projectDuration } from './AudioEngine'
import { PitchShifter } from './PitchShifter'

export interface RenderOptions {
  /** Defaults to the clips' own sample rate (all clips share the decode rate). */
  sampleRate?: number
  onProgress?: (ratio: number) => void
}

/**
 * Renders the mix faster than real time with an OfflineAudioContext, using
 * the same rules as live playback: track gain, mute/solo and pitch.
 */
export async function renderMix(tracks: Track[], { sampleRate, onProgress }: RenderOptions = {}): Promise<AudioBuffer> {
  const duration = projectDuration(tracks)
  if (duration === 0) throw new Error('No hay audio para exportar')
  const sr = sampleRate ?? tracks.flatMap((t) => t.clips)[0].buffer.sampleRate
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * sr), sr)

  for (const track of tracks) {
    if (!isAudible(track, tracks) || track.gain === 0) continue
    const gain = ctx.createGain()
    gain.gain.value = track.gain
    gain.connect(ctx.destination)

    for (const clip of track.clips) {
      if (track.pitch !== 0) {
        const node = await SignalsmithStretch(ctx)
        await node.addBuffers(
          Array.from({ length: clip.buffer.numberOfChannels }, (_, i) => clip.buffer.getChannelData(i).slice()),
        )
        node.connect(gain)
        PitchShifter.play(node, clip.startTime, 0, track.pitch)
      } else {
        const src = ctx.createBufferSource()
        src.buffer = clip.buffer
        src.connect(gain)
        src.start(clip.startTime)
      }
    }
  }

  // Suspend at intervals only to report progress.
  if (onProgress) {
    const steps = 20
    for (let i = 1; i < steps; i++) {
      const t = (duration * i) / steps
      void ctx.suspend(t).then(() => {
        onProgress(i / steps)
        void ctx.resume()
      })
    }
  }
  const result = await ctx.startRendering()
  onProgress?.(1)
  return result
}
