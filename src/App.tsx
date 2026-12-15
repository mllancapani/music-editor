import { useEffect } from 'react'
import { useFileDrop } from './features/import/useFileDrop'
import { Timeline } from './features/timeline/Timeline'
import { TransportBar } from './features/transport/TransportBar'
import { useProjectStore } from './state/projectStore'

export default function App() {
  const importFile = useProjectStore((s) => s.importFile)
  const error = useProjectStore((s) => s.error)
  useFileDrop(importFile)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault()
        useProjectStore.getState().togglePlay()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="app">
      <TransportBar />
      {error && <div className="error">{error}</div>}
      <Timeline />
    </div>
  )
}
