import { create } from 'zustand'
import { audioEngine, projectDuration } from '../core/audio/AudioEngine'
import { createId, type Track } from '../core/model/types'

export const MIN_ZOOM = 1 // px per second
export const MAX_ZOOM = 2000
const ZOOM_STEP = 1.5

interface ProjectState {
  tracks: Track[]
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
}

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

export const useProjectStore = create<ProjectState>((set, get) => ({
  tracks: [],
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
      // Step 1 works on a single track; step 3 will append instead.
      set({ tracks: [track], loading: false })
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
}))

// Mirror engine transport state into the store for the UI.
audioEngine.subscribe(() => useProjectStore.setState({ isPlaying: audioEngine.isPlaying }))
