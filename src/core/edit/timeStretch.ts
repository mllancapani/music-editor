import SignalsmithStretch from 'signalsmith-stretch'
import { fromAudioBuffer, type Pcm } from './pcm'

/**
 * - `speed`: like speeding up a record; duration and pitch change together.
 * - `tempo`: duration changes, pitch is preserved (time-stretch).
 */
export type StretchMode = 'speed' | 'tempo'

export const MIN_RATIO = 0.25
export const MAX_RATIO = 4

/**
 * Renders `[start, end)` seconds of `buffer` so that it lasts `newDuration`
 * seconds. The whole buffer is fed to the processor so the audio around the
 * range gives it context, which avoids clicks and smearing at the edges.
 */
export async function stretchRange(
  buffer: AudioBuffer,
  start: number,
  end: number,
  newDuration: number,
  mode: StretchMode,
): Promise<Pcm> {
  const rate = (end - start) / newDuration
  if (!(rate >= MIN_RATIO && rate <= MAX_RATIO)) {
    throw new Error(`El cambio debe estar entre ${MIN_RATIO}x y ${MAX_RATIO}x de la duración original`)
  }
  const sr = buffer.sampleRate
  const length = Math.max(1, Math.round(newDuration * sr))
  const ctx = new OfflineAudioContext(buffer.numberOfChannels, length, sr)

  if (mode === 'speed') {
    // Browser resampler: band-limited, good quality.
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = rate
    src.connect(ctx.destination)
    src.start(0, start)
  } else {
    const node = await SignalsmithStretch(ctx, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [buffer.numberOfChannels],
    })
    await node.addBuffers(Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).slice()))
    node.connect(ctx.destination)
    await node.schedule({ outputTime: 0, active: true, input: start, rate, semitones: 0 })
  }
  return fromAudioBuffer(await ctx.startRendering())
}
