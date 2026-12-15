/**
 * Snapshot-based undo/redo. Edit ops are immutable, so a snapshot is just a
 * reference to the previous state: untouched clips share their buffers and
 * memory grows only with the audio that actually changed.
 */
export class History<T> {
  private past: T[] = []
  private future: T[] = []

  private readonly limit: number

  constructor(limit = 100) {
    this.limit = limit
  }

  get canUndo(): boolean {
    return this.past.length > 0
  }

  get canRedo(): boolean {
    return this.future.length > 0
  }

  /** Records `current` before it is replaced by a new state. */
  push(current: T): void {
    this.past.push(current)
    if (this.past.length > this.limit) this.past.shift()
    this.future = []
  }

  undo(current: T): T | undefined {
    const prev = this.past.pop()
    if (prev !== undefined) this.future.push(current)
    return prev
  }

  redo(current: T): T | undefined {
    const next = this.future.pop()
    if (next !== undefined) this.past.push(current)
    return next
  }

  clear(): void {
    this.past = []
    this.future = []
  }
}
