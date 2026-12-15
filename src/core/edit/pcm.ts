/**
 * Plain PCM container used by the editing core. Unlike AudioBuffer it can be
 * created anywhere (tests, workers, a future Rust bridge), so all edit logic
 * stays free of Web Audio.
 */
export interface Pcm {
  sampleRate: number
  channels: Float32Array[]
}

export const pcmLength = (pcm: Pcm): number => pcm.channels[0]?.length ?? 0
export const pcmDuration = (pcm: Pcm): number => pcmLength(pcm) / pcm.sampleRate

export function fromAudioBuffer(buffer: AudioBuffer): Pcm {
  return {
    sampleRate: buffer.sampleRate,
    channels: Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)),
  }
}

export function toAudioBuffer(pcm: Pcm): AudioBuffer {
  const buffer = new AudioBuffer({
    length: Math.max(1, pcmLength(pcm)),
    numberOfChannels: pcm.channels.length,
    sampleRate: pcm.sampleRate,
  })
  pcm.channels.forEach((data, i) => buffer.copyToChannel(data as Float32Array<ArrayBuffer>, i))
  return buffer
}
