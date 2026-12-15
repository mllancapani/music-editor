import { create } from 'zustand'
import { audioEngine, projectDuration } from '../core/audio/AudioEngine'
import { fade, insert, remove, replace, slice } from '../core/edit/ops'
import { fromAudioBuffer, type Pcm } from '../core/edit/pcm'
import {
  clipAt,
  editClipAt,
  normalizeSelection,
  selectionLength,
  toClipRange,
  type Selection,
} from '../core/edit/trackEdit'
import { History } from '../core/history/History'
import { createId, type Track } from '../core/model/types'

export const MIN_ZOOM = 1 // px per second
export const MAX_ZOOM = 2000
const ZOOM_STEP = 1.5

interface ProjectState {
  tracks: Track[]
  selection: Selection | null
  clipboard: Pcm | null
  canUndo: boolean
  canRedo: boolean
  /** Horizontal zoom in pixels per second of audio. */
  pxPerSec: number
  isPlaying: boolean
  loading: boolean
  error: string | null

  importFile: (file: File) => Promise<void>
  togglePlay: () => void
  stop: () => void
  seek: (time: number) => void
  setZoom: (pxPerSec: number) => void
  zoomIn: () => void
  zoomOut: () => void
  duration: () => number

  setSelection: (selection: Selection | null) => void
  copy: () => void
  cut: () => void
  deleteSelection: () => void
  paste: () => void
  fadeIn: () => void
  fadeOut: () => void
  undo: () => void
  redo: () => void
}

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))
const history = new History<Track[]>()

export const useProjectStore = create<ProjectState>((set, get) => {
  /** Commits a new track list as one undoable step and keeps playback in sync. */
  const commit = (tracks: Track[] | null, patch: Partial<ProjectState> = {}, playhead?: number) => {
    if (!tracks) return
    history.push(get().tracks)
    set({ tracks, canUndo: history.canUndo, canRedo: history.canRedo, error: null, ...patch })
    audioEngine.seek(playhead ?? Math.min(audioEngine.currentTime, projectDuration(tracks)), tracks)
  }

  /** Selection normalized, or null if it is empty. */
  const activeSelection = (): Selection | null => {
    const sel = get().selection
    return sel && selectionLength(sel) > 0 ? normalizeSelection(sel) : null
  }

  const applyToSelection = (fn: (pcm: Pcm, range: ReturnType<typeof toClipRange>) => Pcm) => {
    const sel = activeSelection()
    if (!sel) return
    commit(editClipAt(get().tracks, sel.trackId, sel.start, (pcm, clip) => fn(pcm, toClipRange(clip, sel.start, sel.end))))
  }

  const copySelection = (): boolean => {
    const sel = activeSelection()
    const track = sel && get().tracks.find((t) => t.id === sel.trackId)
    const clip = sel && track && clipAt(track, sel.start)
    if (!sel || !clip) return false
    set({ clipboard: slice(fromAudioBuffer(clip.buffer), toClipRange(clip, sel.start, sel.end)) })
    return true
  }

  const restore = (tracks: Track[] | undefined) => {
    if (!tracks) return
    set({ tracks, selection: null, canUndo: history.canUndo, canRedo: history.canRedo })
    audioEngine.seek(Math.min(audioEngine.currentTime, projectDuration(tracks)), tracks)
  }

  return {
    tracks: [],
    selection: null,
    clipboard: null,
    canUndo: false,
    canRedo: false,
    pxPerSec: 50,
    isPlaying: false,
    loading: false,
    error: null,

    importFile: async (file) => {
      set({ loading: true, error: null })
      try {
        const buffer = await audioEngine.decode(await file.arrayBuffer())
        const name = file.name.replace(/\.[^.]+$/, '')
        const track: Track = {
          id: createId(),
          name,
          gain: 1,
          muted: false,
          clips: [{ id: createId(), name, buffer, startTime: 0 }],
        }
        audioEngine.stop()
        history.clear()
        // Single track until step 3 (multitrack) appends instead.
        set({ tracks: [track], selection: null, loading: false, canUndo: false, canRedo: false })
      } catch (e) {
        set({ loading: false, error: `No se pudo abrir "${file.name}": ${(e as Error).message}` })
      }
    },

    togglePlay: () => {
      if (audioEngine.isPlaying) audioEngine.pause()
      else void audioEngine.play(get().tracks)
    },
    stop: () => audioEngine.stop(),
    seek: (time) => audioEngine.seek(time, get().tracks),

    setZoom: (pxPerSec) => set({ pxPerSec: clampZoom(pxPerSec) }),
    zoomIn: () => set((s) => ({ pxPerSec: clampZoom(s.pxPerSec * ZOOM_STEP) })),
    zoomOut: () => set((s) => ({ pxPerSec: clampZoom(s.pxPerSec / ZOOM_STEP) })),
    duration: () => projectDuration(get().tracks),

    setSelection: (selection) => set({ selection }),

    copy: () => {
      copySelection()
    },

    cut: () => {
      const sel = activeSelection()
      if (!sel || !copySelection()) return
      applyToSelection(remove)
      set({ selection: null })
      audioEngine.seek(sel.start, get().tracks)
    },

    deleteSelection: () => {
      const sel = activeSelection()
      if (!sel) return
      applyToSelection(remove)
      set({ selection: null })
      audioEngine.seek(sel.start, get().tracks)
    },

    /** Replaces the selection, or inserts at the playhead on the selected (or first) track. */
    paste: () => {
      const { clipboard, tracks, selection } = get()
      if (!clipboard || tracks.length === 0) return
      const sel = activeSelection()
      if (sel) {
        applyToSelection((pcm, range) => replace(pcm, range, clipboard))
        const end = sel.start + clipboard.channels[0].length / clipboard.sampleRate
        set({ selection: { trackId: sel.trackId, start: sel.start, end } })
        return
      }
      const trackId = selection?.trackId ?? tracks[0].id
      const at = audioEngine.currentTime
      const next = editClipAt(tracks, trackId, at, (pcm, clip) => insert(pcm, toClipRange(clip, at, at).start, clipboard))
      const end = at + clipboard.channels[0].length / clipboard.sampleRate
      commit(next, { selection: { trackId, start: at, end } }, at)
    },

    fadeIn: () => applyToSelection((pcm, range) => fade(pcm, range, 'in')),
    fadeOut: () => applyToSelection((pcm, range) => fade(pcm, range, 'out')),

    undo: () => restore(history.undo(get().tracks)),
    redo: () => restore(history.redo(get().tracks)),
  }
})

// Mirror engine transport state into the store for the UI.
audioEngine.subscribe(() => useProjectStore.setState({ isPlaying: audioEngine.isPlaying }))
