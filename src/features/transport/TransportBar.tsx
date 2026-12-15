import { useRef, useState } from 'react'
import { audioEngine } from '../../core/audio/AudioEngine'
import { formatTime } from '../../lib/format'
import { useAnimationFrame } from '../../lib/useAnimationFrame'
import { useProjectStore } from '../../state/projectStore'
import './TransportBar.css'

export function TransportBar() {
  const { isPlaying, loading, tracks, pxPerSec, importFile, togglePlay, stop, zoomIn, zoomOut } = useProjectStore()
  const duration = useProjectStore((s) => s.duration())
  const inputRef = useRef<HTMLInputElement>(null)
  const [time, setTime] = useState(0)
  const hasAudio = tracks.length > 0

  useAnimationFrame(() => setTime(audioEngine.currentTime), true)

  return (
    <header className="transport">
      <input
        ref={inputRef}
        type="file"
        accept="audio/*,.mp3"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void importFile(file)
          e.target.value = ''
        }}
      />
      <button onClick={() => inputRef.current?.click()} disabled={loading}>
        {loading ? 'Cargando…' : 'Abrir'}
      </button>
      <div className="group">
        <button onClick={togglePlay} disabled={!hasAudio} title="Espacio">
          {isPlaying ? 'Pausa' : 'Reproducir'}
        </button>
        <button onClick={stop} disabled={!hasAudio}>
          Detener
        </button>
      </div>
      <span className="time">
        {formatTime(time)} / {formatTime(duration)}
      </span>
      <div className="group">
        <button onClick={zoomOut} disabled={!hasAudio} title="Ctrl + rueda">
          −
        </button>
        <span className="zoom">{Math.round(pxPerSec)} px/s</span>
        <button onClick={zoomIn} disabled={!hasAudio} title="Ctrl + rueda">
          +
        </button>
      </div>
    </header>
  )
}
