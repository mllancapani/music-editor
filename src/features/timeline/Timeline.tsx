import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { audioEngine } from '../../core/audio/AudioEngine'
import { useAnimationFrame } from '../../lib/useAnimationFrame'
import { TAIL_SECONDS, useProjectStore } from '../../state/projectStore'
import { drawClips, laneChannels } from './drawWaveform'
import './Timeline.css'

const CLIP_BAR_HEIGHT = 18
/** Share of a channel band, at its outer edge, that selects that channel alone. */
const CHANNEL_ZONE = 0.25

/**
 * Full-screen waveform of the file chosen in the side panel.
 *
 * Virtualized timeline: the scroll container holds a spacer as wide as the
 * whole song, while a viewport-sized canvas stays pinned and only redraws
 * the visible window. This keeps memory flat at any zoom level.
 */
export function Timeline() {
  const allTracks = useProjectStore((s) => s.tracks)
  const activeTrackId = useProjectStore((s) => s.activeTrackId)
  const tracks = useMemo(() => allTracks.filter((t) => t.id === activeTrackId), [allTracks, activeTrackId])
  const pxPerSec = useProjectStore((s) => s.pxPerSec)
  const isPlaying = useProjectStore((s) => s.isPlaying)
  const setZoom = useProjectStore((s) => s.setZoom)
  const selection = useProjectStore((s) => s.selection)
  const setSelection = useProjectStore((s) => s.setSelection)
  const setMarker = useProjectStore((s) => s.setMarker)
  const marker = useProjectStore((s) => s.marker)
  const moveClip = useProjectStore((s) => s.moveClip)
  const beginGesture = useProjectStore((s) => s.beginGesture)
  const duration = useProjectStore((s) => s.duration())
  const hasTracks = tracks.length > 0
  const [viewHeight, setViewHeight] = useState(0)
  const heights = tracks.map(() => viewHeight)
  const tops = heights.map(() => 0)

  const scrollRef = useRef<HTMLDivElement>(null)
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([])
  const playheadRef = useRef<HTMLDivElement>(null)
  const pendingAnchor = useRef<{ time: number; x: number } | null>(null)
  const [viewWidth, setViewWidth] = useState(0)
  const [scrollLeft, setScrollLeft] = useState(0)

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      setViewWidth(el.clientWidth)
      setViewHeight(el.clientHeight)
      useProjectStore.getState().setViewWidth(el.clientWidth)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasTracks])

  // Keep a point fixed while zooming: the mouse position for Ctrl+wheel,
  // otherwise the playhead if it is on screen, else the view centre.
  const prevZoom = useRef(pxPerSec)
  useLayoutEffect(() => {
    const el = scrollRef.current
    const prev = prevZoom.current
    prevZoom.current = pxPerSec
    if (!el || prev === pxPerSec) return
    let anchor = pendingAnchor.current
    pendingAnchor.current = null
    if (!anchor) {
      const headX = audioEngine.currentTime * prev - el.scrollLeft
      const x = headX >= 0 && headX <= el.clientWidth ? headX : el.clientWidth / 2
      anchor = { time: (el.scrollLeft + x) / prev, x }
    }
    el.scrollLeft = anchor.time * pxPerSec - anchor.x
    setScrollLeft(el.scrollLeft)
  }, [pxPerSec])

  // Switching files restores where that file was scrolled to.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollLeft = useProjectStore.getState().scrollLeft
    setScrollLeft(el.scrollLeft)
    prevZoom.current = useProjectStore.getState().pxPerSec
  }, [activeTrackId, viewWidth])

  useEffect(() => {
    const dpr = window.devicePixelRatio || 1
    tracks.forEach((track, i) => {
      const canvas = canvasRefs.current[i]
      if (!canvas || viewWidth === 0) return
      canvas.width = Math.floor(viewWidth * dpr)
      const height = viewHeight
      canvas.height = Math.floor(height * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      drawClips(ctx, track.clips, { startTime: scrollLeft / pxPerSec, pxPerSec, width: viewWidth, height }, dpr)
    })
  }, [tracks, pxPerSec, scrollLeft, viewWidth, viewHeight])

  const updatePlayhead = useCallback(() => {
    const el = scrollRef.current
    const head = playheadRef.current
    if (!el || !head) return
    const x = audioEngine.currentTime * pxPerSec
    head.style.transform = `translateX(${x}px)`
    // While playing, the playhead walks to the centre of the view; from then
    // on the waveform scrolls left under it so it stays centred.
    const centre = el.scrollLeft + el.clientWidth / 2
    if (audioEngine.isPlaying && x > centre) el.scrollLeft = x - el.clientWidth / 2
  }, [pxPerSec])

  useAnimationFrame(updatePlayhead, isPlaying)
  useEffect(() => audioEngine.subscribe(updatePlayhead), [updatePlayhead])
  useEffect(updatePlayhead, [updatePlayhead, allTracks, activeTrackId])

  // Native listener: React's onWheel is passive and cannot preventDefault.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const { pxPerSec: current } = useProjectStore.getState()
      const x = e.clientX - el.getBoundingClientRect().left
      pendingAnchor.current = { time: (el.scrollLeft + x) / current, x }
      setZoom(current * Math.exp(-e.deltaY * 0.002))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [setZoom, hasTracks])

  const onScroll = (el: HTMLDivElement) => {
    setScrollLeft(el.scrollLeft)
    useProjectStore.getState().setScrollLeft(el.scrollLeft)
  }

  const timeAt = (clientX: number): number => {
    const el = scrollRef.current!
    const x = clientX - el.getBoundingClientRect().left + el.scrollLeft
    return Math.max(0, Math.min(duration + TAIL_SECONDS, x / pxPerSec))
  }

  /**
   * Click = move playhead (and pick the target track for paste).
   * Drag = select a region. Shift+click = extend the current selection.
   */
  /**
   * Stereo: starting a drag in the top quarter of L selects only L, in the
   * bottom quarter of R only R; anywhere else selects both.
   */
  const channelAt = (e: React.MouseEvent, channels: number): number | undefined => {
    if (channels < 2) return undefined
    const rect = e.currentTarget.getBoundingClientRect()
    const y = (e.clientY - rect.top) / rect.height
    if (y < CHANNEL_ZONE / 2) return 0
    if (y > 1 - CHANNEL_ZONE / 2) return 1
    return undefined
  }

  const onLaneMouseDown = (e: React.MouseEvent, trackId: string, channels: number) => {
    if (e.button !== 0) return
    e.preventDefault()
    const startX = e.clientX
    const prev = useProjectStore.getState().selection
    // Shift keeps the channel of the selection it extends.
    const channel = e.shiftKey && prev?.trackId === trackId ? prev.channel : channelAt(e, channels)
    const t = timeAt(e.clientX)
    // Shift extends the edge closest to the click: right of the selection's
    // middle moves the right edge, left of it moves the left edge.
    let anchor = t
    if (e.shiftKey && prev?.trackId === trackId) {
      const lo = Math.min(prev.start, prev.end)
      const hi = Math.max(prev.start, prev.end)
      anchor = t >= (lo + hi) / 2 ? lo : hi
    }
    let dragging = e.shiftKey

    if (e.shiftKey) setSelection({ trackId, start: anchor, end: t, channel })

    const onMove = (ev: MouseEvent) => {
      if (!dragging && Math.abs(ev.clientX - startX) < 3) return
      dragging = true
      setSelection({ trackId, start: anchor, end: timeAt(ev.clientX), channel })
    }
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      if (dragging) return
      const t = timeAt(ev.clientX)
      setSelection({ trackId, start: t, end: t })
      setMarker(t)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const onClipMouseDown = (e: React.MouseEvent, trackId: string, clipId: string, origin: number) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    beginGesture()
    const startX = e.clientX
    const at = (ev: MouseEvent) => origin + (ev.clientX - startX) / pxPerSec
    const onMove = (ev: MouseEvent) => moveClip(trackId, clipId, at(ev))
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      moveClip(trackId, clipId, at(ev), true)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  if (!hasTracks) {
    return (
      <div className="timeline-empty">
        {allTracks.length ? 'Elige un archivo en el panel izquierdo' : 'Importa o arrastra uno o más MP3, o crea una pista vacía'}
      </div>
    )
  }

  const contentWidth = Math.max(viewWidth, Math.ceil((duration + TAIL_SECONDS) * pxPerSec))

  return (
    <div className="timeline">
      <div
        ref={scrollRef}
        className="timeline-scroll"
        onScroll={(e) => onScroll(e.currentTarget)}
      >
        <div className="timeline-content" style={{ width: contentWidth }}>
          {tracks.map((t, i) => (
            <canvas
              key={t.id}
              ref={(c) => {
                canvasRefs.current[i] = c
              }}
              className="track-lane"
              style={{ width: viewWidth, height: heights[i] }}
              onMouseDown={(e) => onLaneMouseDown(e, t.id, laneChannels(t.clips))}
              onMouseMove={(e) => {
                const ch = channelAt(e, laneChannels(t.clips))
                e.currentTarget.title = ch === 0 ? 'Solo canal L' : ch === 1 ? 'Solo canal R' : ''
              }}
            />
          ))}
          {selection &&
            selection.start !== selection.end &&
            (() => {
              const i = tracks.findIndex((t) => t.id === selection.trackId)
              if (i < 0) return null
              const start = Math.min(selection.start, selection.end)
              const end = Math.max(selection.start, selection.end)
              // A single-channel selection covers only that channel's band.
              const stereo = laneChannels(tracks[i].clips) === 2 && selection.channel !== undefined
              const bandH = heights[i] / 2
              return (
                <div
                  className="selection"
                  style={{
                    left: start * pxPerSec,
                    width: Math.max(1, (end - start) * pxPerSec),
                    top: tops[i] + (stereo ? selection.channel! * bandH : 0),
                    height: stereo ? bandH : heights[i],
                  }}
                />
              )
            })()}
          {tracks.flatMap((t, i) =>
            t.clips.map((c) => (
              <div
                key={c.id}
                className="clip-bar"
                title="Arrastra para mover el clip"
                style={{
                  left: c.startTime * pxPerSec,
                  width: Math.max(4, c.buffer.duration * pxPerSec),
                  top: tops[i],
                  height: CLIP_BAR_HEIGHT,
                }}
                onMouseDown={(e) => onClipMouseDown(e, t.id, c.id, c.startTime)}
              >
                {c.name}
              </div>
            )),
          )}
          {marker !== null && <div className="marker" style={{ transform: `translateX(${marker * pxPerSec}px)` }} />}
          <div ref={playheadRef} className="playhead" />
        </div>
      </div>
    </div>
  )
}
