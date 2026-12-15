import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { audioEngine } from '../../core/audio/AudioEngine'
import { useAnimationFrame } from '../../lib/useAnimationFrame'
import { useProjectStore } from '../../state/projectStore'
import { drawClips } from './drawWaveform'
import './Timeline.css'

const TRACK_HEIGHT = 160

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
  const duration = useProjectStore((s) => s.duration())
  const hasTracks = tracks.length > 0

  const scrollRef = useRef<HTMLDivElement>(null)
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([])
  const playheadRef = useRef<HTMLDivElement>(null)
  const pendingAnchor = useRef<{ time: number; x: number } | null>(null)
  const [viewWidth, setViewWidth] = useState(0)
  const [scrollLeft, setScrollLeft] = useState(0)

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setViewWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasTracks])

  // Keep the time under the cursor fixed after a wheel zoom.
  useLayoutEffect(() => {
    const el = scrollRef.current
    const anchor = pendingAnchor.current
    if (!el || !anchor) return
    pendingAnchor.current = null
    el.scrollLeft = anchor.time * pxPerSec - anchor.x
    setScrollLeft(el.scrollLeft)
  }, [pxPerSec])

  useEffect(() => {
    const dpr = window.devicePixelRatio || 1
    tracks.forEach((track, i) => {
      const canvas = canvasRefs.current[i]
      if (!canvas || viewWidth === 0) return
      canvas.width = Math.floor(viewWidth * dpr)
      canvas.height = Math.floor(TRACK_HEIGHT * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      drawClips(ctx, track.clips, { startTime: scrollLeft / pxPerSec, pxPerSec, width: viewWidth, height: TRACK_HEIGHT }, dpr)
    })
  }, [tracks, pxPerSec, scrollLeft, viewWidth])

  const updatePlayhead = useCallback(() => {
    const el = scrollRef.current
    const head = playheadRef.current
    if (!el || !head) return
    const x = audioEngine.currentTime * pxPerSec
    head.style.transform = `translateX(${x}px)`
    // Follow the playhead while playing.
    if (audioEngine.isPlaying && (x > el.scrollLeft + el.clientWidth || x < el.scrollLeft)) {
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

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollRef.current
    if (!el) return
    const x = e.clientX - el.getBoundingClientRect().left + el.scrollLeft
    seek(Math.min(duration, x / pxPerSec))
  }

  if (!hasTracks) {
    return <div className="timeline-empty">Abre o arrastra un archivo MP3 para empezar</div>
  }

  const contentWidth = Math.max(viewWidth, Math.ceil(duration * pxPerSec))

  return (
    <div className="timeline">
      <div className="track-headers">
        {tracks.map((t) => (
          <div key={t.id} className="track-header" style={{ height: TRACK_HEIGHT }} title={t.name}>
            {t.name}
          </div>
        ))}
      </div>
      <div
        ref={scrollRef}
        className="timeline-scroll"
        onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
        onClick={onClick}
      >
        <div className="timeline-content" style={{ width: contentWidth }}>
          {tracks.map((t, i) => (
            <canvas
              key={t.id}
              ref={(c) => {
                canvasRefs.current[i] = c
              }}
              className="track-lane"
              style={{ width: viewWidth, height: TRACK_HEIGHT }}
            />
          ))}
          <div ref={playheadRef} className="playhead" />
        </div>
      </div>
    </div>
  )
}
