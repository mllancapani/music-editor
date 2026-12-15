import { invoke } from '@tauri-apps/api/core'

const isTauri = () => '__TAURI_INTERNALS__' in window

/**
 * Saves bytes to disk. In the desktop app the native "Save as" dialog runs in
 * Rust and the file is written there, so the webview never handles raw paths.
 * In a browser it falls back to a download. Returns the saved path, the file
 * name for downloads, or null if the user cancelled.
 */
export async function saveFile(bytes: Uint8Array, fileName: string, mime: string): Promise<string | null> {
  if (isTauri()) {
    return invoke<string | null>('save_export', bytes, {
      headers: { 'x-file-name': encodeURIComponent(fileName) },
    })
  }
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return fileName
}
