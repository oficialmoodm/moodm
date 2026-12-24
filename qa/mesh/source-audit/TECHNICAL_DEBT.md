# MOODM MESH — Catálogo de Deuda Técnica y Defectos de Diseño (Fases A, E, G, H)

- **Auditoría:** `SOURCE CODE AUDIT 01`
- **Fecha:** 2026-11-25

---

## 1. Resumen de Deuda Técnica por Categoría

| Categoría | Severidad | Crates Afectados | Impacto en Mantenibilidad y Evolución |
| :--- | :---: | :--- | :--- |
| **Split-Brain en `mesh host` (VM desconectada del camino real)** | **Alta** | `mesh-cli`, `mesh-runtime`, `mesh-intelligence` | El binario de producción `mesh host` ejecuta la lógica en Rust imperativo e ignora casi por completo la ejecución de programas `.mesh`. |
| **Cuadruplicación manual de la Biblioteca Estándar** | **Alta** | `stdlib/`, `mesh-lang`, `mesh-runtime`, `mesh-intelligence` | Añadir o cambiar 1 función intrínseca exige editar 4 archivos en 3 crates distintos; `stdlib/*.mesh` ya divergió en 13 funciones rotas. |
| **Colecciones en memoria sin cota ni persistencia en `mesh-intelligence` y `vm`** | **Alta** | `mesh-intelligence`, `mesh-runtime`, `mesh-fabric` | Crecimiento continuo de RAM en sesiones largas de escritorio y pérdida del 100% de datos al reiniciar `mesh.exe`. |
| **Divergencia de contratos y heurísticas frágiles en `mesh-intelligence` / `mesh-windows`** | **Media-Alta** | `mesh-intelligence`, `mesh-windows`, `Moodm.Core` | `TrackId` SHA-256 incompatible cuando hay `" — "`, falsos positivos por subcadena (`"rain"` en `"Train"`), ventanas nocturnas inconsistentes y bug en `PulseUndertoneHint::default()`. |
| **Envenenamiento de locks (`Mutex::expect`) y `unwrap()` internos** | **Media** | `mesh-fabric`, `mesh-windows`, `mesh-bytecode`, `mesh-runtime`, `mesh-cli` | 85 `unwrap()` y 81 `expect()` en producción convierten fallos aislados en caída completa del proceso. |
| **Código muerto, configuraciones mudas y duplicación JSON/FFI/SHA-256** | **Media** | Todos los crates | ~600+ líneas duplicadas o inalcanzables (`PlaybackTracker`, `default_max_queue_len`, 3 implementaciones de escapado JSON, 2 SHA-256). |

---

## 2. Análisis Detallado de Deuda Técnica en `mesh-intelligence` (Fase H)

La auditoría de [`crates/mesh-intelligence/src/`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-intelligence/src) verificó línea por línea qué hace realmente el llamado *Intelligence Core*:

1. **Naturaleza real del motor (Cero IA/ML, Cero DSP, Cero SQLite):**
   - `pulse.rs` calcula pesos sobre 6 emociones fijas (`Calma`, `Euforia`, `Melancolia`, `Enfoque`, `Energia`, `Introspeccion`) sumando constantes hardcodeadas según palabras clave en título/álbum/género y hora del día.
   - `memory.rs` es un `Vec<MemoryEntry>` en RAM con límite blando de consulta y **cero persistencia en disco**.
   - `history.rs` mantiene un `Vec<ListenEntry>` y `HashSet<String>` en RAM sin conexión alguna a `moodm.db` (lo cual respeta el aislamiento de la BD principal en 0.7.1, pero significa que toda inteligencia se resetea a cero cada vez que `mesh.exe` reinicia).
2. **Defectos lógicos concretos en `mesh-intelligence`:**
   - **Falsos positivos por subcadenas ASCII sin fronteras de palabra (`pulse.rs:384-440`):** Usa `.to_ascii_lowercase()` (que no convierte a minúsculas vocales acentuadas UTF-8 como `'Á'`, `'É'`, `'Ó'`, `'Ñ'`) y `.contains(kw)` sin límites de palabra: `"rain"` coincide con `"Train"` o `"Brain"`, `"sun"` coincide con `"Tsunami"`, `"sad"` coincide con `"Pasadena"`, `"calm"` coincide con `"Becalmed"`.
   - **Bug de sesgo silencioso en `PulseUndertoneHint::default()` (`pulse.rs:82-92, 294-312`):** `Default` inicializa `spectral_brightness: 0.5` y `harmonic_tension: 0.3`. Cuando se invoca `PulseEngine::evaluate` sin señal UNDERTONE activa pasando `Hint::default()`, cae en la rama `else if hint.harmonic_tension < 0.35` (`0.3 < 0.35`) e **inyecta artificialmente `+0.18` a `Enfoque` en todas las canciones**.
   - **Ventana horaria nocturna contradictoria entre módulos:** `history.rs:736` define noche como `hour >= 22 || hour < 6`, mientras que `pulse.rs:449` define noche como `hour >= 21 || hour < 5` (`5:00 AM` es noche para `History` pero mañana para `Pulse`; `21:00` es noche para `Pulse` pero tarde para `History`).
   - **Arquitectura cerrada para modelos locales/remotos:** `MoodmHostRouter` (`router.rs:42-52`) instancia estructuras concretas (`Mutex<HistoryStore>`, `Mutex<PulseEngine>`, `Mutex<MemoryStore>`, `Mutex<UndertoneBridge>`) sin ningún `trait` proveedor ni soporte asíncrono/timeout para inferencia externa (ONNX, llama.cpp o API HTTP). Llamar un modelo local o remoto dentro de `HostCapabilityRouter::call` bloquearía síncronamente el hilo único de la VM y del supervisor.
   - **Aislamiento insuficiente entre sub-almacenes en `MoodmHostRouter`:** `recordQualifiedListen` (`router.rs:285-336`) muta simultáneamente `HistoryStore`, recalcula `PulseEngine` leyendo `UndertoneBridge` e inserta recuerdos automáticos en `MemoryStore`, acoplando los cuatro dominios bajo una sola capacidad `history.write`.
   - **Crecimiento ilimitado de RAM (`history.rs:326`, `memory.rs:101`, `pulse.rs:180`):** `entries: Vec<ListenEntry>`, `seen_dedup_keys: HashSet<String>`, `entries: Vec<MemoryEntry>` y `history: Vec<PulseSnapshot>` crecen sin poda (`eviction`) durante toda la ejecución.

---

## 3. Divergencias de Contrato con `Moodm.Agent` / `Moodm.Core` (Fase G)

1. **Divergencia del hash `TrackId` entre C# y Rust (`crates/mesh-windows/src/selector.rs:158` vs `Moodm.Core/Data/MoodmDatabase.cs:660`):**
   - SMTC en Windows suele concatenar `"Artista — Álbum"` en el campo `Artist` cuando `AlbumTitle` viene vacío. `MoodmDatabase.ComputeTrackId` en C# calcula el SHA-256 antes de separar `" — "`, mientras que `selector.rs:158` (`split_artist_album`) divide `artist` y `album` cuando `Observed.TrackId` llega vacío, produciendo un `TrackId` distinto para la misma pista.
2. **Sobrecarga de protocolo `status` (`Moodm.Agent/Program.cs:96` vs `crates/mesh-windows/src/adapter.rs:161`):**
   - `Moodm.Agent` serializa el snapshot completo del dashboard incluyendo todo el historial de escuchas en cada comando `status`, mientras `adapter.rs` solo necesita `Observed`, generando picos innecesarios de `652 ms` y ~decenas/cientos de KB de JSON cada 2 segundos.
3. **Sesión simulada silenciosa (`router.rs:133-150`):**
   - `MoodmHostRouter::new()` precarga datos falsos (`"Midnight City" - "M83"`). En producción, un adaptador sin conexión activa jamás debe devolver una canción inventada como si fuera telemetría real; debe devolver `None`.

---

## 4. Deuda Técnica Interna en `mesh-cli`, `mesh-fabric` y `mesh-core`

1. **Split-Brain en `mesh host` (`crates/mesh-cli/src/host.rs:479-505, 647-790`):**
   - `RuntimeSupervisor` se crea con `NoopHostRouter` (`supervisor.rs:84` — no tiene constructor para inyectar `MoodmHostRouter` compartido), los eventos del `MoodmPipeAdapter` se traducen a JSON en Rust (`host.rs:655-667`) sin pasar por handlers `.mesh`, y `MiniPlayer` solo aporta dos literales estáticos en el arranque (`host.rs:762-789`). En consecuencia, hoy MESH **no está impulsando realmente la lógica reactiva en `mesh host`**.
2. **Acoplamiento del dominio de Moodm dentro de `mesh-core`:**
   - `Capability` y `Priority` son `enum`s cerrados en `mesh-core`. Si MESH pretende ser el motor extensible de widgets/plugins de Moodm, las capacidades deberían representarse como identificadores jerárquicos validados contra un manifiesto de host (`CapabilityId`), no como variantes fijas en el núcleo del lenguaje.
3. **Uso generalizado de `.expect("... poisoned")` sobre `Mutex`/`RwLock` (55 ocurrencias entre `mesh-fabric`, `mesh-windows` y `mesh-runtime`):**
   - Debería usarse `lock().unwrap_or_else(|e| e.into_inner())` o manejo explícito de fallo para evitar abortos en cascada.
