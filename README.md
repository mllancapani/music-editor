# Music Editor

Editor de música de escritorio para mezclar canciones (mashups): cortar, pegar, zoom de ondas, fades y cambio de pitch.

Stack: **Tauri 2** (Rust) + **React 19 / TypeScript** + **Vite**, audio con **Web Audio API**, estado con **Zustand**.

## Requisitos

- Node 22+
- Rust estable y los [prerrequisitos de Tauri](https://v2.tauri.app/start/prerequisites/) para tu sistema

## Uso

```bash
npm install
npm run tauri dev     # app de escritorio
npm run dev           # solo frontend en el navegador
npm test              # tests unitarios (Vitest)
npm run tauri build   # instalador
```

## Arquitectura

```
src/
  core/            Lógica sin UI, testeable
    model/         Tipos del proyecto: Track, Clip
    audio/         AudioEngine (transporte Web Audio), cálculo de peaks
    edit/          Operaciones PCM puras e inmutables (slice, remove, insert, fade)
    history/       Deshacer/rehacer por snapshots
  state/           Store Zustand: une el modelo con el engine
  features/        Módulos de UI por funcionalidad
    timeline/      Línea de tiempo virtualizada (canvas del tamaño del viewport)
    transport/     Barra: abrir, play/pausa, zoom, tiempo
    edit/          Barra de edición y atajos de teclado
    import/        Drag & drop de archivos
  lib/             Utilidades genéricas
src-tauri/         Shell nativo (Rust). Aquí irá el trabajo pesado: export, pitch, ffmpeg
```

Principios:

- La UI nunca toca `AudioContext`; todo pasa por `AudioEngine`, que podrá migrar a AudioWorklet o a Rust sin cambiar componentes.
- El timeline solo dibuja la ventana visible, así el zoom profundo no cuesta memoria.
- El modelo (`Track` → `Clip[]` con `startTime`) ya soporta multipista.
- La edición trabaja sobre `Pcm` (no `AudioBuffer`), así es testeable en Node y portable a un Worker o a Rust.
- Las operaciones son inmutables: el historial guarda referencias y solo duplica el audio que cambió.

## Hoja de ruta

1. ✅ Base: abrir MP3, onda con zoom (botones o Ctrl+rueda), reproducir, buscar con clic, espacio = play/pausa
2. ✅ Edición: arrastrar para seleccionar (Shift+clic extiende), cortar/copiar/pegar/borrar, fade in/out, deshacer/rehacer

## Atajos

| Acción | Atajo |
| --- | --- |
| Reproducir / pausa | Espacio |
| Cortar / copiar / pegar | Ctrl+X / Ctrl+C / Ctrl+V |
| Borrar selección | Supr o Retroceso |
| Deshacer / rehacer | Ctrl+Z / Ctrl+Shift+Z o Ctrl+Y |
| Quitar selección | Esc |
| Zoom | Ctrl+rueda |

Pegar sin selección inserta en el cursor; con selección, la reemplaza.
3. Multipista: varias pistas, mover clips, volumen por pista, pitch/tempo
4. Exportar a MP3/WAV
