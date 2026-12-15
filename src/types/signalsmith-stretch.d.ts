declare module 'signalsmith-stretch' {
  export interface StretchSchedule {
    /** Context time at which this segment takes effect. */
    outputTime?: number
    output?: number
    active?: boolean
    input?: number
    rate?: number
    semitones?: number
    tonalityHz?: number
    formantSemitones?: number
    formantCompensation?: boolean
  }

  export interface StretchNode extends AudioWorkletNode {
    inputTime: number
    start(when?: number, offset?: number, duration?: number, rate?: number, semitones?: number): Promise<void>
    stop(when?: number): Promise<void>
    schedule(obj: StretchSchedule): Promise<void>
    addBuffers(buffers: Float32Array[]): Promise<number>
    dropBuffers(toSeconds?: number): Promise<{ start: number; end: number }>
    latency(): Promise<number>
  }

  export default function SignalsmithStretch(ctx: BaseAudioContext, options?: AudioWorkletNodeOptions): Promise<StretchNode>
}
