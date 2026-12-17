import { useState } from 'react'
import { normalizeSelection, selectionLength } from '../../core/edit/trackEdit'
import { formatTime } from '../../lib/format'
import { useProjectStore } from '../../state/projectStore'
import { ToolGroup } from '../transport/ToolGroup'
import { DurationDialog } from './DurationDialog'

const mod = navigator.platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl+'

/** Second row: history, clipboard edits and effects on the selection. */
export function EditToolbar() {
  const s = useProjectStore()
  const [resizing, setResizing] = useState(false)
  if (s.tracks.length === 0) return null

  const hasSel = selectionLength(s.selection) > 0
  const sel = hasSel ? normalizeSelection(s.selection!) : null
  const oneChannel = sel?.channel !== undefined
  const channelName = sel?.channel === 0 ? 'canal L' : 'canal R'

  return (
    <div className="toolbar">
      <ToolGroup label="Historial">
        <button onClick={s.undo} disabled={!s.canUndo} title={`${mod}Z`}>
          ↶ Deshacer
        </button>
        <button onClick={s.redo} disabled={!s.canRedo} title={`${mod}Shift+Z`}>
          ↷ Rehacer
        </button>
      </ToolGroup>

      <ToolGroup label="Edición">
        <button onClick={s.cut} disabled={!hasSel} title={`${mod}X`}>
          Cortar
        </button>
        <button onClick={s.copy} disabled={!hasSel} title={`${mod}C`}>
          Copiar
        </button>
        <button onClick={s.paste} disabled={!s.clipboard} title={`${mod}V · sin selección pega en el cursor`}>
          Pegar
        </button>
        <button
          onClick={s.pasteMix}
          disabled={!s.clipboard}
          title={`${mod}Shift+V · mezcla lo copiado sobre el audio, sin desplazar nada`}
        >
          Pegar encima
        </button>
        <button onClick={s.deleteSelection} disabled={!hasSel} title="Supr">
          Borrar
        </button>
      </ToolGroup>

      <ToolGroup label="Efectos de la selección">
        <button onClick={s.fadeIn} disabled={!hasSel}>
          Fade in
        </button>
        <button onClick={s.fadeOut} disabled={!hasSel}>
          Fade out
        </button>
        <button
          onClick={() => setResizing(true)}
          disabled={!hasSel || oneChannel}
          title={oneChannel ? 'Solo con ambos canales seleccionados' : 'Cambiar duración (velocidad o tempo)'}
        >
          Duración…
        </button>
      </ToolGroup>

      <span className="selection-info">
        {sel
          ? `Selección: ${formatTime(sel.start)} – ${formatTime(sel.end)} (${(sel.end - sel.start).toFixed(3)} s)${oneChannel ? ` · solo ${channelName}` : ''}`
          : 'Arrastra sobre la onda para seleccionar'}
      </span>
      {resizing && <DurationDialog onClose={() => setResizing(false)} />}
    </div>
  )
}
