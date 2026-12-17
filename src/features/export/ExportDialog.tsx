import { useState } from 'react'
import { exportMix, type ExportFormat } from '../../core/export/exportMix'
import type { Mp3Bitrate } from '../../core/export/mp3'
import type { WavBitDepth } from '../../core/export/wav'
import { saveFile } from '../../platform/saveFile'
import { useProjectStore } from '../../state/projectStore'
import './ExportDialog.css'

type Status = { kind: 'idle' } | { kind: 'working'; label: string; ratio: number } | { kind: 'done'; path: string } | { kind: 'error'; message: string }

const sanitize = (name: string) => name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'mezcla'

export function ExportDialog({ onClose }: { onClose: () => void }) {
  // Exports the file currently shown.
  const allTracks = useProjectStore((s) => s.tracks)
  const activeTrackId = useProjectStore((s) => s.activeTrackId)
  const tracks = allTracks.filter((t) => t.id === activeTrackId)
  const [kind, setKind] = useState<'wav' | 'mp3'>('mp3')
  const [bitDepth, setBitDepth] = useState<WavBitDepth>(16)
  const [kbps, setKbps] = useState<Mp3Bitrate>(320)
  const [norm, setNorm] = useState(true)
  const [name, setName] = useState(tracks[0] ? `${tracks[0].name} (edit)` : 'mezcla')
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const working = status.kind === 'working'

  const run = async () => {
    const format: ExportFormat = kind === 'wav' ? { kind, bitDepth } : { kind, kbps }
    try {
      setStatus({ kind: 'working', label: 'Mezclando…', ratio: 0 })
      const bytes = await exportMix(tracks, {
        format,
        normalize: norm,
        onProgress: (stage, ratio) =>
          setStatus({ kind: 'working', label: stage === 'render' ? 'Mezclando…' : 'Codificando…', ratio }),
      })
      const path = await saveFile(bytes, `${sanitize(name)}.${kind}`, kind === 'wav' ? 'audio/wav' : 'audio/mpeg')
      setStatus(path ? { kind: 'done', path } : { kind: 'idle' })
    } catch (e) {
      setStatus({ kind: 'error', message: (e as Error).message ?? String(e) })
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={() => !working && onClose()}>
      <div className="modal" role="dialog" aria-label="Exportar archivo" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Exportar “{tracks[0]?.name}”</h2>

        <label className="field">
          <span>Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={working} />
        </label>

        <div className="field">
          <span>Formato</span>
          <div className="segmented">
            {(['mp3', 'wav'] as const).map((k) => (
              <button key={k} className={kind === k ? 'active' : ''} onClick={() => setKind(k)} disabled={working}>
                {k.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {kind === 'mp3' ? (
          <label className="field">
            <span>Calidad</span>
            <select value={kbps} onChange={(e) => setKbps(Number(e.target.value) as Mp3Bitrate)} disabled={working}>
              {[128, 192, 256, 320].map((b) => (
                <option key={b} value={b}>
                  {b} kbps
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="field">
            <span>Resolución</span>
            <select value={bitDepth} onChange={(e) => setBitDepth(Number(e.target.value) as WavBitDepth)} disabled={working}>
              <option value={16}>16 bits (CD)</option>
              <option value={24}>24 bits (estudio)</option>
            </select>
          </label>
        )}

        <label className="check">
          <input type="checkbox" checked={norm} onChange={(e) => setNorm(e.target.checked)} disabled={working} />
          Normalizar a -1 dB (evita saturación al sumar pistas)
        </label>

        {status.kind === 'working' && (
          <div className="progress">
            <div className="bar" style={{ width: `${Math.round(status.ratio * 100)}%` }} />
            <span>
              {status.label} {Math.round(status.ratio * 100)}%
            </span>
          </div>
        )}
        {status.kind === 'done' && <p className="ok">Guardado: {status.path}</p>}
        {status.kind === 'error' && <p className="err">Error: {status.message}</p>}

        <div className="actions">
          <button onClick={onClose} disabled={working}>
            {status.kind === 'done' ? 'Cerrar' : 'Cancelar'}
          </button>
          <button className="primary" onClick={run} disabled={working || tracks.length === 0}>
            Exportar
          </button>
        </div>
      </div>
    </div>
  )
}
