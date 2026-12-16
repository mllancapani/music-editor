import { useRef, useState } from 'react'
import { audioEngine } from '../../core/audio/AudioEngine'
import { formatTime } from '../../lib/format'
import { useAnimationFrame } from '../../lib/useAnimationFrame'
import { ExportDialog } from '../export/ExportDialog'
import { useProjectStore } from '../../state/projectStore'
import './TransportBar.css'

export function TransportBar() {
  const { isPlaying, isLooping, loading, tracks, pxPerSec, importFile, togglePlay, toggleLoop, stop, zoomIn, zoomOut } =
    useProjectStore()
  const hasSelection = useProjectStore((s) => !!s.selection && s.selection.start !== s.selection.end)
  const duration = useProjectStore((s) => s.duration())
  const inputRef = useRef<HTMLInputElement>(null)
  const [time, setTime] = useState(0)
  const [exporting, setExporting] = useState(false)
  const hasAudio = tracks.length > 0

  useAnimationFrame(() => setTime(audioEngine.currentTime), true)

  return (
    <header className="transport">
      <input
        ref={inputRef}
        type="file"
        accept="audio/*,.mp3"
        multiple
        hidden
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          for (const file of files) await importFile(file)
        }}
      />
      <button onClick={() => inputRef.current?.click()} disabled={loading}>
        {loading ? 'Cargando…' : 'Añadir pista'}
      </button>
      <button onClick={() => setExporting(true)} disabled={!hasAudio}>
        Exportar
      </button>
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
      <div className="group">
        <button onClick={togglePlay} disabled={!hasAudio} title="Espacio">
          {isPlaying ? 'Pausa' : 'Reproducir'}
        </button>
        <button onClick={stop} disabled={!hasAudio}>
          Detener
        </button>
        <button
          className={isLooping ? 'active' : ''}
          onClick={toggleLoop}
          disabled={!hasAudio || (!hasSelection && !isLooping)}
          title="Repite la selección hasta detenerla (botón o Espacio)"
        >
          Loop
        </button>
      </div>
      <span className="time">
        {formatTime(time)} / {formatTime(duration)}
      </span>
      <div className="group">
        <button onClick={zoomOut} disabled={!hasAudio} title="Ctrl + rueda">
          −
        </button>
        <span className="zoom">{pxPerSec >= 10_000 ? `${(pxPerSec / 1000).toFixed(0)}k` : Math.round(pxPerSec)} px/s</span>
        <button onClick={zoomIn} disabled={!hasAudio} title="Ctrl + rueda">
          +
        </button>
      </div>
    </header>
  )
}
