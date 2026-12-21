import { create } from 'zustand'
import { audioEngine, projectDuration } from '../core/audio/AudioEngine'
import { channelOf, fade, insert, mixInto, onChannel, remove, replace, silence, slice } from '../core/edit/ops'
import { fromAudioBuffer, pcmDuration, toAudioBuffer, type Pcm } from '../core/edit/pcm'
import {
  clipAt,
  editClipAt,
  normalizeSelection,
  selectedChannel,
  selectionLength,
  toClipRange,
  type Selection,
} from '../core/edit/trackEdit'
import { stretchRange, type StretchMode } from '../core/edit/timeStretch'
import { History } from '../core/history/History'
import { createId, createTrack, type Id, type Track } from '../core/model/types'

export const MIN_ZOOM = 1 // px per second
const DEFAULT_ZOOM = 50
const ZOOM_STEP = 1.5
/** Empty room after the last clip so clips can be dragged further right. */
export const TAIL_SECONDS = 30
/** Browsers cap element width (~33M px in Chromium); stay well below it. */
const MAX_CONTENT_PX = 16_000_000
/** Deepest zoom shows 4 px per audio sample. */
const PX_PER_SAMPLE = 4

/** Deepest zoom allowed for the current project (px per second). */
export function maxZoomFor(tracks: Track[]): number {
  const clips = tracks.flatMap((t) => t.clips)
  const sampleRate = clips[0]?.buffer.sampleRate ?? 48000
  const duration = projectDuration(tracks) + TAIL_SECONDS
  return Math.max(2000, Math.min(sampleRate * PX_PER_SAMPLE, MAX_CONTENT_PX / duration))
}

interface ProjectState {
  tracks: Track[]
  /** The file shown full-screen; only it is played, zoomed and exported. */
  activeTrackId: Id | null
  /** Zoom, scroll, selection and playhead remembered per file. */
  viewStates: Record<Id, ViewState>
  /** Horizontal scroll of the waveform in px (reported by the timeline). */
  scrollLeft: number
  selection: Selection | null
  /** Red mark set by clicking the wave; Space (with no selection) starts from it. */
  marker: number | null
  clipboard: Pcm | null
  canUndo: boolean
  canRedo: boolean
  /** Horizontal zoom in pixels per second of audio. */
  pxPerSec: number
  /** Width of the visible waveform area in px (set by the timeline). */
  viewWidth: number
  isPlaying: boolean
  isLooping: boolean
  loading: boolean
  error: string | null

  importFile: (file: File) => Promise<void>
  togglePlay: () => void
  /** Adds a track with no audio; paste into it to fill it. */
  addEmptyTrack: () => void
  /** Loops the selection until stopped (this button or Space). */
  toggleLoop: () => void
  stop: () => void
  seek: (time: number) => void
  setZoom: (pxPerSec: number) => void
  setViewWidth: (width: number) => void
  zoomIn: () => void
  zoomOut: () => void
  duration: () => number

  setSelection: (selection: Selection | null) => void
  /** Click on the wave: sets the mark; when stopped, also moves the playhead there. */
  setMarker: (time: number) => void
  copy: () => void
  cut: () => void
  deleteSelection: () => void
  paste: () => void
  /** Ctrl+Shift+V: mixes the clipboard over the audio at the selection start or playhead. */
  pasteMix: () => void
  fadeIn: () => void
  fadeOut: () => void
  undo: () => void
  redo: () => void

  /** Records an undo point before a continuous gesture (clip drag). */
  beginGesture: () => void
  /**
   * Updates mixer fields. Consecutive changes to the same track field within a
   * second (a fader being dragged) collapse into a single undo step.
   */
  updateTrack: (id: Id, patch: Partial<Pick<Track, 'name' | 'gain' | 'muted' | 'solo' | 'pitch'>>) => void
  removeTrack: (id: Id) => void
  moveClip: (trackId: Id, clipId: Id, startTime: number, final?: boolean) => void
  selectTrack: (id: Id) => void
  /** Reorders the file list. */
  moveTrack: (from: number, to: number) => void
  setScrollLeft: (px: number) => void
  /**
   * Re-renders the selection to last `newDuration` seconds. Audio after it
   * moves to close (or open) the gap.
   */
  changeSelectionDuration: (newDuration: number, mode: StretchMode) => Promise<void>
}

export interface ViewState {
  pxPerSec: number
  scrollLeft: number
  selection: Selection | null
  playhead: number
  marker: number | null
}



/** Space with a selection plays only the selected range. */
const PLAY_SELECTION_ONLY = true

/** Undo snapshots keep the selection too, so undo puts it back where it was. */
interface Snapshot {
  tracks: Track[]
  selection: Selection | null
}
const history = new History<Snapshot>()
let lastMix = { key: '', time: 0 }
let fitPending = false

export const useProjectStore = create<ProjectState>((set, get) => {
  /** Only the file open in the view is heard, zoomed and exported. */
  const visible = (tracks: Track[] = get().tracks): Track[] => tracks.filter((t) => t.id === get().activeTrackId)

  /** Zoom out stops when the whole file fills the visible width. */
  const minZoom = () => {
    const duration = projectDuration(visible())
    const width = get().viewWidth
    if (duration === 0) return DEFAULT_ZOOM // empty track: nothing to fit
    return width > 0 ? Math.max(MIN_ZOOM, width / duration) : MIN_ZOOM
  }
  const clampZoom = (z: number) => Math.min(maxZoomFor(visible()), Math.max(minZoom(), z))

  /** Commits a new track list as one undoable step and keeps playback in sync. */
  const commit = (tracks: Track[] | null, patch: Partial<ProjectState> = {}, playhead?: number) => {
    if (!tracks) return
    history.push(snapshot())
    set({ tracks, canUndo: history.canUndo, canRedo: history.canRedo, error: null, ...patch })
    const vis = visible()
    audioEngine.seek(playhead ?? Math.min(audioEngine.currentTime, projectDuration(vis)), vis)
    audioEngine.release(tracks)
  }

  /** Selection normalized, or null if it is empty. */
  const activeSelection = (): Selection | null => {
    const sel = get().selection
    return sel && selectionLength(sel) > 0 ? normalizeSelection(sel) : null
  }

  /** Applies a length-preserving op to the selection, on its channel only if one was picked. */
  const applyToSelection = (fn: (pcm: Pcm, range: ReturnType<typeof toClipRange>) => Pcm) => {
    const sel = activeSelection()
    if (!sel) return
    commit(
      editClipAt(get().tracks, sel.trackId, sel.start, (pcm, clip) =>
        onChannel(pcm, selectedChannel(sel, clip), (p) => fn(p, toClipRange(clip, sel.start, sel.end))),
      ),
    )
  }

  /** Erases the selection: removes it on both channels, or silences a single channel. */
  const eraseSelection = () => {
    const sel = activeSelection()
    if (!sel) return
    commit(
      editClipAt(get().tracks, sel.trackId, sel.start, (pcm, clip) => {
        const range = toClipRange(clip, sel.start, sel.end)
        const ch = selectedChannel(sel, clip)
        return ch === undefined ? remove(pcm, range) : onChannel(pcm, ch, (p) => silence(p, range))
      }),
    )
    // A single channel keeps its length, so the selection stays where it is.
    if (sel.channel === undefined) set({ selection: null })
    audioEngine.seek(sel.start, visible())
  }

  const copySelection = (): boolean => {
    const sel = activeSelection()
    const track = sel && get().tracks.find((t) => t.id === sel.trackId)
    const clip = sel && track && clipAt(track, sel.start)
    if (!sel || !clip) return false
    const ch = selectedChannel(sel, clip)
    const pcm = fromAudioBuffer(clip.buffer)
    set({ clipboard: slice(ch === undefined ? pcm : channelOf(pcm, ch), toClipRange(clip, sel.start, sel.end)) })
    return true
  }

  const saveView = () => {
    const { activeTrackId: id, pxPerSec, scrollLeft, selection, marker } = get()
    if (!id) return
    set((s) => ({
      viewStates: { ...s.viewStates, [id]: { pxPerSec, scrollLeft, selection, marker, playhead: audioEngine.currentTime } },
    }))
  }

  const restoreView = (id: Id) => {
    const v = get().viewStates[id]
    // First visit fits the whole file; saved zoom is re-clamped to this file.
    set({ pxPerSec: clampZoom(v?.pxPerSec ?? minZoom()), scrollLeft: v?.scrollLeft ?? 0, selection: v?.selection ?? null, marker: v?.marker ?? null })
    audioEngine.seek(v?.playhead ?? 0, visible())
  }

  const snapshot = (): Snapshot => ({ tracks: get().tracks, selection: get().selection })

  const restore = (snap: Snapshot | undefined) => {
    if (!snap) return
    const { tracks, selection } = snap
    lastMix = { key: '', time: 0 }
    const active = get().activeTrackId
    const activeTrackId = tracks.some((t) => t.id === active) ? active : (selection?.trackId ?? tracks[0]?.id ?? null)
    set({ tracks, selection, activeTrackId, canUndo: history.canUndo, canRedo: history.canRedo })
    const vis = visible()
    audioEngine.seek(Math.min(audioEngine.currentTime, projectDuration(vis)), vis)
    audioEngine.release(tracks)
  }

  /** Replaces one track without recording history (used during gestures). */
  const setTrack = (id: Id, fn: (t: Track) => Track): Track[] => {
    const tracks = get().tracks.map((t) => (t.id === id ? fn(t) : t))
    set({ tracks })
    return tracks
  }

  return {
    tracks: [],
    activeTrackId: null,
    viewStates: {},
    scrollLeft: 0,
    selection: null,
    marker: null,
    clipboard: null,
    canUndo: false,
    canRedo: false,
    pxPerSec: 50,
    viewWidth: 0,
    isPlaying: false,
    isLooping: false,
    loading: false,
    error: null,

    importFile: async (file) => {
      set({ loading: true, error: null })
      try {
        const buffer = await audioEngine.decode(await file.arrayBuffer())
        const name = file.name.replace(/\.[^.]+$/, '')
        const track = createTrack(name, [{ id: createId(), name, buffer, startTime: 0 }])
        set({ loading: false })
        saveView()
        commit([...get().tracks, track], { activeTrackId: track.id, selection: null, marker: null, scrollLeft: 0 }, 0)
        // A newly opened file starts zoomed to fit the whole waveform. Before
        // the view has been measured, the fit happens on the first measure.
        if (get().viewWidth > 0) set({ pxPerSec: minZoom() })
        else fitPending = true
      } catch (e) {
        set({ loading: false, error: `No se pudo abrir "${file.name}": ${(e as Error).message}` })
      }
    },

    /**
     * Playing: pauses. Stopped: a selection plays from its start; otherwise
     * playback starts at the red mark, or resumes where it paused if there is none.
     */
    togglePlay: () => {
      if (audioEngine.isPlaying) return audioEngine.pause()
      const { tracks, marker } = get()
      const sel = activeSelection()
      if (!sel) {
        if (marker !== null) audioEngine.seek(marker, visible(tracks))
        return void audioEngine.play(visible(tracks))
      }
      const end = PLAY_SELECTION_ONLY ? sel.end : projectDuration(visible(tracks))
      void audioEngine.play(visible(tracks), { start: sel.start, end })
    },
    addEmptyTrack: () => {
      const track = createTrack(`Pista ${get().tracks.length + 1}`)
      saveView()
      commit([...get().tracks, track], { activeTrackId: track.id, selection: null, marker: null, scrollLeft: 0, pxPerSec: DEFAULT_ZOOM }, 0)
    },

    toggleLoop: () => {
      if (audioEngine.isPlaying) return audioEngine.pause()
      const sel = activeSelection()
      if (!sel) return
      void audioEngine.play(visible(), { start: sel.start, end: sel.end, loop: true })
    },
    stop: () => audioEngine.stop(),
    seek: (time) => audioEngine.seek(time, visible()),

    setZoom: (pxPerSec) => set({ pxPerSec: clampZoom(pxPerSec) }),
    setViewWidth: (viewWidth) => {
      set({ viewWidth })
      if (fitPending && viewWidth > 0) {
        fitPending = false
        set({ pxPerSec: minZoom() })
      }
    },
    zoomIn: () => set((s) => ({ pxPerSec: clampZoom(s.pxPerSec * ZOOM_STEP) })),
    zoomOut: () => set((s) => ({ pxPerSec: clampZoom(s.pxPerSec / ZOOM_STEP) })),
    duration: () => projectDuration(visible()),

    setSelection: (selection) => set({ selection }),
    setMarker: (time) => {
      set({ marker: time })
      // While playing the music keeps going; the mark only matters for the next play.
      if (!audioEngine.isPlaying) audioEngine.seek(time, visible())
    },

    copy: () => {
      copySelection()
    },

    cut: () => {
      if (copySelection()) eraseSelection()
    },

    deleteSelection: eraseSelection,

    /** Replaces the selection, or inserts at the playhead on the selected (or first) track. */
    paste: () => {
      const { clipboard, tracks } = get()
      if (!clipboard || tracks.length === 0) return
      const sel = activeSelection()
      if (sel) {
        // Pasting always goes to both channels (a mono clip is copied to each).
        commit(
          editClipAt(tracks, sel.trackId, sel.start, (pcm, clip) =>
            replace(pcm, toClipRange(clip, sel.start, sel.end), clipboard),
          ),
        )
        const end = sel.start + clipboard.channels[0].length / clipboard.sampleRate
        set({ selection: { trackId: sel.trackId, start: sel.start, end } })
        return
      }
      const trackId = get().activeTrackId ?? tracks[0].id
      const at = audioEngine.currentTime
      const end = at + pcmDuration(clipboard)
      const track = tracks.find((t) => t.id === trackId)!
      // Inside a clip: splice into it. On empty space: drop a new clip there.
      const next = clipAt(track, at)
        ? editClipAt(tracks, trackId, at, (pcm, clip) => insert(pcm, toClipRange(clip, at, at).start, clipboard))
        : tracks.map((t) =>
            t.id !== trackId
              ? t
              : { ...t, clips: [...t.clips, { id: createId(), name: 'Clip', buffer: toAudioBuffer(clipboard), startTime: at }] },
          )
      commit(next, { selection: { trackId, start: at, end } }, at)
    },

    pasteMix: () => {
      const { clipboard, tracks } = get()
      if (!clipboard || tracks.length === 0) return
      const sel = activeSelection()
      const trackId = get().activeTrackId ?? tracks[0].id
      const at = sel ? sel.start : audioEngine.currentTime
      const track = tracks.find((t) => t.id === trackId)!
      const end = at + pcmDuration(clipboard)
      const next = clipAt(track, at)
        ? editClipAt(tracks, trackId, at, (pcm, clip) => mixInto(pcm, toClipRange(clip, at, at).start, clipboard))
        : tracks.map((t) =>
            t.id !== trackId
              ? t
              : { ...t, clips: [...t.clips, { id: createId(), name: 'Clip', buffer: toAudioBuffer(clipboard), startTime: at }] },
          )
      commit(next, { selection: { trackId, start: at, end } }, at)
    },

    fadeIn: () => applyToSelection((pcm, range) => fade(pcm, range, 'in')),
    fadeOut: () => applyToSelection((pcm, range) => fade(pcm, range, 'out')),

    undo: () => restore(history.undo(snapshot())),
    redo: () => restore(history.redo(snapshot())),

    beginGesture: () => {
      lastMix = { key: '', time: 0 }
      history.push(snapshot())
      set({ canUndo: history.canUndo, canRedo: history.canRedo })
    },

    updateTrack: (id, patch) => {
      const before = get().tracks.find((t) => t.id === id)
      if (!before) return
      const key = `${id}:${Object.keys(patch).sort().join()}`
      const now = performance.now()
      if (key !== lastMix.key || now - lastMix.time > 1000) get().beginGesture()
      lastMix = { key, time: now }
      const tracks = setTrack(id, (t) => ({ ...t, ...patch }))
      audioEngine.updateMix(visible(tracks), patch.pitch !== undefined && patch.pitch !== before.pitch)
    },

    removeTrack: (id) => {
      const { tracks, activeTrackId } = get()
      const i = tracks.findIndex((t) => t.id === id)
      const rest = tracks.filter((t) => t.id !== id)
      if (activeTrackId !== id) return commit(rest)
      const next = rest[Math.min(i, rest.length - 1)]
      audioEngine.stop()
      commit(rest, { activeTrackId: next?.id ?? null, selection: null }, 0)
      if (next) restoreView(next.id)
    },

    changeSelectionDuration: async (newDuration, mode) => {
      const sel = activeSelection()
      const track = sel && get().tracks.find((t) => t.id === sel.trackId)
      const clip = sel && track && clipAt(track, sel.start)
      if (!sel || !clip || selectedChannel(sel, clip) !== undefined) return
      // Clamp the selection to the clip it starts in.
      const start = sel.start - clip.startTime
      const end = Math.min(sel.end, clip.startTime + clip.buffer.duration) - clip.startTime
      const stretched = await stretchRange(clip.buffer, start, end, newDuration, mode)
      const next = editClipAt(get().tracks, sel.trackId, sel.start, (pcm, c) =>
        replace(pcm, toClipRange(c, sel.start, clip.startTime + end), stretched),
      )
      commit(next, { selection: { trackId: sel.trackId, start: sel.start, end: sel.start + pcmDuration(stretched) } })
    },

    selectTrack: (id) => {
      if (id === get().activeTrackId || !get().tracks.some((t) => t.id === id)) return
      saveView()
      audioEngine.stop()
      set({ activeTrackId: id })
      restoreView(id)
    },

    moveTrack: (from, to) => {
      const tracks = [...get().tracks]
      if (from === to || !tracks[from] || !tracks[to]) return
      const [t] = tracks.splice(from, 1)
      tracks.splice(to, 0, t)
      history.push(snapshot())
      set({ tracks, canUndo: history.canUndo, canRedo: history.canRedo })
    },

    setScrollLeft: (scrollLeft) => set({ scrollLeft }),

    /** Moves a clip without recording; call beginGesture when the drag starts. */
    moveClip: (trackId, clipId, startTime, final = false) => {
      const clip = get().tracks.find((t) => t.id === trackId)?.clips.find((c) => c.id === clipId)
      if (!clip) return
      const newStart = Math.max(0, startTime)
      const delta = newStart - clip.startTime
      const tracks = setTrack(trackId, (t) => ({
        ...t,
        clips: t.clips.map((c) => (c.id === clipId ? { ...c, startTime: newStart } : c)),
      }))
      // A selection on this clip travels with it, so it keeps covering the same audio.
      const sel = get().selection
      const clipEnd = clip.startTime + clip.buffer.duration
      if (sel && sel.trackId === trackId && Math.max(sel.start, sel.end) >= clip.startTime && Math.min(sel.start, sel.end) <= clipEnd) {
        set({ selection: { ...sel, start: sel.start + delta, end: sel.end + delta } })
      }
      // Rescheduling on every mouse move would stutter; resync once on drop.
      if (final && audioEngine.isPlaying) audioEngine.seek(audioEngine.currentTime, visible(tracks))
    },
  }
})

// Mirror engine transport state into the store for the UI.
audioEngine.subscribe(() =>
  useProjectStore.setState({ isPlaying: audioEngine.isPlaying, isLooping: audioEngine.isLooping }),
)

// Dev-only handle for debugging in the browser console.
if (import.meta.env.DEV) (window as unknown as { __store: typeof useProjectStore }).__store = useProjectStore
