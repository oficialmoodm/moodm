# MOODM MESH — Hoja de Ruta y Recomendaciones de Ingeniería Priorizadas

- **Auditoría:** `SOURCE CODE AUDIT 01`
- **Objetivo:** Convertir MESH 0.7.1 (prototipo funcional parcial con defectos bloqueantes) en un motor reactivo seguro, semánticamente consistente y apto para actuar como núcleo de Moodm
- **Fecha:** 2026-11-25

---

## Visión General de Fases de Remediación

```mermaid
flowchart LR
    P0["Fase P0 (Bloqueantes Inmediatos)\nSeguridad VM/Host + &&/|| + Tipos"] --> P1["Fase P1 (Lenguaje Nivel 2)\nBucles + Match Option + Listas + Stdlib"]
    P1 --> P2["Fase P2 (Runtime Nivel 3)\nVerificador .meshb + Heap O(1) + Fabric"]
    P2 --> P3["Fase P3 (Plataforma Nivel 4-5)\nUnificar mesh host + Pipe IPC + Traits IA"]
```

---

## Fase P0 — Corrección de Defectos Bloqueantes (Obligatoria antes de activar `MOODM_MESH_ENABLED=true`)

**Criterio de salida P0:** Cero caídas nativas (`0xC00000FD`/OOM) ante entradas hostiles, preservación semántica de operadores básicos y aislamiento real de capacidades.

1. **Eliminar Crash `STATUS_STACK_OVERFLOW` en VM y Parser (`MESH-SEC-001`, `MESH-SEC-003`):**
   - Añadir `max_value_depth: usize = 64` en `ResourceLimits` verificado en `MakeSome`, `MakeList` y `MakeRecord`.
   - Implementar `Drop` iterativo en `mesh_core::Value` y `mesh_lang::ast::Expr`.
   - Contabilizar altura acumulada del AST en bucles de operadores izquierdos/postfijos de `parser.rs` y sustituir `tokens.last().expect(...)` por retorno de `Diagnostic` si falta `TokenKind::Eof`.
2. **Cerrar Bypass de Capacidades en `emit` y Suscripciones `on` (`MESH-SEC-002`, `MESH-SEC-006`):**
   - Prohibir a módulos `.mesh`/`.meshb` publicar en `windows.*`; exigir capacidades explícitas para publicar y suscribirse a `music.*`, `intelligence.*` y `ui.*` tanto en `checker.rs` como en `vm.rs`/`supervisor.rs`.
   - Ignorar `sourceId` y `sessionEpoch` provenientes del payload del script; sellar el sobre en `vm.rs` con la identidad autenticada del módulo y particionar `active_epoch` por `(publisher_id, session_id)` en `EventFabric`.
3. **Corregir Miscompilación de `&&` y `||` (`MESH-COMP-001`):**
   - Reemplazar en `crates/mesh-bytecode/src/compiler.rs:555-574` la evaluación ansiosa por saltos condicionales con cortocircuito (`JumpIfFalse` para `&&`, salto condicional para `||`).
4. **Cerrar Huecos de Soundness del Sistema de Tipos y Colisión de Estado (`MESH-LANG-001`, `MESH-LANG-002`):**
   - Corregir `unwrapOr` en `checker.rs:1930-1962`: si el tipo interno del `Option` es `CheckType::Unknown`, usar `ty_def` como tipo concreto esperado y retornado (rechazando `Unknown` como comodín universal de salida).
   - Separar `vm.streams: BTreeMap<String, Value>` de `vm.widget_states: BTreeMap<(String, String), Value>` indexado por `(widget_name, field_name)`.
5. **Blindar `mesh host` contra OOM y revocación de `--read-only` (`MESH-HOST-001`):**
   - Reemplazar `stdin.lock().lines()` por lectura acotada de máximo `4 KiB` por línea, cambiar `mpsc::channel()` por `mpsc::sync_channel(64)` e impedir que `setReadOnly: false` anule el flag CLI `--read-only`.
6. **Acotar `vm.logs`, `vm.emitted_events` y claves de `Record` (`MESH-SEC-004`):**
   - Usar `VecDeque` con capacidad fija, drenarlos en cada ciclo de `RuntimeSupervisor` y sumar `type_name.len()` + `k.len()` al peso de memoria.

---

## Fase P1 — Completitud Semántica del Lenguaje (Alcanzar Nivel 2 Sólido)

**Criterio de salida P1:** Los programas de `examples/` y nuevos widgets reales se escriben sin hacks ni valores falsos hardcodeados.

1. **Desestructuración segura de `Option<T>` (`if let Some(x) = expr { ... } else { ... }` o `match`):**
   - Elimina la imposibilidad actual de extraer `Record`s opcionales (que obligó a hardcodear `120.0` en `examples/pulse_history_intelligence.mesh:24`).
2. **Iteración acotada por combustible (`for item in list` y `while cond`):**
   - La VM ya posee `Jump`, `JumpIfFalse` y contabilización estricta de `fuel`; añadir `while` y `for ... in` en `lexer`/`parser`/`checker`/`ir`/`compiler` convierte a MESH en un lenguaje realmente expresivo manteniendo terminación garantizada por `max_fuel`.
3. **Operaciones completas sobre `List<T>` y literales enteros:**
   - Añadir indexación segura `list.get(i) -> Option<T>`, concatenación/construcción funcional y soporte para `i64::MIN` (`-9223372036854775808`) plegando el signo unario en el parser/lexer.
   - Definir semántica reactiva real para `stream` (permitir actualización controlada o transformadores declarativos sobre tópicos, en lugar de ser una constante inmutable).
4. **Unificar la Biblioteca Estándar y compilación multi-módulo (`MESH-ARCH-001`):**
   - Hacer que `stdlib/*.mesh` se compilen y enlacen realmente en el preludio (haciendo operativas las 13 funciones helper hoy rotas) y registrar `ast.functions` en `StdlibSignatures::register_mesh_ast` generando llamadas inter-módulo verificadas.

---

## Fase P2 — Endurecimiento de Runtime, Bytecode y `EventFabric` (Alcanzar Nivel 3)

**Criterio de salida P2:** Complejidad `O(1)` por instrucción en la VM, verificación formal de `.meshb` en carga y cero pérdida de eventos calificados bajo contrapresión.

1. **Contabilidad incremental `O(1)` de memoria en la VM (`MESH-SEC-005`):**
   - Sustituir el re-escaneo recursivo `check_heap_limits()` en cada instrucción por un contador incremental de bytes/nodos por instancia VM y añadir presupuesto global de fuel por llamada a `RuntimeSupervisor::step_all()`.
2. **Verificador estático de Bytecode `.meshb` en carga (`MESH-SEC-006`):**
   - Verificar fronteras de funciones (`entry_pc..end_pc`), prohibir saltos entre funciones distintas, comprobar `CompiledFn::required_capabilities` contra `CapabilityPolicy`, validar `return_type` en `Return` y asociar capacidades obligatorias en `StdlibRegistry` para que `cap: None` nunca eluda permisos.
3. **Aislamiento de fallos en `RuntimeSupervisor` (`MESH-SEC-007`):**
   - Validar el tipo del `EventEnvelope.payload` antes de invocar el handler `on` (descartando eventos mal formados sin dejar `Faulted` al widget receptor) y tratar `NaN` en comparaciones relacionales conforme a IEEE 754 (`false`).
4. **Correcciones de concurrencia y ciclo de vida en `EventFabric` (`MESH-FAB-001`):**
   - Implementar `Drop` en `Subscription` para auto-desuscribir colas huérfanas.
   - Confirmar deduplicación de `listenQualified` **después** de asegurar entrega (o usar clave única por reproducción `play_instance_id` en vez de `"st:<session_id>:<trackId>"` para permitir repeticiones legítimas).
   - Respetar `FabricConfig::default_max_queue_len`, exigir `sequence > 0` o asignar secuencia monotónica automática por productor, y particionar `PlaybackSnapshot` por `session_id`.

---

## Fase P3 — Integración Nativa, Rendimiento IPC y Extensibilidad IA (Rumbo a Niveles 4 y 5)

1. **Eliminar el Split-Brain en `mesh host`:**
   - Conectar `RuntimeSupervisor` con un `HostCapabilityRouter` real (sin sesión simulada `"Midnight City"` en producción), haciendo que los eventos del `MoodmPipeAdapter` fluyan realmente por `windows_music_observer.mesh` -> `mini_player_widget.mesh` -> `project_widget()`.
2. **Endurecer y optimizar el puente Win32 Named Pipe (`MESH-WIN-001`, `MESH-WIN-002`):**
   - Añadir `SECURITY_SQOS_PRESENT | SECURITY_ANONYMOUS` en `CreateFileW`, ocultar `IsolatedTestPipeServer` detrás de `#[cfg(test)]`, eliminar `FlushFileBuffers` bloqueante, comprobar timeout global en cada iteración de lectura, y añadir un comando ligero `observed` en `Moodm.Agent` (reduciendo la latencia de sondeo de `652 ms` a `< 0.2 ms`) con pool multi-instancia y ACL del SID actual.
3. **Desacoplar `mesh-core` y abrir `mesh-intelligence`:**
   - Extraer `json` y `sha256` únicos a `mesh-core` (eliminando las 3 copias de JSON y 2 de SHA-256), alinear el cálculo de `TrackId` con `MoodmDatabase.cs`, acotar todas las colecciones en RAM con LRU, corregir el sesgo de `PulseUndertoneHint::default()` y definir traits `PulseProvider` / `MemoryBackend` desacoplados del hilo de la VM para permitir modelos locales/remotos reales en futuras versiones.
4. **Saneamiento de la suite de pruebas (`MESH-QA-001`):**
   - Corregir `ensure_cli_bins()` para respetar `--target-dir` y `--release`, añadir tests de integración reales sobre el proceso `mesh host`, y reemplazar los tests tautológicos/duplicados de Tiers 1–4 por las pruebas de regresión adversariales de esta auditoría.
