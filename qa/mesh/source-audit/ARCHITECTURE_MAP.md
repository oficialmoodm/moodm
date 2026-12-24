# MOODM MESH — Mapa de Arquitectura e Inventario Estático (Fase A y Fase H)

- **Auditoría:** `SOURCE CODE AUDIT 01`
- **Alcance exclusivo:** `outputs/moodm/mesh/` (con verificación puntual de contratos IPC externos en `outputs/moodm/windows/Moodm.Agent` y `outputs/moodm/windows/Moodm.Core`)
- **Fecha:** 2026-11-25
- **Regla de no modificación:** **CUMPLIDA** (0 bytes alterados sobre los 83 archivos fuente, pruebas, manifiestos, ejemplos y documentación del workspace)

---

## 1. Inventario Cuantitativo del Workspace

El workspace Rust en [`outputs/moodm/mesh/Cargo.toml`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/Cargo.toml) (`resolver = "2"`, `edition = "2021"`, `version = "0.1.0"`, reportado externamente como `MESH 0.7.1`) consta de **9 crates**, **62 archivos `.rs`** (**35,883 líneas de código Rust** totales: **22,847 LOC** en `src/` y **13,036 LOC** en `tests/` dedicados, incluyendo pruebas `#[cfg(test)]` inline dentro de `src/`), **4 archivos `stdlib/*.mesh`** (173 LOC), **3 ejemplos `examples/*.mesh`** (158 LOC) y **13 documentos `.md`**.

**Dependencias externas (`Cargo.lock`):** **0 crates de terceros**. Todo el stack (lexer, parser, chequeador de tipos, serializador binario, SHA-256 FIPS 180-4, generador de entropía SplitMix64, JSON parser/serializer, FFI Win32 `kernel32.dll` y arnés CLI) está escrito manualmente sobre `std`.

| Crate | Archivos `src/` | LOC `src/` (total) | LOC `#[cfg(test)]` inline | Archivos `tests/` | LOC `tests/` | `unsafe` (prod) | `.unwrap()` (prod) | `.expect()` (prod) | `panic!` / `todo!` (prod) | Ítems `pub` |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `mesh-core` | 7 | 1,672 | 186 | 0 | 0 | 0 | 0 | 1 | 0 / 0 | 79 |
| `mesh-lang` | 8 | 5,994 | 0 | 1 | 541 | 0 | 2 | 2 *(+53 helper)* | 0 / 0 | 79 |
| `mesh-bytecode` | 6 | 2,310 | 0 | 1 | 809 | 0 | 29 | 0 | 0 / 0 | 37 |
| `mesh-fabric` | 5 | 1,574 | 0 | 1 | 872 | 0 | 0 | 26 | 0 / 0 | 94 |
| `mesh-runtime` | 7 | 2,786 | 0 | 1 | 1,273 | 0 | 38 | 9 | 0 / 0 | 114 |
| `mesh-windows` | 5 | 2,568 | 581 | 0 | 0 | **23** | 0 | 20 | 0 / 0 | 119 |
| `mesh-intelligence` | 6 | 2,713 | 637 | 0 | 0 | 0 | 0 | 0 | 0 / 0 | 133 |
| `mesh-cli` | 7 | 2,435 | 287 | 0 | 0 | 0 | 16 | 11 *(+1 `expect_err`)* | 0 / 0 | 27 |
| `mesh-e2e` | 1 | 795 | 0 | 6 | 7,850 | **9** | 0 | 12 | 0 / 0 | 33 |
| **TOTAL** | **52** | **22,847** | **1,691** | **10** | **11,345** | **32** | **85** | **81** | **0 / 0** | **715** |

> [!NOTE]
> En `mesh-lang/src/parser.rs` aparecen 55 llamadas textuales a `.expect(...)`, de las cuales **53** corresponden al método interno `Parser::expect(&mut self, expected: &TokenKind) -> Result<&Token, Diagnostic>` (que devuelve `Result` sin abortar) y solo **2** corresponden a `Option::expect` susceptibles de pánico (`parser.rs:46` y `parser.rs:1544`). En `mesh-cli/src/bench.rs:189` aparece 1 llamada a `.expect_err(...)` en ruta activa del comando `mesh bench`.

---

## 2. Grafo Real de Dependencias (DAG) y Acoplamientos

No existen ciclos formales en Cargo (que los prohíbe en compilación), pero existen **inversiones de responsabilidad y acoplamientos transversales graves**:

```mermaid
flowchart TD
    CORE["mesh-core (tipos, Value, Capability, Span, Diagnostic)"]
    LANG["mesh-lang (lexer, parser, AST, checker, stdlib_sigs, IR)"]
    BC["mesh-bytecode (compiler IR->BC, codec .meshb, SHA-256)"]
    FAB["mesh-fabric (EventFabric, Envelope, Snapshot, Dedup, Breaker)"]
    RT["mesh-runtime (Vm, ResourceLimits, CapabilityPolicy, StdlibRegistry, Supervisor)"]
    WIN["mesh-windows (Win32 Named Pipe FFI, JSON parser, PlaybackSessionSelector)"]
    INT["mesh-intelligence (History, Pulse, Memory, Undertone, MoodmHostRouter)"]
    CLI["mesh-cli (binario mesh: check/compile/run/inspect/bench/repl/host)"]
    E2E["mesh-e2e (arnés E2E + Tiers 1..5)"]

    LANG --> CORE
    BC --> CORE
    BC --> LANG
    FAB --> CORE
    RT --> CORE
    RT --> BC
    RT --> FAB
    WIN --> CORE
    WIN --> FAB
    INT --> CORE
    INT --> FAB
    INT --> RT
    INT --> WIN
    CLI --> CORE
    CLI --> LANG
    CLI --> BC
    CLI --> FAB
    CLI --> RT
    CLI --> WIN
    CLI --> INT
    E2E --> CORE
    E2E --> LANG
    E2E --> BC
    E2E --> FAB
    E2E --> RT
    E2E --> WIN
    E2E --> INT
    E2E --> CLI
```

### Defectos estructurales de arquitectura en el grafo

1. **`mesh-core` contaminado con semántica de producto Moodm (`crates/mesh-core/src/capability.rs:12-62`, `types.rs:17-29`):**
   - Un crate de tipos base de un lenguaje de propósito reactivo codifica de forma rígida permisos específicos de la aplicación (`Capability::PulseRead`, `Capability::UndertoneRead`, `Capability::HistoryWrite`, `Capability::MemoryRead`, `Capability::MemoryWrite`) y prioridades de UI multimedia (`Priority::Control`, `Priority::Visual`, `Priority::Background`). Es imposible añadir un dominio nuevo sin recompilar los 9 crates desde `mesh-core`.
2. **Acoplamiento excesivo en `mesh-intelligence` (`crates/mesh-intelligence/Cargo.toml:8-12`):**
   - En lugar de ser una librería pura de dominio consumida por un adaptador host, `mesh-intelligence` depende simultáneamente de `mesh-runtime` (la VM) y de `mesh-windows` (el cliente Win32 Named Pipe), fusionando en `MoodmHostRouter` (`router.rs:42-52`) el enrutador de capacidades de la VM, los almacenes en memoria de inteligencia y el puente IPC de Windows.
3. **`mesh-cli` convertido en crate híbrido librería + binario (`crates/mesh-cli/src/lib.rs:1-3`):**
   - Expone todos sus submódulos internos como `pub mod` únicamente para que `mesh-e2e` importe `mesh_cli::bench` directamente, diluyendo la frontera de API pública.
4. **Falsa declaración arquitectónica en `docs/TEST_INFRA.md:4,8`:**
   - La documentación afirma textualmente que `mesh-e2e` posee *"cero dependencias internas directas salvo compilación workspace"* para actuar como caja negra pura. En realidad, [`crates/mesh-e2e/Cargo.toml:8-16`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-e2e/Cargo.toml#L8-L16) importa directamente **los 8 crates internos** del workspace.
5. **Split-Brain en `mesh host` (`crates/mesh-cli/src/host.rs:407-793`):**
   - El demonio de producción `mesh host` (integrado con Electron) instancia un `RuntimeSupervisor` + `EventFabric`, pero **no conecta `MoodmHostRouter` ni despacha eventos reales a través de módulos `.mesh`**. Carga `mini_player_widget.meshb` únicamente para leer dos constantes de texto (`title` y `playing` en `host.rs:762-789`), mientras que el sondeo del pipe y los controles multimedia (`host.rs:710`) se ejecutan directamente en Rust imperativo, puenteando por completo el lenguaje MESH.

---

## 3. Estado Real vs. Stubs, Simulaciones y Código Decorativo

| Componente | Lo que aparenta / documenta | Realidad verificada en código fuente | Clasificación |
| :--- | :--- | :--- | :--- |
| `stdlib/*.mesh` (4 archivos, 173 LOC) | Biblioteca estándar escrita en MESH (`music`, `windows`, `intelligence`, `widgets`) | **Decorativos / Nunca cargados.** Ningún crate lee `stdlib/*.mesh`. Las firmas reales están hardcodeadas en Rust (`stdlib_sigs.rs`), y las **13 funciones helper `.mesh`** (`music.isQualifiedListen`, `windows.hasSession`, etc.) fallan al compilar con `E2014` (`undefined function`). | **Decorativo / Desconectado** |
| `mesh-intelligence` (`pulse.rs`, `undertone.rs`, `memory.rs`, `history.rs`) | Motor "Intelligence Core" de análisis emocional, memoria contextual y UNDERTONE | **100% heurísticas deterministas en RAM y búsqueda de subcadenas ASCII** (`title.to_ascii_lowercase().contains("rain")` coincide con `"Train"`). Cero ML, cero embeddings, cero DSP de audio y **cero persistencia en disco/SQLite** (todo se pierde al cerrar el proceso). | **Heurístico en RAM (Sin persistencia ni IA)** |
| `MoodmHostRouter::new_simulated` (`router.rs:133-150`) | Modo sin pipe Windows | Fabrica silenciosamente una sesión falsa de `"Spotify"` reproduciendo `"Midnight City"` de `"M83"` (`position_ms: 45_000`), haciendo que consultas `windows.activeMediaSession()` devuelvan datos ficticios si no se inicializó con pipe real. | **Simulación implícita peligrosa** |
| `mesh host` (`crates/mesh-cli/src/host.rs:647-790`) | Host daemon del runtime MESH para Electron | Ejecuta el bucle IPC `MoodmPipeAdapter` -> JSON stdout directamente en Rust; usa `NoopHostRouter` para la VM (`supervisor.rs:84`) y solo lee 2 strings estáticos del widget `.meshb`. | **Puente Rust directo (VM casi testimonial)** |
| `examples/pulse_history_intelligence.mesh:22-25` | Ejemplo oficial de integración con UNDERTONE | Como MESH carece de `match` o `unwrap` polimórfico sobre `Option<UndertoneSnapshot>`, el propio ejemplo oficial finge la lectura con `let bpmVal = if isSome(ut) { 120.0 } else { 0.0 }` descartando el registro devuelto por el host. | **Workaround por carencia del lenguaje** |
| Concurrencia asíncrona en VM (`SpawnTask` / `AwaitTask` / `CancelTask`) | Tareas asíncronas en la VM | `SpawnTask` **no ejecuta código asíncrono ni corrutinas**: evalúa la expresión **síncronamente antes** de `SpawnTask`, envuelve el `Value` ya calculado en `TaskState::Completed(val)` (`vm.rs:766-777`) y `AwaitTask` solo extrae ese valor. | **Stub síncrono disfrazado de async** |

---

## 4. Duplicación Sistemática entre Crates

La política de "cero dependencias externas" sin extraer utilidades comunes en `mesh-core` ha provocado duplicación crítica con **divergencias semánticas reales**:

1. **Cuadruplicación de la Biblioteca Estándar (4 fuentes desincronizadas):**
   - [`stdlib/*.mesh`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/stdlib) (archivos `.mesh` ignorados con 13 funciones fantasma).
   - [`crates/mesh-lang/src/stdlib_sigs.rs`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-lang/src/stdlib_sigs.rs) (firmas y capacidades estáticas del compilador).
   - [`crates/mesh-runtime/src/stdlib.rs`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/stdlib.rs) + [`capability.rs`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/capability.rs) (tabla `canonical_intrinsic_capability` repetida manualmente).
   - [`crates/mesh-intelligence/src/router.rs`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-intelligence/src/router.rs) (despachador `match (module, func)` con validación manual de argumentos).
2. **Triplicación de bindings FFI Win32 y manejo de Named Pipes:**
   - [`crates/mesh-windows/src/pipe.rs:716-775`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-windows/src/pipe.rs#L716-L775) (cliente + `IsolatedTestPipeServer` en producción).
   - [`crates/mesh-e2e/src/lib.rs:514-570`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-e2e/src/lib.rs#L514-L570) (`MockNamedPipeServer` reimplementado con `extern "system"` propio).
3. **Triplicación de constructores/escapado JSON manual y SHA-256:**
   - JSON implementado por separado en [`crates/mesh-windows/src/json.rs`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-windows/src/json.rs) (parser completo + serializer), [`crates/mesh-cli/src/host.rs:281-405`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-cli/src/host.rs#L281-L405) (extractor ad-hoc `extract_json_string_field` que corrompe escapes `\"` + `escape_json` propio) y [`crates/mesh-cli/src/main.rs:509-519`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-cli/src/main.rs#L509-L519) (segundo `escape_json` distinto que ni siquiera escapa caracteres de control `< 0x20`).
   - SHA-256 duplicado entre [`crates/mesh-bytecode/src/hash.rs`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-bytecode/src/hash.rs) y [`crates/mesh-intelligence/src/history.rs:644-725`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-intelligence/src/history.rs#L644-L725) (con divergencia frente a [`Moodm.Core/Data/MoodmDatabase.cs:660`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/windows/Moodm.Core/Data/MoodmDatabase.cs#L660) cuando `Artist` contiene `" — "` y `selector.rs:158` separa `Album`, cambiando el `TrackId` calculado).
4. **Cuadruplicación de helpers de extracción `Record` (`field_str` / `field_int` / `rec`):**
   - Copiados en `mesh-runtime/src/vm.rs:1244`, `mesh-windows/src/adapter.rs:479`, `mesh-intelligence/src/router.rs:574` y `mesh-cli/src/host.rs:782`.

---

## 5. Código Muerto, Configuraciones Ignoradas e Interfaces Sobredimensionadas

1. **`PlaybackTracker` completamente muerto (`crates/mesh-intelligence/src/history.rs:163-317`):** ~155 líneas exportadas (`pub struct PlaybackTracker`) con tests unitarios propios, pero jamás instanciadas por `MoodmHostRouter`, `mesh-cli`, `mesh-runtime` ni `mesh-windows` (que implementa su propio rastreador incompatible en `adapter.rs`).
2. **Funciones públicas sin consumidores en `selector.rs`:** `normalize_source_id` (`selector.rs:120`) e `is_playback_active` (`selector.rs:167`) nunca se invocan fuera de sus propios tests.
3. **`FabricConfig::default_max_queue_len` ignorado (`crates/mesh-fabric/src/fabric.rs:278, 444`):** Se almacena en `self.config` pero `subscribe()` usa `SubscriptionConfig::max_queue_len` (fijo en `256` por defecto) sin consultar jamás `self.config.default_max_queue_len`.
4. **`CompiledModule::flags` y `CompiledFn::return_type` / `required_capabilities` sin efecto en ejecución:** Se codifican y decodifican en `.meshb`, pero la VM jamás verifica ni el tipo de retorno ni las capacidades requeridas por función al ejecutar `Call` o `call_function` (`vm.rs:556-594, 725-738`).
5. **Superficie `pub` excesiva (`715` ítems `pub`):** Destaca la exposición en el binario de producción de [`pub struct IsolatedTestPipeServer`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-windows/src/lib.rs#L13) (`pipe.rs:1058`), un servidor Win32 Named Pipe con `NULL` DACL sin `#[cfg(test)]`.

---

## 6. Auditoría de `unsafe`, `unwrap()`, `expect()`, `panic!` y `todo!`

- **`panic!` / `todo!` / `unimplemented!` en producción:** **0 ocurrencias** (excelente disciplina superficial).
- **Bloques `unsafe` (32 totales: 23 en `mesh-windows/src/pipe.rs`, 9 en `mesh-e2e/src/lib.rs`):**
  - Concentrados exclusivamente en llamadas FFI a `kernel32.dll` (`CreateFileW`, `ReadFile`, `WriteFile`, `PeekNamedPipe`, `FlushFileBuffers`, `WaitNamedPipeW`, `CreateNamedPipeW`, `CloseHandle`).
  - No hay aritmética de punteros arbitraria ni `transmute` en la VM, compilador ni bytecode; sin embargo, existen riesgos operativos graves en las banderas Win32 usadas (ausencia de `SECURITY_SQOS_PRESENT | SECURITY_ANONYMOUS` en cliente y `NULL` DACL + ausencia de `PIPE_REJECT_REMOTE_CLIENTS` en servidor de test exportado; ver [`SECURITY_FINDINGS.md`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/qa/mesh/source-audit/SECURITY_FINDINGS.md)).
- **`unwrap()` y `expect()` en código de producción (85 `unwrap()` + 81 `expect()`):**
  - **`mesh-lang/src/parser.rs:46`:** `tokens.last().expect("tokens always ends with Eof")` — **pánico real** invocable desde API pública con `mesh_lang::parse(&[], "x.mesh")`.
  - **`mesh-bytecode/src/compiler.rs` (29 `unwrap()`):** Asumen invariantes del AST/IR; si se construye un `IrModule` programáticamente o cambia una fase previa, provocan pánico en lugar de devolver `CompileError`.
  - **`mesh-runtime/src/vm.rs` (36 `unwrap()` en `frames.last_mut().unwrap()`):** Aunque hoy están precedidos por chequeos de `frames.is_empty()`, cualquier refactor menor convierte un error de bytecode en caída del proceso host.
  - **`mesh-fabric` (26 `expect("... poisoned")`), `mesh-windows` (20 `expect("... lock")`), `mesh-runtime` (9 `expect`), `mesh-cli/src/host.rs` (6 `unwrap()` sobre `Mutex`):** Envenenamiento en cascada (*Mutex poisoning*). Si cualquier hilo sufre un pánico mientras sostiene un lock de `EventFabric` o `MoodmHostRouter`, todos los demás hilos del proceso abortan en cadena.
