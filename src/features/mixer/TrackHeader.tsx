import type { Track } from '../../core/model/types'
import { useProjectStore } from '../../state/projectStore'
import './TrackHeader.css'

const toDb = (gain: number) => (gain <= 0 ? '-∞' : (20 * Math.log10(gain)).toFixed(1))

interface Props {
  track: Track
  height: number
}

/** Per-track mixer strip: name, mute/solo, volume and pitch. */
export function TrackHeader({ track, height }: Props) {
  const updateTrack = useProjectStore((s) => s.updateTrack)
  const removeTrack = useProjectStore((s) => s.removeTrack)
  const selected = useProjectStore((s) => s.selection?.trackId === track.id)

  return (
    <div className={`track-header${selected ? ' selected' : ''}`} style={{ height }}>
      <div className="row">
        <span className="name" title={track.name}>
          {track.name}
        </span>
        <button className="icon" onClick={() => removeTrack(track.id)} title="Eliminar pista">
          ×
        </button>
      </div>
      <div className="row">
        <button
          className={`toggle${track.muted ? ' on mute' : ''}`}
          onClick={() => updateTrack(track.id, { muted: !track.muted })}
          title="Silenciar"
        >
          M
        </button>
        <button
          className={`toggle${track.solo ? ' on solo' : ''}`}
          onClick={() => updateTrack(track.id, { solo: !track.solo })}
          title="Solo"
        >
          S
        </button>
      </div>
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
