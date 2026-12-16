import { useState } from 'react'
import { MAX_RATIO, MIN_RATIO, type StretchMode } from '../../core/edit/timeStretch'
import { normalizeSelection } from '../../core/edit/trackEdit'
import { useProjectStore } from '../../state/projectStore'
import '../export/ExportDialog.css'

/** Accepts "2,555" or "2.555". */
const parseSeconds = (s: string) => Number(s.trim().replace(',', '.'))
const fmt = (n: number) => n.toFixed(3).replace('.', ',')

export function DurationDialog({ onClose }: { onClose: () => void }) {
  const selection = useProjectStore((s) => s.selection)
  const changeSelectionDuration = useProjectStore((s) => s.changeSelectionDuration)
  const sel = selection ? normalizeSelection(selection) : null
  const original = sel ? sel.end - sel.start : 0

  const [value, setValue] = useState(fmt(original))
  const [mode, setMode] = useState<StretchMode>('speed')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const target = parseSeconds(value)
  const ratio = original / target
  const valid = Number.isFinite(target) && target > 0 && ratio >= MIN_RATIO && ratio <= MAX_RATIO
  const semitones = 12 * Math.log2(ratio)

  const apply = async () => {
    if (!valid) return
    setBusy(true)
    setError(null)
    try {
      await changeSelectionDuration(target, mode)
      onClose()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={() => !busy && onClose()}>
      <div className="modal" role="dialog" aria-label="Cambiar duración" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Cambiar duración de la selección</h2>

        <div className="field">
          <span>Actual</span>
          <strong>{fmt(original)} s</strong>
        </div>

        <label className="field">
          <span>Nueva</span>
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void apply()}
            disabled={busy}
          />
          <span style={{ width: 'auto' }}>s</span>
        </label>

        <div className="field">
          <span>Modo</span>
          <div className="segmented">
            <button className={mode === 'speed' ? 'active' : ''} onClick={() => setMode('speed')} disabled={busy}>
              Velocidad
            </button>
            <button className={mode === 'tempo' ? 'active' : ''} onClick={() => setMode('tempo')} disabled={busy}>
              Solo tempo
            </button>
          </div>
        </div>

        <p className="hint">
          {mode === 'speed'
            ? 'Cambia duración y tono juntos, como acelerar un disco.'
            : 'Cambia la duración y mantiene el tono.'}
          {valid && (
            <>
              <br />
              Velocidad {(ratio * 100).toFixed(1).replace('.', ',')} %
              {mode === 'speed' && ` · tono ${semitones >= 0 ? '+' : ''}${semitones.toFixed(2).replace('.', ',')} semitonos`}
            </>
          )}
        </p>

        {!valid && value.trim() !== '' && (
          <p className="err">
            Ingresa una duración entre {fmt(original / MAX_RATIO)} y {fmt(original / MIN_RATIO)} s.
          </p>
        )}
        {error && <p className="err">Error: {error}</p>}

        <div className="actions">
          <button onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button className="primary" onClick={apply} disabled={!valid || busy}>
            {busy ? 'Procesando…' : 'Aplicar'}
          </button>
        </div>
      </div>
    </div>
  )
}
