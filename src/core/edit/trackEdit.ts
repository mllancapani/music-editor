import type { Clip, Track } from '../model/types'
import { fromAudioBuffer, pcmDuration, toAudioBuffer, type Pcm } from './pcm'
import type { Range } from './ops'

/** A time range on one track, in timeline seconds. */
export interface Selection {
  trackId: string
  start: number
  end: number
  /** Only this channel (0 = L, 1 = R); undefined means every channel. */
  channel?: number
}

export const selectionLength = (s: Selection | null): number => (s ? Math.abs(s.end - s.start) : 0)

/** The channel a selection is limited to, if the clip really has more than one. */
export function selectedChannel(s: Selection, clip: Clip): number | undefined {
  return clip.buffer.numberOfChannels > 1 ? s.channel : undefined
}

export function normalizeSelection(s: Selection): Selection {
  return { ...s, start: Math.min(s.start, s.end), end: Math.max(s.start, s.end) }
}

/** Finds the clip under `time` on a track (end-inclusive so edits at the tail work). */
export function clipAt(track: Track, time: number): Clip | undefined {
  return track.clips.find((c) => time >= c.startTime && time <= c.startTime + c.buffer.duration)
}

/** Converts a timeline range to a frame range local to `clip`. */
export function toClipRange(clip: Clip, start: number, end: number): Range {
  const sr = clip.buffer.sampleRate
  return { start: (start - clip.startTime) * sr, end: (end - clip.startTime) * sr }
}

/**
 * Applies a PCM transform to the clip under `time` and returns the new track
 * list, or null when there is no clip there. Clips after the edited one on the
 * same track are shifted by the length change, so the timeline stays gap-free.
 */
export function editClipAt(
  tracks: Track[],
  trackId: string,
  time: number,
  transform: (pcm: Pcm, clip: Clip) => Pcm,
): Track[] | null {
  const track = tracks.find((t) => t.id === trackId)
  const clip = track && clipAt(track, time)
  if (!track || !clip) return null

  const result = transform(fromAudioBuffer(clip.buffer), clip)
  const delta = pcmDuration(result) - clip.buffer.duration
  const edited: Clip = { ...clip, buffer: toAudioBuffer(result) }

  return tracks.map((t) =>
    t !== track
      ? t
      : {
          ...t,
          clips: t.clips.map((c) => {
            if (c === clip) return edited
            if (c.startTime > clip.startTime) return { ...c, startTime: c.startTime + delta }
            return c
          }),
        },
  )
}
