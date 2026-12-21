# Music Editor

Editor de música de escritorio para mezclar canciones (mashups): cortar, pegar, zoom de ondas, fades y cambio de pitch.

Stack: **Tauri 2** (Rust) + **React 19 / TypeScript** + **Vite**, audio con **Web Audio API**, pitch con **[Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/)** (WASM, MIT), estado con **Zustand**.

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
    audio/         AudioEngine (transporte y mezcla), PitchShifter, cálculo de peaks
    edit/          Operaciones PCM puras e inmutables (slice, remove, insert, fade)
    history/       Deshacer/rehacer por snapshots
    export/        Render offline, codificadores WAV y MP3
  state/           Store Zustand: une el modelo con el engine
  features/        Módulos de UI por funcionalidad
    timeline/      Línea de tiempo virtualizada (canvas del tamaño del viewport)
    transport/     Barra: abrir, play/pausa, zoom, tiempo
    edit/          Barra de edición y atajos de teclado
    files/         Panel izquierdo: lista de archivos (abrir, renombrar, reordenar, eliminar, volumen, pitch)
    export/        Diálogo de exportación
  platform/        Integración con el sistema (guardar archivos vía Tauri)
    import/        Drag & drop de archivos
  lib/             Utilidades genéricas
src-tauri/         Shell nativo (Rust): ventana y comando `save_export` (diálogo + escritura)
```

Principios:

- La UI nunca toca `AudioContext`; todo pasa por `AudioEngine`, que podrá migrar a AudioWorklet o a Rust sin cambiar componentes.
- El timeline solo dibuja la ventana visible, así el zoom profundo no cuesta memoria.
- El modelo (`Track` → `Clip[]` con `startTime`) ya soporta multipista.
- La edición trabaja sobre `Pcm` (no `AudioBuffer`), así es testeable en Node y portable a un Worker o a Rust.
- Las operaciones son inmutables: el historial guarda referencias y solo duplica el audio que cambió.

## Hoja de ruta

1. ✅ Base: abrir MP3, onda con zoom (botones o Ctrl+rueda), reproducir, buscar con clic, espacio = play/pausa
2. ✅ Edición: arrastrar para seleccionar (Shift+clic o Shift+arrastrar mueve el borde más cercano), cortar/copiar/pegar/borrar, fade in/out, deshacer/rehacer
3. ✅ Canales L/R: los archivos estéreo muestran L arriba y R abajo. Empezar a arrastrar en el cuarto superior de L selecciona solo L, en el cuarto inferior de R solo R, en el resto ambos. Con un solo canal: fades solo en ese canal, Borrar/Cortar lo silencian sin acortar, Duración… desactivado. Pegar siempre va a ambos canales. Los mono se ven como una sola onda.
4. ✅ Marca roja: un clic en la onda deja una marca fija (cada archivo recuerda la suya). Si la música suena, sigue sin saltar. Espacio pausa, y el siguiente Espacio empieza desde la marca. Una selección tiene prioridad sobre la marca.

## Atajos

| Acción | Atajo |
| --- | --- |
| Reproducir / pausa | Espacio (con selección: reproduce solo el área desde su inicio) |
| Cortar / copiar / pegar | Ctrl+X / Ctrl+C / Ctrl+V |
| Pegar encima (mezclar sin desplazar) | Ctrl+Shift+V |
| Borrar selección | Supr o Retroceso |
| Deshacer / rehacer | Ctrl+Z / Ctrl+Shift+Z o Ctrl+Y |
| Quitar selección | Esc |
| Loop de la selección | Botón **Loop** (se detiene con el mismo botón o Espacio) |
| Zoom (hasta 4 px por muestra) | Ctrl+rueda o botones − + |

**Duración…** (con una selección): escribe la duración final en segundos (acepta coma, p. ej. `2,555`) y elige *Velocidad* (cambia tono y duración juntos) o *Solo tempo* (mantiene el tono). El audio que sigue se corre para cerrar o abrir el espacio. Rango: 0,25x a 4x.

Pegar sin selección inserta en el cursor; con selección, la reemplaza. Doble clic en un deslizador lo vuelve a su valor por defecto. Arrastra el borde inferior de una pista para cambiar su alto (doble clic lo restablece).
3. ✅ Multipista: importar varias pistas (botón, selección múltiple o arrastrar) o crear pistas vacías, mover clips por su barra superior, volumen, mute, solo y pitch por pista (±12 semitonos sin cambiar el tempo). Pegar sobre espacio vacío crea un clip nuevo.
4. ✅ Exportar: MP3 (128–320 kbps) o WAV (16/24 bits), con normalización opcional a -1 dB. La mezcla se renderiza offline respetando volumen, mute/solo y pitch; el MP3 se codifica en un Web Worker y el archivo se guarda con el diálogo nativo de Windows.

Ideas siguientes: cambio de tempo (BPM) por pista, snap a la grilla, mover clips entre pistas, guardar/abrir proyectos.

## Licencias de terceros

- Signalsmith Stretch: MIT
- LAME vía `@breezystack/lamejs`: LGPL-3.0 (biblioteca sin modificar)

## Vista por archivo

Cada archivo importado (o pista vacía) aparece en el panel izquierdo; al elegirlo se muestra solo su onda a pantalla completa. Reproducir, Loop y Exportar actúan sobre el archivo visible. Copiar/pegar funciona entre archivos. Zoom, posición, selección y cursor se recuerdan por archivo. Doble clic en el nombre para renombrar; arrastra un ítem para reordenar.
