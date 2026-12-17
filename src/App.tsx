import { EditToolbar } from './features/edit/EditToolbar'
import { useEditShortcuts } from './features/edit/useEditShortcuts'
import { FilePanel } from './features/files/FilePanel'
import { useFileDrop } from './features/import/useFileDrop'
import { Timeline } from './features/timeline/Timeline'
import { TransportBar } from './features/transport/TransportBar'
import { useProjectStore } from './state/projectStore'

export default function App() {
  const importFile = useProjectStore((s) => s.importFile)
  const error = useProjectStore((s) => s.error)
  useFileDrop(importFile)
  useEditShortcuts()

  return (
    <div className="app">
      <TransportBar />
      <EditToolbar />
      {error && <div className="error">{error}</div>}
      <div className="workspace">
        <FilePanel />
        <Timeline />
      </div>
    </div>
  )
}
