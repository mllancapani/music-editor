import { describe, expect, it } from 'vitest'
import { History } from './History'

describe('History', () => {
  it('undoes and redoes in order', () => {
    const h = new History<number>()
    h.push(1)
    h.push(2)
    expect(h.undo(3)).toBe(2)
    expect(h.undo(2)).toBe(1)
    expect(h.canUndo).toBe(false)
    expect(h.redo(1)).toBe(2)
    expect(h.redo(2)).toBe(3)
    expect(h.canRedo).toBe(false)
  })

  it('a new edit clears the redo stack', () => {
    const h = new History<number>()
    h.push(1)
    h.undo(2)
    h.push(1)
    expect(h.canRedo).toBe(false)
  })

  it('drops the oldest entries past the limit', () => {
    const h = new History<number>(2)
    h.push(1)
    h.push(2)
    h.push(3)
    expect(h.undo(4)).toBe(3)
    expect(h.undo(3)).toBe(2)
    expect(h.undo(2)).toBeUndefined()
  })
})
