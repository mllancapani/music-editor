import { useEffect } from 'react'

/** Calls `onFile` with the first audio file dropped anywhere on the window. */
export function useFileDrop(onFile: (file: File) => void): void {
  useEffect(() => {
    const prevent = (e: DragEvent) => e.preventDefault()
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      const file = Array.from(e.dataTransfer?.files ?? []).find((f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a)$/i.test(f.name))
      if (file) onFile(file)
    }
    window.addEventListener('dragover', prevent)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', prevent)
      window.removeEventListener('drop', onDrop)
    }
  }, [onFile])
}
