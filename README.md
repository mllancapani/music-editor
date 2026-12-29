# Music Editor

Editor de audio de escritorio para crear **mashups**: abre tus canciones, corta la parte que te gusta y ponla encima de otra. Ajusta tono, tempo y volumen, y exporta el resultado a MP3 o WAV.

Todo se procesa en tu computador; los archivos de audio no se suben a ningún servidor.

[![Build Windows](https://github.com/mllancapani/music-editor/actions/workflows/build-windows.yml/badge.svg)](https://github.com/mllancapani/music-editor/actions/workflows/build-windows.yml)

- [Qué puedes hacer](#qué-puedes-hacer)
- [Instalación en Windows](#instalación-en-windows)
- [Compilar desde el código](#compilar-desde-el-código)
- [Tu primer mashup](#tu-primer-mashup)
- [Atajos](#atajos)
- [Desarrollo](#desarrollo)

## Qué puedes hacer

- **Abrir varios archivos** (MP3, WAV, OGG, FLAC, M4A) y cambiar entre ellos desde el panel izquierdo.
- **Editar**: cortar, copiar, pegar, borrar, deshacer y rehacer.
- **Pegar encima**: mezclar lo copiado sobre otra canción sin desplazar nada.
- **Editar un solo canal** (L o R) en archivos estéreo.
- **Fade in / fade out** sobre la selección.
- **Cambiar el pitch** de cada archivo, ±12 semitonos, sin alterar el tempo.
- **Cambiar la duración** de una selección, con o sin cambio de tono.
- **Zoom** hasta el nivel de muestra y **loop** de la selección.
- **Exportar** a MP3 (128 a 320 kbps) o WAV (16 o 24 bits), con normalización opcional a -1 dB.

> Todavía no se pueden guardar proyectos: exporta tu trabajo antes de cerrar la aplicación.

## Instalación en Windows

Es la forma más simple: no necesitas instalar herramientas de programación.

1. Inicia sesión en GitHub (GitHub lo exige para descargar estos archivos).
2. Abre [las compilaciones de `main`](https://github.com/mllancapani/music-editor/actions/workflows/build-windows.yml?query=branch%3Amain+is%3Asuccess) y entra en la más reciente.
3. Al final de la página, en **Artifacts**, descarga **`music-editor-windows`**.
4. Descomprime el ZIP. Contiene tres opciones, elige una:

   | Archivo | Para qué sirve |
   | --- | --- |
   | `bundle\nsis\…-setup.exe` | Instalador (recomendado) |
   | `bundle\msi\….msi` | Instalador MSI |
   | `music-editor.exe` | Ejecutable directo, sin instalar |

5. Ejecuta el archivo elegido y abre **Music Editor**.

**Si Windows lo bloquea:** la aplicación no tiene firma digital.

- *SmartScreen* ("Windows protegió su PC"): pulsa **Más información** y luego **Ejecutar de todas formas**.
- *Smart App Control* no permite excepciones por aplicación: mientras esté activo, puede bloquear tanto el programa como su compilación local. Desactivarlo reduce la protección de todo el equipo, así que evalúalo antes.

**Si no aparece el artifact:** GitHub los borra a los 90 días. En ese caso, compila desde el código.

## Compilar desde el código

### 1. Instala los requisitos

| Requisito | Versión |
| --- | --- |
| [Git](https://git-scm.com/downloads) | Cualquiera reciente |
| [Node.js](https://nodejs.org) | 22.12 o superior (LTS) |
| [Rust](https://www.rust-lang.org/tools/install) | 1.92 o superior |
| [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) | Con la opción **Desarrollo para el escritorio con C++** |

En Windows puedes instalar los tres primeros desde PowerShell:

```powershell
winget install --id Git.Git
winget install --id OpenJS.NodeJS.LTS
winget install --id Rustlang.Rustup
```

Cierra y vuelve a abrir la terminal, y comprueba que respondan:

```powershell
git --version
node -v
rustc --version
```

Windows es la única plataforma con compilación automática. Tauri también admite macOS y Linux, pero el proyecto no se ha probado ahí; los requisitos están en la [guía de Tauri](https://v2.tauri.app/start/prerequisites/).

### 2. Descarga el proyecto

```bash
git clone https://github.com/mllancapani/music-editor.git
cd music-editor
npm ci
```

### 3. Ejecuta o compila

```bash
npm run tauri dev     # abre la aplicación en modo desarrollo
npm run tauri build   # genera el ejecutable y los instaladores
```

La primera compilación tarda más, porque descarga y compila las dependencias de Rust. El resultado queda en:

- `src-tauri/target/release/music-editor.exe`
- `src-tauri/target/release/bundle/` (instaladores)

### Problemas frecuentes

| Error | Solución |
| --- | --- |
| `link.exe not found` | Falta la opción de C++ en Build Tools. Instálala y reinicia la terminal. |
| `Port 5173 is already in use` | Cierra el otro proceso que usa ese puerto, por ejemplo otro `npm run dev`. |
| `failed to run light.exe` | Activa la característica opcional **VBSCRIPT** de Windows, necesaria para crear el MSI. |

## Tu primer mashup

1. Pulsa **Importar audio** y elige dos canciones, o arrástralas a la ventana.
2. Selecciona la primera en el panel izquierdo y arrastra sobre la onda para marcar un fragmento.
3. Cópialo con `Ctrl+C`.
4. Selecciona la segunda canción y, con la reproducción detenida, haz clic en la onda, donde quieras que entre el fragmento.
5. Pulsa `Ctrl+Shift+V` (**Pegar encima**) para mezclarlo.
6. Escucha con `Espacio` y ajusta volumen o pitch en el panel.
7. Pulsa **Exportar…** y elige MP3 o WAV. Se exporta el archivo que estás viendo.

## Atajos

| Acción | Atajo |
| --- | --- |
| Reproducir / pausa | `Espacio` (con selección, reproduce solo esa área) |
| Cortar / copiar / pegar | `Ctrl+X` / `Ctrl+C` / `Ctrl+V` |
| Pegar encima (mezclar sin desplazar) | `Ctrl+Shift+V` |
| Borrar selección | `Supr` o `Retroceso` |
| Deshacer / rehacer | `Ctrl+Z` / `Ctrl+Shift+Z` o `Ctrl+Y` |
| Quitar selección | `Esc` |
| Mover el borde más cercano de la selección | `Shift`+clic o `Shift`+arrastrar |
| Zoom | `Ctrl`+rueda o botones − + |

<details>
<summary><strong>Detalles de uso</strong></summary>

- **Pegar**: sin selección inserta en el cursor; con selección la reemplaza. Sobre espacio vacío crea un clip nuevo. Siempre pega en ambos canales.
- **Marca roja**: un clic en la onda deja una marca fija y cada archivo recuerda la suya. Si la música suena, sigue sin saltar. `Espacio` pausa, y el siguiente `Espacio` empieza desde la marca. Una selección tiene prioridad sobre la marca.
- **Canales L/R**: los archivos estéreo muestran L arriba y R abajo. Empieza a arrastrar en el cuarto superior de L para seleccionar solo L, en el cuarto inferior de R para solo R, y en el resto para ambos. Con un solo canal, Borrar y Cortar lo silencian sin acortar, y Duración… se desactiva.
- **Duración…**: escribe la duración final en segundos (acepta coma, p. ej. `2,555`) y elige *Velocidad* (cambia tono y duración juntos) o *Solo tempo* (mantiene el tono). El audio que sigue se corre para cerrar o abrir el espacio. Rango: 0,25x a 4x.
- **Loop**: repite la selección hasta que pulses el mismo botón o `Espacio`.
- **Panel de archivos**: doble clic en el nombre para renombrar; arrastra un ítem para reordenar. Doble clic en un deslizador lo vuelve a su valor por defecto.
- **Vista por archivo**: reproducir, Loop y Exportar actúan sobre el archivo visible. Zoom, posición, selección y cursor se recuerdan por archivo.
- **Clips**: mueve un clip arrastrando su barra superior.

</details>

## Desarrollo

**Stack:** [Tauri 2](https://v2.tauri.app) (Rust), React 19, TypeScript, Vite, Zustand y Web Audio API. El pitch usa [Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/) (WASM).

```bash
npm run dev     # solo el frontend, en http://localhost:5173
npm test        # tests unitarios (Vitest)
npm run lint    # oxlint
npm run build   # verificación de tipos y build del frontend
```

### Arquitectura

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
    transport/     Barra: importar, exportar, reproducción, tiempo, zoom
    edit/          Barra de edición y atajos de teclado
    files/         Panel izquierdo: lista de archivos
    import/        Drag & drop de archivos
    export/        Diálogo de exportación
  platform/        Integración con el sistema (guardar archivos vía Tauri)
  lib/             Utilidades genéricas
src-tauri/         Shell nativo (Rust): ventana y comando `save_export`
```

Principios:

- La UI nunca toca `AudioContext`; todo pasa por `AudioEngine`, que podrá migrar a AudioWorklet o a Rust sin cambiar componentes.
- El timeline solo dibuja la ventana visible, así el zoom profundo no cuesta memoria.
- La edición trabaja sobre `Pcm` (no `AudioBuffer`), así es testeable en Node y portable a un Worker o a Rust.
- Las operaciones son inmutables: el historial guarda referencias y solo duplica el audio que cambió.

### Ideas siguientes

Tempo (BPM) por pista, snap a la grilla, mover clips entre pistas, y guardar y abrir proyectos.

## Licencias de terceros

- Signalsmith Stretch: MIT
- LAME vía `@breezystack/lamejs`: LGPL-3.0 (biblioteca sin modificar)
