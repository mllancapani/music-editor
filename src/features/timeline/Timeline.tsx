import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { audioEngine } from '../../core/audio/AudioEngine'
import { useAnimationFrame } from '../../lib/useAnimationFrame'
import { DEFAULT_TRACK_HEIGHT, TAIL_SECONDS, useProjectStore } from '../../state/projectStore'
import { TrackHeader } from '../mixer/TrackHeader'
import { drawClips } from './drawWaveform'
import './Timeline.css'

const CLIP_BAR_HEIGHT = 18

/**
 * Virtualized timeline: the scroll container holds a spacer as wide as the
 * whole song, while a viewport-sized canvas stays pinned and only redraws
 * the visible window. This keeps memory flat at any zoom level.
 */
export function Timeline() {
  const tracks = useProjectStore((s) => s.tracks)
  const pxPerSec = useProjectStore((s) => s.pxPerSec)
  const isPlaying = useProjectStore((s) => s.isPlaying)
  const setZoom = useProjectStore((s) => s.setZoom)
  const seek = useProjectStore((s) => s.seek)
  const selection = useProjectStore((s) => s.selection)
  const setSelection = useProjectStore((s) => s.setSelection)
  const moveClip = useProjectStore((s) => s.moveClip)
  const beginGesture = useProjectStore((s) => s.beginGesture)
  const duration = useProjectStore((s) => s.duration())
  const hasTracks = tracks.length > 0
  const trackHeights = useProjectStore((s) => s.trackHeights)
  const setTrackHeight = useProjectStore((s) => s.setTrackHeight)
  const heights = tracks.map((t) => trackHeights[t.id] ?? DEFAULT_TRACK_HEIGHT)
  const tops = heights.map((_, i) => heights.slice(0, i).reduce((a, b) => a + b, 0))
  const heightsKey = heights.join()

  const scrollRef = useRef<HTMLDivElement>(null)
  const headersRef = useRef<HTMLDivElement>(null)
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

  useEffect(() => {
    const dpr = window.devicePixelRatio || 1
    tracks.forEach((track, i) => {
      const canvas = canvasRefs.current[i]
      if (!canvas || viewWidth === 0) return
      canvas.width = Math.floor(viewWidth * dpr)
      const height = useProjectStore.getState().trackHeights[track.id] ?? DEFAULT_TRACK_HEIGHT
      canvas.height = Math.floor(height * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      drawClips(ctx, track.clips, { startTime: scrollLeft / pxPerSec, pxPerSec, width: viewWidth, height }, dpr)
    })
  }, [tracks, pxPerSec, scrollLeft, viewWidth, heightsKey])

  const updatePlayhead = useCallback(() => {
    const el = scrollRef.current
    const head = playheadRef.current
    if (!el || !head) return
    const x = audioEngine.currentTime * pxPerSec
    head.style.transform = `translateX(${x}px)`
    // The waveform stays put while the playhead is visible; with "follow" on,
    // the view turns the page only once the playhead leaves the screen.
    const visible = x >= el.scrollLeft && x <= el.scrollLeft + el.clientWidth
    if (audioEngine.isPlaying && !visible && useProjectStore.getState().followPlayhead) {
      el.scrollLeft = x - 20
    }
  }, [pxPerSec])

  useAnimationFrame(updatePlayhead, isPlaying)
  useEffect(() => audioEngine.subscribe(updatePlayhead), [updatePlayhead])
  useEffect(updatePlayhead, [updatePlayhead, tracks])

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

  const timeAt = (clientX: number): number => {
    const el = scrollRef.current!
    const x = clientX - el.getBoundingClientRect().left + el.scrollLeft
    return Math.max(0, Math.min(duration + TAIL_SECONDS, x / pxPerSec))
  }

  /**
   * Click = move playhead (and pick the target track for paste).
   * Drag = select a region. Shift+click = extend the current selection.
   */
  const onLaneMouseDown = (e: React.MouseEvent, trackId: string) => {
    if (e.button !== 0) return
    e.preventDefault()
    const startX = e.clientX
    const prev = useProjectStore.getState().selection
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

    if (e.shiftKey) setSelection({ trackId, start: anchor, end: t })

    const onMove = (ev: MouseEvent) => {
      if (!dragging && Math.abs(ev.clientX - startX) < 3) return
      dragging = true
      setSelection({ trackId, start: anchor, end: timeAt(ev.clientX) })
    }
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      if (dragging) return
      const t = timeAt(ev.clientX)
      setSelection({ trackId, start: t, end: t })
      seek(t)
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

  /** Drag the border under a track to resize it. */
  const onResizeMouseDown = (e: React.MouseEvent, trackId: string, startHeight: number) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const startY = e.clientY
    const onMove = (ev: MouseEvent) => setTrackHeight(trackId, startHeight + ev.clientY - startY)
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.classList.remove('resizing-rows')
    }
    document.body.classList.add('resizing-rows')
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const resizeHandle = (trackId: string, i: number) => (
    <div
      key={`resize-${trackId}`}
      className="row-resize"
      style={{ top: tops[i] + heights[i] - 3 }}
      title="Arrastra para cambiar el alto de la pista"
      onMouseDown={(e) => onResizeMouseDown(e, trackId, heights[i])}
      onDoubleClick={() => setTrackHeight(trackId, DEFAULT_TRACK_HEIGHT)}
    />
  )

  if (!hasTracks) {
    return <div className="timeline-empty">Importa o arrastra uno o más MP3, o crea una pista vacía</div>
  }

  const contentWidth = Math.max(viewWidth, Math.ceil((duration + TAIL_SECONDS) * pxPerSec))

  return (
    <div className="timeline">
      <div ref={headersRef} className="track-headers">
        <div className="track-headers-inner">
          {tracks.map((t, i) => (
            <TrackHeader key={t.id} track={t} height={heights[i]} />
          ))}
          {tracks.map((t, i) => resizeHandle(t.id, i))}
        </div>
      </div>
      <div
        ref={scrollRef}
        className="timeline-scroll"
        onScroll={(e) => {
          setScrollLeft(e.currentTarget.scrollLeft)
          if (headersRef.current) headersRef.current.scrollTop = e.currentTarget.scrollTop
        }}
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
              onMouseDown={(e) => onLaneMouseDown(e, t.id)}
            />
          ))}
          {selection &&
            selection.start !== selection.end &&
            (() => {
              const i = tracks.findIndex((t) => t.id === selection.trackId)
              if (i < 0) return null
              const start = Math.min(selection.start, selection.end)
              const end = Math.max(selection.start, selection.end)
              return (
                <div
                  className="selection"
                  style={{
                    left: start * pxPerSec,
                    width: Math.max(1, (end - start) * pxPerSec),
                    top: tops[i],
                    height: heights[i],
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
          {tracks.map((t, i) => resizeHandle(t.id, i))}
          <div ref={playheadRef} className="playhead" />
        </div>
      </div>
    </div>
  )
}
