# MOODM MESH 0.7.2 — Informe de Estabilización del Núcleo (`Fase P0: Seguridad y Corrección`)

- **Fecha:** 2026-11-25
- **Línea base previa (`AUDIT 01` — MESH 0.7.1):** `358/358` tests, `6` hallazgos Críticos abiertos, degradación `470x` en VM con colecciones locales
- **Estado posterior (`MESH 0.7.2 — Core Stabilization`):** **`370/370` tests aprobados** (`Debug` y `Release`), `0` advertencias en `clippy -- -D warnings`, `0` discrepancias en `rustfmt`, `11/11` pruebas de puente Electron (`meshBridge.test.ts`) aprobadas, **kill switch (`MOODM_MESH_ENABLED=false`) y modo `--read-only` conservados e inmutables**

---

## 1. Defectos Cerrados en MESH 0.7.2 (`6/6 Críticos` + `6 Altos/Medios` de Fase P0/P2)

| ID Hallazgo | Severidad Original | Estado en 0.7.2 | Archivos Modificados | Evidencia Verificada Post-Corrección |
| :--- | :---: | :---: | :--- | :--- |
| `MESH-SEC-001` | **Critical** | **RESUELTO** | `crates/mesh-core/src/types.rs`, `crates/mesh-runtime/src/limits.rs`, `crates/mesh-runtime/src/vm.rs` | `ResourceLimits.max_value_depth = 64` + `value_stats` iterativo + `drop_value_safely` iterativo. `15,000` `MakeSome` en pila de 1 MiB retorna `Err(MemoryLimitExceeded { kind: "value_depth" })` con código de salida `0` (sin `0xC00000FD`). |
| `MESH-SEC-002` | **Critical** | **RESUELTO** | `crates/mesh-lang/src/stdlib_sigs.rs`, `checker.rs`, `crates/mesh-runtime/src/capability.rs`, `vm.rs` | `emit` exige capacidades tanto en compilación (`E2020`) como en ejecución (`CapabilityDenied`). Módulos sin `media.observe` tienen `source_id` fijado a su propio nombre y `session_epoch` anclado sin poder alterar `active_epoch` global. |
| `MESH-COMP-001` | **Critical** | **RESUELTO** | `crates/mesh-bytecode/src/compiler.rs` | `&&` y `\|\|` compilados con saltos condicionales en cortocircuito (`JumpIfFalse` / `Jump`) y normalización de retorno `Unit`. `d != 0 && (100 / d > 5)` con `d = 0` devuelve `Ok(Bool(false))` sin ejecutar la división ni efectos secundarios. |
| `MESH-LANG-001` | **Critical** | **RESUELTO** | `crates/mesh-lang/src/checker.rs` | `unwrapOr(None, "STR")` infiere concretamente `String` y rechaza `let bad: Int = ...` con `E2010`. `[None, Some(42), Some("STR")]` refina el elemento a `Option<Int>` y rechaza el tercer elemento con `E2010`. |
| `MESH-LANG-002` | **Critical** | **RESUELTO** | `crates/mesh-lang/src/lower.rs`, `crates/mesh-runtime/src/vm.rs` | Rechaza en compilación (`E2008`) y en inicialización de VM (`InvalidOperation`) cualquier colisión de identificadores entre `stream` y `widget state`, además de bloquear mutaciones posteriores de `stream`s vía `StoreState`. |
| `MESH-HOST-001` | **Critical** | **RESUELTO** | `crates/mesh-cli/src/host.rs` | `read_bounded_stdin_line` descarta líneas `> 2048 B` sin salto de línea en memoria constante (`COMMAND_TOO_LARGE`), usa `mpsc::sync_channel(64)` acotado y bloquea `setReadOnly: false` con `READ_ONLY_MODE` cuando el proceso arrancó con `--read-only`. |
| `MESH-SEC-003` | **High** | **RESUELTO** | `crates/mesh-lang/src/parser.rs` | Cadenas izquierdas `1 + 1 + ...` (`30,000x`) y postfijas `x.a.a...` (`30,000x`) contabilizan altura acumulada y devuelven `E1108` limpio sin desbordar pila; `parse(&[])` y `parse` sin `Eof` usan `eof_fallback` sin pánico ni bucle infinito. |
| `MESH-SEC-004` | **High** | **RESUELTO** | `crates/mesh-runtime/src/limits.rs`, `vm.rs`, `supervisor.rs` | `vm.logs` (`max_log_entries = 512`), `vm.emitted_events` (`max_emitted_events = 1024`, drenados en `RuntimeSupervisor`) y claves de `Record` quedan contabilizados en `max_heap_values` y cobran combustible proporcional por copia. La bomba de `200 MiB` cae bloqueada en `1.0 MiB`. |
| `MESH-SEC-005` | **High** | **RESUELTO** | `crates/mesh-runtime/src/vm.rs` | Contabilidad incremental **`O(1)`** de pesos por ranura `(Value, weight, depth)` en pila y marcos locales. La velocidad con una `List<Int>` local de 8,000 elementos subió de **`0.0538 M instr/s` a `27.21 M instr/s` (`505x` más rápido)**. |
| `MESH-SEC-006` | **High** | **RESUELTO** | `crates/mesh-runtime/src/capability.rs`, `vm.rs`, `crates/mesh-core/src/types.rs` | La VM verifica en ejecución `CompiledFn::required_capabilities`, `CompiledFn::return_type` (`Value::matches_type`) y permisos de suscripción en `windows.*`, `ui.*`, `intelligence.*`, `music.controlRequested`, `music.listenQualified` y comodines `*`. |
| `MESH-SEC-007` | **Medium** | **RESUELTO (Parcial P0)** | `crates/mesh-runtime/src/vm.rs` | `dispatch_envelope` valida estructuralmente el payload entrante contra `handler.param_type` antes de ejecutar el handler, evitando que eventos mal tipados pongan en cuarentena (`Faulted`) a widgets sanos como `MiniPlayer`. |
| `MESH-WIN-001` / `002` & `FAB-001` & `QA-001` | **High / Medium** | **RESUELTO (Núcleo P0)** | `crates/mesh-windows/src/pipe.rs`, `crates/mesh-fabric/src/fabric.rs`, `crates/mesh-e2e/src/lib.rs` | `CreateFileW` añade `SECURITY_SQOS_PRESENT \| SECURITY_ANONYMOUS`; eliminado `FlushFileBuffers` bloqueante; deadline global verificado en cada iteración de `read_line_with_timeout`; `PIPE_REJECT_REMOTE_CLIENTS \| FILE_FLAG_FIRST_PIPE_INSTANCE` en test pipe; `impl Drop for Subscription`; `ensure_cli_bins` compatible con `--target-dir` y `--release`. |

---

## 2. Comparativa Reproducible de Rendimiento (`Release`: MESH 0.7.1 vs MESH 0.7.2)

| Benchmark (`Release`) | MESH 0.7.1 (Auditoría 01) | MESH 0.7.2 (Estabilizado) | Variación |
| :--- | ---: | ---: | :--- |
| Lex + Parse (`windows_music_observer.mesh`, 71 LOC) | `226.49 µs` | **`118.11 µs`** | `1.92x` más rápido |
| Compilación completa -> `.meshb` (71 LOC) | `698.75 µs` | **`340.23 µs`** | `2.05x` más rápido |
| Arranque en frío de VM (`MiniPlayer`) | `25.17 µs` | **`17.03 µs`** | `1.48x` más rápido |
| Throughput VM (bucle escalar limpio) | `25.28 M instr/s` | **`31.66 M instr/s`** | `+25.2%` |
| **Throughput VM Adversarial (`List<Int>` 8,000 elem. en local)** | **`0.0538 M instr/s` (`334.77 ms`)** | **`27.21 M instr/s` (`0.67 ms`)** | **`505x` más rápido (eliminada caída `470x`)** |
| Llamada a capacidad nativa Host | `0.43 µs` | **`0.43 µs`** | Sin sobrecarga añadida |
| `EventFabric` `8P/2C` (`40,000` eventos concurrentes) | `86,101 ev/s` | **`88,339 ev/s`** | Estable y sin fugas de `Subscription` |
| IPC Win32 Named Pipe (`media:toggle` / `status` JSON) | `p50: 50.80 µs / 71.60 µs` | **`p50: 39.00 µs / 63.30 µs`** | Sin bloqueo `FlushFileBuffers` + timeout anti *slow-drip* |

---

## 3. Suite de Regresión Añadida

Se incorporó [`crates/mesh-e2e/tests/tier6_p0_stabilization.rs`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-e2e/tests/tier6_p0_stabilization.rs) con **12 pruebas adversariales y de integración de subproceso real** (`p0_01` a `p0_12`), elevando la suite del workspace de **358 a 370 pruebas aprobadas** tanto en `debug` como en `release`.

---

## 4. Pendientes Planificados para Siguientes Iteraciones (Fases P1 y P3, fuera del alcance P0)

Tal como se acordó en la estrategia de estabilización:
- **Fase P1 (Completitud del Lenguaje):** `while`/`for`, `match` / desestructuración de `Option<T>`, indexación segura de `List<T>`, literal `i64::MIN`, enlace efectivo de las 13 funciones auxiliares en `stdlib/*.mesh` e importación de funciones `fn` entre módulos.
- **Fase P3 (Motor Real Unificado):** Conectar la ruta reactiva completa de módulos `.mesh` en `mesh host`, comando ligero `observed` en `Moodm.Agent.exe` y traits desacoplados en `mesh-intelligence`.
