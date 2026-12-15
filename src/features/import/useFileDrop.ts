import { useEffect } from 'react'

/** Calls `onFile` for each audio file dropped anywhere on the window, in order. */
export const isAudioFile = (f: File) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a)$/i.test(f.name)

export function useFileDrop(onFile: (file: File) => Promise<void> | void): void {
  useEffect(() => {
    const prevent = (e: DragEvent) => e.preventDefault()
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      const files = Array.from(e.dataTransfer?.files ?? []).filter(isAudioFile)
      void files.reduce((p, f) => p.then(() => onFile(f)), Promise.resolve())
    }
    window.addEventListener('dragover', prevent)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', prevent)
      window.removeEventListener('drop', onDrop)
    }
  }, [onFile])
}
