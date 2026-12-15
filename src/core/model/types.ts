/** Identifier shared by every entity in the project model. */
export type Id = string

/**
 * A piece of audio placed on a track. `buffer` holds the decoded PCM data and
 * is never mutated (edits create a new buffer); `startTime` is the clip
 * position on the timeline in seconds.
 */
export interface Clip {
  id: Id
  name: string
  buffer: AudioBuffer
  startTime: number
}

export interface Track {
  id: Id
  name: string
  clips: Clip[]
  /** Linear gain, 1 = unity. */
  gain: number
  muted: boolean
  solo: boolean
  /** Pitch shift in semitones, applied in real time without changing tempo. */
  pitch: number
}

export const createId = (): Id => crypto.randomUUID()

export function createTrack(name: string, clips: Clip[] = []): Track {
  return { id: createId(), name, clips, gain: 1, muted: false, solo: false, pitch: 0 }
}

/** Whether a track is heard, taking solo on other tracks into account. */
export function isAudible(track: Track, all: Track[]): boolean {
  if (track.muted) return false
  return all.some((t) => t.solo) ? track.solo : true
}
