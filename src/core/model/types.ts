/** Identifier shared by every entity in the project model. */
export type Id = string

/**
 * A piece of audio placed on a track. `buffer` holds the decoded PCM data;
 * `startTime` is the clip position on the timeline in seconds. Multiple clips
 * per track (step 3) and non-destructive offsets will build on this shape.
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
  gain: number
  muted: boolean
}

export const createId = (): Id => crypto.randomUUID()
