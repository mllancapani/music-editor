import { useRef, useState } from 'react'
import { audioEngine } from '../../core/audio/AudioEngine'
import { formatTime } from '../../lib/format'
import { useAnimationFrame } from '../../lib/useAnimationFrame'
import { useProjectStore } from '../../state/projectStore'
import { ExportDialog } from '../export/ExportDialog'
import { ToolGroup } from './ToolGroup'
import './TransportBar.css'

/** Top row: file actions, transport, position and zoom. */
export function TransportBar() {
  const { isPlaying, isLooping, loading, tracks, pxPerSec, followPlayhead } = useProjectStore()
  const { importFile, addEmptyTrack, togglePlay, toggleLoop, toggleFollow, stop, zoomIn, zoomOut } = useProjectStore()
  const hasSelection = useProjectStore((s) => !!s.selection && s.selection.start !== s.selection.end)
  const duration = useProjectStore((s) => s.duration())
  const inputRef = useRef<HTMLInputElement>(null)
  const [time, setTime] = useState(0)
  const [exporting, setExporting] = useState(false)
  const hasAudio = tracks.some((t) => t.clips.length > 0)

  useAnimationFrame(() => setTime(audioEngine.currentTime), true)

  return (
    <header className="toolbar">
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
      <ToolGroup label="Archivo">
        <button onClick={() => inputRef.current?.click()} disabled={loading} title="Abre uno o más archivos de audio, cada uno en una pista">
          {loading ? 'Cargando…' : 'Importar audio'}
        </button>
        <button onClick={addEmptyTrack} title="Crea una pista sin audio para pegar en ella">
          Pista vacía
        </button>
        <button onClick={() => setExporting(true)} disabled={!hasAudio}>
          Exportar…
        </button>
      </ToolGroup>

      <ToolGroup label="Reproducción">
        <button className="wide" onClick={togglePlay} disabled={!hasAudio} title="Espacio">
          {isPlaying ? '❚❚ Pausa' : '▶ Reproducir'}
        </button>
        <button onClick={stop} disabled={!hasAudio} title="Detener y volver al inicio">
          ■ Detener
        </button>
        <button
          className={isLooping ? 'active' : ''}
          onClick={toggleLoop}
          disabled={!hasAudio || (!hasSelection && !isLooping)}
          title="Repite la selección hasta detenerla (botón o Espacio)"
        >
          ⟲ Loop
        </button>
        <button
          className={followPlayhead ? 'active' : ''}
          onClick={toggleFollow}
          title="Si está activo, la vista avanza cuando el cursor sale de la pantalla"
        >
          ⇥ Seguir cursor
        </button>
      </ToolGroup>

      <div className="time" title="Posición / duración total">
        {formatTime(time)} <span>/ {formatTime(duration)}</span>
      </div>

      <ToolGroup label="Zoom" className="push-right">
        <button onClick={zoomOut} disabled={!hasAudio} title="Alejar (Ctrl + rueda)">
          −
        </button>
        <span className="zoom">{pxPerSec >= 10_000 ? `${(pxPerSec / 1000).toFixed(0)}k` : Math.round(pxPerSec)} px/s</span>
        <button onClick={zoomIn} disabled={!hasAudio} title="Acercar (Ctrl + rueda)">
          +
        </button>
      </ToolGroup>

      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
    </header>
  )
}
