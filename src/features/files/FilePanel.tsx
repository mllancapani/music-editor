import { useState } from 'react'
import { projectDuration } from '../../core/audio/AudioEngine'
import type { Track } from '../../core/model/types'
import { formatTime } from '../../lib/format'
import { useProjectStore } from '../../state/projectStore'
import './FilePanel.css'

const toDb = (gain: number) => (gain <= 0 ? '-∞' : (20 * Math.log10(gain)).toFixed(1))

/** Left panel: every open file and empty track; click one to show it. */
export function FilePanel() {
  const tracks = useProjectStore((s) => s.tracks)
  const moveTrack = useProjectStore((s) => s.moveTrack)
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)

  return (
    <aside className="file-panel">
      <div className="file-panel-title">Archivos ({tracks.length})</div>
      {tracks.length === 0 && <p className="file-panel-empty">Aún no hay archivos abiertos.</p>}
      <ul>
        {tracks.map((t, i) => (
          <li
            key={t.id}
            className={dragOver === i && dragFrom !== i ? 'drop-target' : ''}
            draggable
            onDragStart={(e) => {
              // Sliders and text fields keep their own mouse handling.
              if (e.target instanceof HTMLInputElement) return e.preventDefault()
              setDragFrom(i)
              e.dataTransfer.effectAllowed = 'move'
              // Required by some engines to start a drag.
              e.dataTransfer.setData('text/plain', t.id)
            }}
            onDragOver={(e) => {
              if (dragFrom === null) return
              e.preventDefault()
              setDragOver(i)
            }}
            onDrop={(e) => {
              if (dragFrom === null) return
              e.preventDefault()
              e.stopPropagation()
              moveTrack(dragFrom, i)
              setDragFrom(null)
              setDragOver(null)
            }}
            onDragEnd={() => {
              setDragFrom(null)
              setDragOver(null)
            }}
          >
            <FileItem track={t} />
          </li>
        ))}
      </ul>
    </aside>
  )
}

function FileItem({ track }: { track: Track }) {
  const active = useProjectStore((s) => s.activeTrackId === track.id)
  const selectTrack = useProjectStore((s) => s.selectTrack)
  const updateTrack = useProjectStore((s) => s.updateTrack)
  const removeTrack = useProjectStore((s) => s.removeTrack)
  const [renaming, setRenaming] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const duration = projectDuration([track])

  const finishRename = (value: string) => {
    const name = value.trim()
    if (name && name !== track.name) updateTrack(track.id, { name })
    setRenaming(false)
  }

  return (
    <div className={`file-item${active ? ' active' : ''}`} onClick={() => selectTrack(track.id)}>
      <div className="row">
        {renaming ? (
          <input
            className="rename"
            autoFocus
            defaultValue={track.name}
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => finishRename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') finishRename(e.currentTarget.value)
              if (e.key === 'Escape') setRenaming(false)
            }}
          />
        ) : (
          <span className="name" title="Doble clic para renombrar" onDoubleClick={() => setRenaming(true)}>
            {track.name}
          </span>
        )}
        <span className="duration">{track.clips.length ? formatTime(duration) : 'vacía'}</span>
        {!confirming && (
          <button
            className="icon"
            title="Eliminar"
            onClick={(e) => {
              e.stopPropagation()
              setConfirming(true)
            }}
          >
            ×
          </button>
        )}
      </div>

      {confirming && (
        <div className="row confirm" onClick={(e) => e.stopPropagation()}>
          <span>¿Eliminar “{track.name}”?</span>
          <button className="danger" onClick={() => removeTrack(track.id)}>
            Eliminar
          </button>
          <button onClick={() => setConfirming(false)}>Cancelar</button>
        </div>
      )}

      <label className="row">
        <span className="label">Vol</span>
        <input
          type="range"
          min={0}
          max={1.5}
          step={0.01}
          value={track.gain}
          onChange={(e) => updateTrack(track.id, { gain: Number(e.target.value) })}
          onDoubleClick={() => updateTrack(track.id, { gain: 1 })}
        />
        <span className="value">{toDb(track.gain)} dB</span>
      </label>
      <label className="row">
        <span className="label">Pitch</span>
        <input
          type="range"
          min={-12}
          max={12}
          step={0.5}
          value={track.pitch}
          onChange={(e) => updateTrack(track.id, { pitch: Number(e.target.value) })}
          onDoubleClick={() => updateTrack(track.id, { pitch: 0 })}
        />
        <span className="value">
          {track.pitch > 0 ? '+' : ''}
          {track.pitch} st
        </span>
      </label>
    </div>
  )
}
