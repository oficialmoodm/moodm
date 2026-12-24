# MOODM MESH — Resultados de Rendimiento, Concurrencia y Event Fabric (Fases E e I)

- **Auditoría:** `SOURCE CODE AUDIT 01`
- **Fecha de ejecución:** 2026-11-25
- **Arnés aislado reproducible:** Compilado fuera del árbol de producción (`target` aislado) sobre el código exacto sin modificaciones de `outputs/moodm/mesh`

---

## 1. Entorno Físico de Hardware y Toolchain

| Parámetro | Especificación Verificada |
| :--- | :--- |
| **CPU** | AMD Ryzen 5 8500G w/ Radeon 740M Graphics (6 núcleos físicos / 12 hilos lógicos @ 3.55 GHz base) |
| **Memoria RAM** | 32 GB DDR5 (`31,790,534,656` bytes físicos disponibles) |
| **Sistema Operativo** | Windows 11 Pro `10.0.26300` (x86_64) |
| **Compilador Rust** | `rustc 1.99.0 (b940084d7 2026-09-28)` |
| **Perfiles comparados** | `dev` (`opt-level = 0`, `debug_assertions = true`) vs `release` (`opt-level = 3`, optimizado) |

---

## 2. Crítica al Benchmark Interno Existente (`mesh bench` en `crates/mesh-cli/src/bench.rs`)

El comando incluido en el repositorio (`mesh bench`) reportaba latencias de ~`2–5 µs` en `EventFabric`, pero presenta **cuatro sesgos metodológicos importantes**:
1. **Un único hilo sin contención (`1P-1C` secuencial):** Publica y drena en el mismo hilo sin contención sobre los tres `Mutex`/`RwLock` internos de `EventFabric`.
2. **Payload trivial o sintético pequeño:** No mide la clonación profunda de `Value::Record` anidados (`PlaybackEvent` + `Track` con `BTreeMap<String, Value>`).
3. **Bucle VM con heap vacío:** Mide aritmética escalar sin variables locales de tipo `List`/`Record`, ocultando por completo el escaneo cuadrático `check_heap_limits()` (`470x` de caída).
4. **Sin medición real de IPC Win32 Named Pipe:** No ejercita `CreateFileW` + `WriteFile` + `PeekNamedPipe` + `ReadFile` reales del kernel de Windows.

Por ello, construimos y ejecutamos una suite independiente de benchmarks comparativos (`Debug` vs `Release`) cubriendo cargas realistas, contención multihilo (`8 productores + 2 consumidores`), saturación con consumidor lento y escenarios adversariales.

---

## 3. Tabla Comparativa de Rendimiento Medido (`Debug` vs `Release`)

| Métrica / Escenario | Perfil `Debug` | Perfil `Release` | Speedup / Observación Técnica |
| :--- | ---: | ---: | :--- |
| **Lex + Parse** (`windows_music_observer.mesh`, 71 LOC) | `582.59 µs` | **`226.49 µs`** | `2.57x` — Sub-milisegundo para scripts típicos |
| **Lex + Parse** (módulo sintético 150 `fn`, ~750 LOC) | `9,569.58 µs` | **`4,308.71 µs`** | `2.22x` — Escalado lineal ~`5.7 µs/LOC` en Release |
| **Compilación completa -> `.meshb`** (71 LOC -> `2,263 B` con SHA-256) | `2,275.51 µs` | **`698.75 µs`** | `3.26x` — Incluye lexer, parser, checker, IR, codegen y SHA-256 |
| **Compilación completa -> `.meshb`** (~750 LOC) | `18,761.71 µs` | **`7,211.33 µs`** | `2.60x` — `7.21 ms` total |
| **Arranque en frío de VM** (`Vm::from_bytes` + `initialize` en `MiniPlayer`) | `285.73 µs` | **`25.17 µs`** | `11.35x` — Incluye verificación SHA-256 y evaluación de estado inicial |
| **Throughput VM (bucle escalar limpio)** (`360,008` instrs) | `3.18 M instr/s` (`113.21 ms`) | **`25.28 M instr/s`** (`14.24 ms`) | `7.95x` — Adecuado para un intérprete switch-dispatch en Rust |
| **Throughput VM Adversarial (con 1 `List<Int>` de 8,000 elem. en local)** (`18,010` instrs) | `0.0222 M instr/s` (`811.02 ms`) | **`0.0538 M instr/s`** (`334.77 ms`) | **CAÍDA DE `470x` en Release (`143x` en Debug)** por `check_heap_limits()` cuadrático |
| **Llamada a capacidad nativa Host (`music.togglePlayback`)** | `2.46 µs / call` | **`0.43 µs / call`** | `5.72x` — Sobrecarga de despacho Rust mínima (`430 ns`) |
| **`EventFabric` `1P-3C` con `PlaybackEvent` anidado real (`10,000` ev.)** | `p50: 38.10 µs` / `p95: 55.80 µs` / `p99: 218.70 µs` | **`p50: 10.50 µs` / `p95: 14.60 µs` / `p99: 59.70 µs`** | Clonación de `BTreeMap` por suscriptor domina el coste |
| **`EventFabric` Contención Multihilo (`8P x 5,000 = 40,000` ev. + `2C`)** | `36,216 ev/s` (`p50: 160.2 µs`, `p95: 608.6 µs`, `p99: 1,882.1 µs`) | **`86,101 ev/s`** (`p50: 9.70 µs`, `p95: 323.90 µs`, `p99: 884.90 µs`) | Cuello de botella en `Mutex<FabricInner>` global único |
| **`EventFabric` Saturación Consumidor Lento (`20,000` ev., `max_queue=256`)** | `388.11 ms` (`51.5k ev/s`) | **`134.26 ms`** (`148.9k ev/s`) | Cola acotada exactamente en `256`; coalescidos `2,303`; descartados `17,441` |
| **IPC Win32 Named Pipe (`media:toggle`)** (`200` conexiones completas) | `p50: 67.80 µs` / `p95: 197.90 µs` / `p99: 1,482.10 µs` | **`p50: 50.80 µs` / `p95: 93.00 µs` / `p99: 158.00 µs`** | Incluye `CreateFileW` + `WriteFile` + `ReadFile` + `CloseHandle` |
| **IPC Win32 Named Pipe (`status` JSON `DashboardSnapshot`)** (`200` rondas) | `p50: 139.80 µs` / `p95: 1,651.90 µs` / `p99: 1,793.40 µs` | **`p50: 71.60 µs` / `p95: 141.30 µs` / `p99: 393.00 µs`** | Demuestra que la latencia real del pipe es **`0.07 ms`**, NO `652 ms` |

---

## 4. Hallazgos Clave de Rendimiento y Memoria

### 4.1. Degradación algorítmica de `470x` en la VM (`MESH-SEC-005`)
Mientras el benchmark sintético reporta `25.28 M instr/s`, basta con que una función mantenga en una variable local una lista de `8,000` enteros (la mitad del límite permitido `max_heap_values = 16,384`) para que la velocidad se desplome a **`53,800 instr/s` (`470x` más lento)**. La causa es que `Vm::check_heap_limits` (`vm.rs:1208`) recorre recursivamente todos los nodos vivos en cada `LoadLocal`, `PushConst`, `Add` y `StoreLocal`.

### 4.2. Diagnóstico real del cuello de botella de `652 ms` en Windows IPC
En los reportes previos de `MESH 0.7.1` se observaban latencias de ~`652 ms` al consultar `status` en `Moodm.Agent.exe`. Nuestro benchmark sobre el mismo cliente Win32 `MoodmPipeClient` demuestra que el transporte Named Pipe + parseo JSON en Rust tarda apenas **`71.60 µs` (`0.071 ms`, `p99 = 0.393 ms`)** incluso abriendo y cerrando un handle Win32 en cada llamada. El `99.98%` de esos `652 ms` proviene de que `Moodm.Agent` serializa todo el historial SQLite (`History: [...]` completo) en cada sondeo `status` cada 2 segundos, para que luego `mesh-windows/src/adapter.rs` **descarte el 100% del array `History`** y lea únicamente el objeto `Observed` (~300 bytes). Añadir un comando ligero `observed` en el protocolo IPC reducirá el coste de sondeo en ~`9,000x`.

### 4.3. Huella de memoria por instancia y fugas bajo carga continua
- **Instancia base de `Vm` recién inicializada (`MiniPlayer`):** ~`18–24 KiB` en heap (`CompiledModule` decodificado + vectores vacíos de pila, marcos y estado).
- **Bajo saturación de `EventFabric` (`max_queue_len = 256`):** La memoria de la cola del suscriptor lento quedó contenida exactamente en `256` sobres (~`180 KiB` con `PlaybackEvent`s anidados) y se recuperó limpiamente al invocar `drain_all()`.
- **Fugas reales bajo operación prolongada:**
  1. `Vm::emitted_events` y `Vm::logs` crecen indefinidamente cuando la VM es gestionada por `RuntimeSupervisor` (nunca se drenan).
  2. `EventFabric::last_sequences` (`HashMap<(String, String), u64>`) crece sin cota por cada par `(source_id, session_id)` visto.
  3. `Subscription` carece de `impl Drop`, dejando colas huérfanas permanentemente en `EventFabric::subscribers` si un consumidor se descarta sin llamar explícitamente a `.unsubscribe()`.

---

## 5. Auditoría de `EventFabric` (Fase E): Garantías por Diseño vs. Garantías Realmente Verificadas

| Propiedad de `EventFabric` | Estado Real | Diseño Declarado vs. Realidad en Código (`crates/mesh-fabric/src/`) |
| :--- | :---: | :--- |
| **IDs únicos y relojes monotónicos** | **Verificado** | `AtomicU64` (`NEXT_EVENT_ID` y `MONOTONIC_CLOCK` en `envelope.rs:14-26`) con `Ordering::Relaxed`/`SeqCst`; estrictamente crecientes por proceso. |
| **Colas de prioridad (`Control > Visual > Background`)** | **Verificado** | Tres `VecDeque` separadas en `SubscriberQueue::pop_next` (`fabric.rs:133-145`); `Control` drena siempre antes que `Visual` y `Background`. |
| **Coalescing de eventos `Visual`** | **Verificado** | Cuando `coalesce_visual = true`, un nuevo evento `Visual` del mismo `topic` reemplaza in-situ el evento `Visual` pendiente en cola (`fabric.rs:94-106`), preservando la frescura de UI bajo consumidor lento. |
| **Backpressure y recuperación tras saturación** | **Verificado con matiz** | Al llenarse `max_queue_len`, `Background` y `Visual` no coalescibles se descartan; un `Control` entrante desaloja primero `Background`, luego `Visual`, y como último recurso el `Control` más antiguo (`fabric.rs:108-129`). *Matiz:* `FabricConfig::default_max_queue_len` está muerto/ignorado (`fabric.rs:444`). |
| **Sequence numbers monotónicos** | **Parcial / Eludible** | Si `envelope.sequence == 0` (valor por defecto en `EnvelopeBuilder::new`), **se salta por completo la validación de orden** (`if envelope.sequence > 0` en `fabric.rs:544`). |
| **Session epochs** | **Defectuoso (Global)** | `active_epoch` es global para todo `EventFabric` (`fabric.rs:535, 590`) en lugar de por fuente/sesión: subir el epoch de Spotify invalida sesiones simultáneas de otro reproductor con epoch menor y permite *Epoch Bricking* (`MESH-SEC-002`). |
| **Idempotencia y deduplicación (`listenQualified`)** | **Defectuoso bajo carga** | 1) La clave dedup se inserta en `dedup_window` **antes** de encolar en los suscriptores (`fabric.rs:559-584`): si la cola del suscriptor está llena y el evento cae por backpressure, cualquier reintento legítimo es rechazado como `Deduplicated` (**pérdida silenciosa de escucha calificada**).<br>2) La clave `"st:<session_id>:<trackId>"` (`fabric.rs:951`) bloquea repeticiones legítimas de la misma canción ("Repeat One") porque `Spotify.exe` mantiene el mismo `session_id` durante horas. |
| **Snapshots de estado (`PlaybackSnapshot`)** | **Parcial (Contaminación cruzada)** | Existe un único `PlaybackSnapshot` global (`snapshot.rs:38-80`) que mezcla campos incrementalmente sin resetear al cambiar `source_id`/`session_id`: un evento parcial de una fuente hereda `artist`/`album` de la sesión anterior. |
| **Circuit Breakers (`CircuitBreaker`)** | **Roto fuera de Supervisor** | Al pasar de `Open` a `HalfOpen` tras el cooldown (`breaker.rs:88-96`), ningún camino en `EventFabric` llama jamás a `record_success()` para suscriptores nativos Rust (solo `RuntimeSupervisor` tiene acceso externo), dejando el breaker en `HalfOpen` o reabriéndolo al primer fallo aislado. |
| **Ciclo de vida de suscripciones concurrentes** | **Fuga de recursos** | `Subscription` no implementa `Drop` (`fabric.rs:412`); olvidar `.unsubscribe()` mantiene la cola viva y acumulando eventos hasta `max_queue_len` indefinidamente. |
