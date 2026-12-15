import SignalsmithStretch, { type StretchNode } from 'signalsmith-stretch'

/**
 * Pitch shifting without tempo change (Signalsmith Stretch, WASM AudioWorklet).
 *
 * One node per clip buffer. Buffers are immutable, so a node, with its PCM
 * already copied into the worklet, is reused across plays and seeks. Nodes for
 * buffers no longer in the project are released by `prune`.
 */
export class PitchShifter {
  private readonly ctx: AudioContext
  private readonly nodes = new Map<AudioBuffer, Promise<StretchNode>>()

  constructor(ctx: AudioContext) {
    this.ctx = ctx
  }

  nodeFor(buffer: AudioBuffer): Promise<StretchNode> {
    let node = this.nodes.get(buffer)
    if (!node) {
      node = this.create(buffer)
      this.nodes.set(buffer, node)
    }
    return node
  }

  private async create(buffer: AudioBuffer): Promise<StretchNode> {
    const node = await SignalsmithStretch(this.ctx)
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).slice())
    await node.addBuffers(channels)
    return node
  }

  /**
   * Schedules playback of `offset`.. of the buffer at context time `when`.
   * Note: the library's `start(when, offset, duration)` drops a future start
   * when it schedules the stop, so we schedule explicitly and let the node
   * output silence past the end of its buffer.
   */
  static play(node: StretchNode, when: number, offset: number, semitones: number): void {
    void node.schedule({ outputTime: when, active: true, input: offset, rate: 1, semitones })
  }

  stopAll(): void {
    for (const node of this.nodes.values()) {
      void node.then((n) => {
        void n.stop()
        n.disconnect()
      })
    }
  }

  /** Releases nodes whose buffer is not in `keep`. */
  prune(keep: Set<AudioBuffer>): void {
    for (const [buffer, node] of this.nodes) {
      if (keep.has(buffer)) continue
      this.nodes.delete(buffer)
      void node.then((n) => {
        void n.dropBuffers()
        n.disconnect()
      })
    }
  }
}
