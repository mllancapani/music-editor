import { useState } from 'react'
import { normalizeSelection, selectionLength } from '../../core/edit/trackEdit'
import { formatTime } from '../../lib/format'
import { useProjectStore } from '../../state/projectStore'
import { DurationDialog } from './DurationDialog'
import './EditToolbar.css'

const mod = navigator.platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl+'

export function EditToolbar() {
  const s = useProjectStore()
  const [resizing, setResizing] = useState(false)
  if (s.tracks.length === 0) return null

  const hasSel = selectionLength(s.selection) > 0
  const sel = hasSel ? normalizeSelection(s.selection!) : null

  return (
    <div className="edit-toolbar">
      <div className="group">
        <button onClick={s.undo} disabled={!s.canUndo} title={`${mod}Z`}>
          Deshacer
        </button>
        <button onClick={s.redo} disabled={!s.canRedo} title={`${mod}Shift+Z`}>
          Rehacer
        </button>
      </div>
      <div className="group">
        <button onClick={s.cut} disabled={!hasSel} title={`${mod}X`}>
          Cortar
        </button>
        <button onClick={s.copy} disabled={!hasSel} title={`${mod}C`}>
          Copiar
        </button>
        <button onClick={s.paste} disabled={!s.clipboard} title={`${mod}V`}>
          Pegar
        </button>
        <button onClick={s.deleteSelection} disabled={!hasSel} title="Supr">
          Borrar
        </button>
      </div>
      <div className="group">
        <button onClick={s.fadeIn} disabled={!hasSel}>
          Fade in
        </button>
        <button onClick={s.fadeOut} disabled={!hasSel}>
          Fade out
        </button>
        <button onClick={() => setResizing(true)} disabled={!hasSel} title="Cambiar duración (velocidad o tempo)">
          Duración…
        </button>
      </div>
      {resizing && <DurationDialog onClose={() => setResizing(false)} />}
      <span className="selection-info">
        {sel
          ? `Selección: ${formatTime(sel.start)} – ${formatTime(sel.end)} (${(sel.end - sel.start).toFixed(3)} s)`
          : 'Arrastra sobre la onda para seleccionar'}
      </span>
    </div>
  )
}
