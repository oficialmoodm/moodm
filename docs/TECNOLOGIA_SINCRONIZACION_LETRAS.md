# Arquitectura y Tecnología de Sincronización de Letras en Moodm

Este documento describe de forma técnica y verificable los módulos, formatos, algoritmos de tiempo real, compensación de latencia y servicios auxiliares que componen el motor de sincronización de letras de **Moodm** (`electron`).

---

## 1. Visión general de la arquitectura (Pipeline extremo a extremo)

El flujo completo se divide en **cinco capas desacopladas**:

1. **Adquisición de reloj de reproducción (Playback Clock & Telemetry)**
   - **Reproductor interno (`usePlayerStore` / `playerEngine`)**: expone `positionMs`, `durationMs` y `status` (`playing` | `paused` | `loading` | `idle`).
   - **Reproductores externos de Windows (`Moodm.Agent.exe` / SMTC)**: captura eventos de sesión multimedia del sistema operativo mediante tubería nombrada (`\\.\pipe\Moodm-WinUI-MVP-<user>-v1`) en `electron/electron/moodm-agent.ts`.
   - **Extrapolación reactiva (`electron/src/features/moodm/state.tsx`)**: la función `positionOf(snapshot, now)` y el hook `useLivePosition(snapshot)` extrapolan linealmente la posición usando `Utc` del último snapshot (acotado a `0..3000 ms` para evitar saltos si el agente deja de emitir) con muestreo cada `250 ms` cuando no hay reproducción local activa.

2. **Resolución, limpieza y puntuación de candidatos (`electron/electron/moodm-lyrics.ts`)**
   - El renderer solicita la letra vía IPC seguro `window.oceanElectron.moodmLyrics(title, artist, durationMs)` -> `ipcMain.handle("moodm:lyrics", ...)` -> `fetchMoodmLyrics(...)`.
   - **Normalización previa**:
     - `cleanTitle` elimina etiquetas ruidosas (`feat.`, `ft.`, `remastered`, `official video`, `explicit`, `live`, `visualizer`, etc.).
     - `cleanArtist` y `extractPrimaryArtist` separan delimitadores de álbum (`—` / `–`) y colaboraciones múltiples.
     - `normalize` aplica descomposición Unicode `NFKD`, remueve marcas diacríticas (`[\u0300-\u036f]`), convierte a minúsculas y tokeniza alfanuméricamente.
   - **Búsqueda en dos etapas sobre `https://lrclib.net` (`timeout: 6500 ms`)**:
     - **Etapa 1 (`/api/get`)**: consulta exacta por `track_name`, `artist_name` y `duration` en segundos.
     - **Etapa 2 (`/api/search`)**: ejecuta en paralelo (`Promise.allSettled`) múltiples combinaciones de especificidad decreciente (`track_name + artist_name`, `q` con artista principal, `q` con artista completo y `q` solo título).
   - **Sistema de puntuación (`scoreCandidate`)**:
     - Similitud de título: hasta **60 pts** (descarta si traslapo `< 0.5`).
     - Similitud de artista: hasta **40 pts** (descarta explícitamente si no hay coincidencia de artista para evitar letras equivocadas en títulos comunes).
     - Bono por sincronía (`syncedLyrics`): **+30 pts** (prioriza LRC sincronizado sobre texto plano).
     - Proximidad de duración: hasta **+18 pts** (`<= 3 s`), penalizando **-12 pts** si difiere más de `60 s`.
     - Umbral de aceptación mínimo: **`score >= 35`**.
   - **Deduplicación y caché**: `lyricsMemoryCache` + `pendingLyrics` evitan solicitudes duplicadas concurrentes por la misma pista.

3. **Multi-formato y Parsing a AST de tiempos (`electron/src/features/lyrics/engine/lyricsParser.ts`)**
   - `parseRawLyrics(raw, format, songDurationMs)` unifica múltiples formatos hacia estructuras tipadas (`Lyric[]` y `SyncedLine[]` con `timeMs`, `durationMs`, `text`, `isInstrumental` y `words?: WordData[]`):
     - **Richsync JSON (estilo Musixmatch word/character-level)**: `tryParseRichsync` decodifica arreglos con `{ ts, te, l: [{ c, o }] }`, fusiona tokens de espacio en blanco con la palabra precedente para preservar el espaciado natural y calcula `startTimeMs` y `durationMs` exactos por token.
     - **Subtítulos JSON Mxm (`tryParseMxmSubtitles`)**: decodifica `{ time: { total }, text }`.
     - **Detección automática con `@braccato/parsers` (`detectParser`)**: soporta LRC estándar (`[mm:ss.xx]`), Enhanced LRC / word-by-word (`<mm:ss.xx>`) y texto plano.
   - **Selección y ranking multi-proveedor (`lyricsCache.ts` & `lyricsStore.ts`)**:
     - Jerarquía de sincronización `SYNC_RANK`: `word_level (3)` > `syllable_level (2)` > `line_level (1)` > `plain (0)`.
     - `scoreLyricsProviderOption` suma puntos por granularidad (`110` word-level, `105` syllable-level, `72` line-level), calidad reportada, concordancia de duración y densidad/cobertura temporal de timestamps LRC respecto a `targetDurationMs`.
     - Persistencia LRU en `localStorage` (`ocean_lyrics_v2_index`, máx. **250** entradas).

4. **Subdivisión silábica y segmentación estructural (`syllables.ts` & `lyricSections.ts`)**
   - **División en sílabas (`electron/src/features/lyrics/syllables.ts`)**:
     - Cuando una pista tiene sincronía por línea o por palabra pero no por sílaba, `splitWordIntoSyllables` aplica reglas fonotácticas para inglés y español (patrones V-C-V y V-C-C-V preservando prefijos/puntuación).
     - `buildSyllableParts` distribuye la ventana temporal `[startTimeMs, endTimeMs]` de cada palabra proporcionalmente al peso de caracteres de cada sílaba, produciendo efectos fluidos tipo karaoke sílaba a sílaba incluso sobre LRC estándar por línea.
   - **Detección de secciones/estrofas (`electron/src/features/moodm/lyricSections.ts`)**:
     - `lyricSections` agrupa versos y detecta pausas instrumentales o cambios de estrofa cuando hay líneas vacías o brechas temporales `>= 7000 ms` entre versos consecutivos.

5. **Motor de animación a 60–120 FPS sin re-renders de React (`electron/src/features/lyrics/hooks/useLyricsAnimator.ts`)**
   - **Principio clave de rendimiento**: evitar `setState` en cada frame (`requestAnimationFrame`). React solo actualiza estado cuando cambia el **índice de línea activa** (`onActiveLineChange`). El progreso continuo palabra-por-palabra / sílaba-por-sílaba se pinta mutando directamente el estilo DOM de cada `<span className="moodm-syllable">` registrado vía `registerWordSpan`.
   - **Reloj anclado con corrección suavizada de deriva (`drift smoothing`)**:
     - Se mantiene un ancla de alta resolución `(anchorPosRef, anchorTimeRef = performance.now())`.
     - Al recibir actualizaciones discretas de `positionMs`:
       - Si el desplazamiento (`drift`) es **`> 320 ms`** (por ejemplo, un *seek* adelante/atrás o cambio de pista), se reancla de forma instantánea.
       - Si **`25 ms < |drift| <= 320 ms`**, se aplica corrección amortiguada (`anchorPosRef = currentExtrapolated + drift * 0.4`) para evitar tirones visuales en el texto.
     - `boundedPlaybackElapsed` limita el avance extrapolate a `playbackValidUntilMs` (p. ej. `+5000 ms`) evitando que la letra avance indefinidamente si la fuente de telemetría se detiene.
     - Soporte de adelanto perceptual configurable (`leadMs`, por defecto `180 ms` en la vista inmersiva `Lyrics`).
   - **Relleno sub-píxel de karaoke**:
     - Cada `tick()` calcula el porcentaje `0.0% – 100.0%` de avance de cada sílaba/palabra y aplica directamente:
       `linear-gradient(to right, var(--color-text-primary) P%, var(--color-text-tertiary) P%)`
     - Al ocurrir un cambio de línea o un salto hacia atrás (*backward seek*), reconcilia todas las líneas registradas para limpiar resaltados residuales en versos futuros.

---

## 2. Calibración manual por canción y capacidades complementarias

- **Compensación por pista (`electron/src/features/moodm/lyricOffsets.ts`)**:
  - `useMoodmLyricOffsets` persiste ajustes por `trackId` en `localStorage` (`moodm-lyric-offsets-v1`), acotados entre `-30000 ms` y `+30000 ms` (pasos rápidos de `±100 ms` en la vista `Lyrics` y `LyricsProviderIsland` hasta `±60000 ms`).
  - `applyLyricsOffset` desplaza de forma segura líneas, partes por palabra y romanización con piso en `0 ms`.
- **Traducción en tiempo real (`electron/electron/lyric-translation.ts` y `translations.ts`)**:
  - Detección automática heurística por script (`ja`, `ko`, `zh`, `ru`, `ar`, `es`, `en`), traducción bajo demanda con caché en memoria + archivo `lyrics-translations-v2.json` en `userData` y ventana anti-cuota (`10 min`).
- **Guía de pronunciación fonética offline (`electron/electron/pronunciation.ts`)**:
  - Carga el diccionario `cmudict.dict` local y transforma tokens ARPAbet a transcripción IPA (`arpabetToIpa`) y lectura simplificada acentuada (`arpabetToReadable`).

---

## 3. Mapa de archivos fuente verificados

| Responsabilidad | Archivo |
| --- | --- |
| Búsqueda y ranking LRCLIB (`fetchMoodmLyrics`) | `electron/electron/moodm-lyrics.ts` |
| Parser Richsync / Mxm / Braccato LRC + offsets | `electron/src/features/lyrics/engine/lyricsParser.ts` |
| Motor rAF de sincronía y reconciliación DOM | `electron/src/features/lyrics/hooks/useLyricsAnimator.ts` |
| Segmentación silábica fonotáctica (ES/EN) | `electron/src/features/lyrics/syllables.ts` |
| Store de proveedores y selector óptimo (`scoreLyricsProviderOption`) | `electron/src/features/lyrics/store/lyricsStore.ts` |
| Caché LRU v2 (`ocean_lyrics_v2_*`) | `electron/src/features/lyrics/store/lyricsCache.ts` |
| Isla de selección de fuente y ajuste de offset | `electron/src/features/lyrics/ui/LyricsProviderIsland.tsx` |
| Pantalla inmersiva completa de letras (`Lyrics`) | `electron/src/features/moodm/pages.tsx` |
| Letras inline y previsualización en barra (`InlineLyrics` / `useCurrentLyricPreview`) | `electron/src/features/moodm/InlineLyrics.tsx`, `electron/src/features/moodm/useCurrentLyricPreview.ts` |
| Offsets persistentes y agrupación en estrofas | `electron/src/features/moodm/lyricOffsets.ts`, `electron/src/features/moodm/lyricSections.ts` |
| Reloj combinado local + Windows SMTC | `electron/src/features/moodm/state.tsx`, `electron/electron/moodm-agent.ts` |
| Traducción de versos y guía de pronunciación IPA | `electron/electron/lyric-translation.ts`, `electron/src/features/lyrics/translations.ts`, `electron/electron/pronunciation.ts` |
