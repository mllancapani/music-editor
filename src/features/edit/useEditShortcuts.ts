import { useEffect } from 'react'
import { useProjectStore } from '../../state/projectStore'

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable)

/** Global keyboard shortcuts for transport and editing. */
export function useEditShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const s = useProjectStore.getState()
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()

      const actions: Record<string, (() => void) | undefined> = {
        ' ': !mod ? s.togglePlay : undefined,
        delete: s.deleteSelection,
        backspace: s.deleteSelection,
        escape: () => s.setSelection(null),
        x: mod ? s.cut : undefined,
        c: mod ? s.copy : undefined,
        v: mod ? (e.shiftKey ? s.pasteMix : s.paste) : undefined,
        z: mod ? (e.shiftKey ? s.redo : s.undo) : undefined,
        y: mod ? s.redo : undefined,
      }
      const action = actions[key]
      if (!action) return
      e.preventDefault()
      action()
    }
    // A focused button would also "click" on Space keyup; Space belongs to playback.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ' && !isTyping(e.target)) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])
}
