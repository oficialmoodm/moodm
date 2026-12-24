# MOODM MESH — Auditoría de Calidad y Cobertura de Pruebas (Fase J)

- **Auditoría:** `SOURCE CODE AUDIT 01`
- **Resultado base verificado:** `358 aprobadas, 0 fallidas, 0 ignoradas` (`cargo test --workspace --all-targets`)
- **Fecha:** 2026-11-25

---

## 1. Desglose Exacto de las 358 Pruebas Existentes

| Crate / Suite | Archivo(s) | Nº Tests | Naturaleza Real de las Pruebas | Calidad Evaluada |
| :--- | :--- | ---: | :--- | :---: |
| `mesh-core` | `src/*.rs` (`#[cfg(test)]`) | 7 | Tests unitarios básicos de `Span`, `Capability::from_str`, igualdad de `Value` y formato de `Diagnostic` | Media |
| `mesh-lang` | `tests/compiler_tests.rs` | 17 | Lexing, parsing, errores simples de tipos y compilación de los 3 archivos `examples/*.mesh` | Media |
| `mesh-bytecode` | `tests/bytecode_tests.rs` | 9 | Ida y vuelta `.meshb`, corrupción de magic/SHA-256/versión, truncado y saltos fuera de rango | Buena |
| `mesh-fabric` | `tests/fabric_tests.rs` | 12 | Publicación/suscripción básica, prioridades, coalescing visual, epoch y circuit breaker | Media-Buena |
| `mesh-runtime` | `tests/vm_tests.rs` | 10 | Aritmética, fuel, límite de recursión, denegación básica de capacidad y proyección de widget | Media |
| `mesh-windows` | `src/*.rs` (`#[cfg(test)]`) | 13 | Parser JSON RFC 8259, selector de sesiones, modo read-only y mock Win32 pipe | Buena |
| `mesh-intelligence` | `src/*.rs` (`#[cfg(test)]`) | 11 | Clasificación heurística Pulse, dedup en memoria, Undertone y `MoodmHostRouter` | Media |
| `mesh-cli` | `src/host.rs`, `bench.rs` | 6 | Parseo unitario de cadenas JSON de entrada y formateo de sobres salientes | Baja-Media |
| `mesh-e2e` (Tier 1) | `tests/tier1_language_vm.rs` | 105 | Pruebas CLI de caja negra invocando `mesh check`, `compile`, `run`, `inspect` | **Baja-Media (Inflada)** |
| `mesh-e2e` (Tier 2) | `tests/tier2_fabric_supervisor.rs` | 105 | Pruebas repetitivas de parámetros sobre `EventFabric` y `RuntimeSupervisor` | **Media (Muy redundante)** |
| `mesh-e2e` (Tier 3) | `tests/tier3_windows_intelligence.rs` | 24 | Mock Named Pipe + `MoodmHostRouter` + `Intelligence` | **Media (Con tautologías)** |
| `mesh-e2e` (Tier 4) | `tests/tier4_cli_e2e_soak.rs` | 12 | CLI `repl`, `bench`, roundtrip de artefactos y mini-soak de 250 ms | Media |
| `mesh-e2e` (Tier 5a) | `tests/tier5_adversarial_fabric.rs` | 15 | Concurrencia de hilos, dedup y desbordamiento de colas en `EventFabric` | Buena |
| `mesh-e2e` (Tier 5b) | `tests/tier5_adversarial_vm.rs` | 12 | Fuzzing acotado de cabeceras `.meshb`, `NaN` no canónico, `TrailingBytes` y fuel | Buena |
| **TOTAL** | **18 suites** | **358** | — | **5.5 / 10** |

---

## 2. Por Qué `358/358` Pruebas Aprobadas No Detectaron los Defectos Críticos

La auditoría confirma la preocupación central del equipo: **gran parte de los Tiers 1–4 fueron escritos alrededor del camino feliz de la implementación existente**, inflando el conteo numérico mediante variaciones triviales mientras áreas enteras de producción tienen **0% de cobertura**.

### 2.1. Aserciones tautológicas, superficiales y tests duplicados verificados en código
1. **Tautología lógica literal (`crates/mesh-e2e/tests/tier1_language_vm.rs:766-768`, `t1_055`):**
   - El código `.mesh` bajo prueba evalúa `isSome(snap) || isNone(snap)` y el test comprueba únicamente que retorna `true` — una tautología booleana imposible de fallar aunque el puente Windows esté completamente roto.
2. **Test que valida su propio literal local en vez de la respuesta del sistema (`crates/mesh-e2e/tests/tier3_windows_intelligence.rs:284-292`, `t3_09_mesh_module_reads_windows_active_session`):**
   - Llama a `let snap = windows.activeMediaSession()`, **descarta `snap` salvo `isSome(snap)`**, construye un literal `SessionSnapshot { title: "Fallback", ... }` local, aplica `unwrapOr(Some(fb), fb)` sobre su propio `Some(fb)` y afirma que `title == "Fallback"`. El test pasaría aunque `activeMediaSession()` devolviera campos corruptos o vacíos.
3. **Seis pruebas idénticas de `mesh e2e` en Tier 4 (`crates/mesh-e2e/tests/tier4_cli_e2e_soak.rs:251-320`, `t4_07` a `t4_10` + `tier3`):**
   - Ejecutan repetidamente `run_e2e_harness(None)` verificando otra vez las mismas banderas booleanas del arnés simulado.
4. **Comprobaciones por subcadena en salida CLI (`tier1_language_vm.rs`):**
   - Decenas de tests negativos solo comprueban `stderr.contains("error")` o `!output.status.success()`, sin verificar el código de diagnóstico (`E1xxx`/`E2xxx`) ni la línea/columna, por lo que un fallo por motivo equivocado pasa el test.

### 2.2. Áreas críticas con 0% de cobertura real
- **`run_host_daemon` (`crates/mesh-cli/src/host.rs:407-793`):** **0 pruebas de integración en todo el workspace Rust.** Es el comando principal que ejecuta Electron en producción (`mesh.exe host`), pero los 6 tests de `host.rs` solo prueban funciones puras de parseo/formateo de strings, dejando sin probar el bucle de `stdin`, el hilo `mpsc`, los bloqueos del pipe y el manejo de `setReadOnly`.
- **Cortocircuito de `&&` y `||` con efectos secundarios o guardas de división:** **0 tests** en los 358 casos; todas las pruebas de `&&`/`||` evaluaban literales puros (`true && false`), ocultando la miscompilación crítica (`MESH-COMP-001`).
- **Autorización de `emit` y aislamiento de tópicos en `on`:** **0 tests negativos** intentando emitir `windows.sessionChanged` o suscribirse a `intelligence.*` desde un módulo sin permisos (`MESH-SEC-002`, `MESH-SEC-006`).
- ** Interacción entre `stream` y `widget state`:** Ningún test definió un `stream` y un campo `state` con el mismo identificador (`MESH-LANG-002`).
- **Expresiones profundas asociativas por la izquierda (`1 + 1 + ...`) y `Value` anidados en runtime (`MakeSome` en bucle):** **0 tests** en pila acotada de 1 MiB (`MESH-SEC-001`, `MESH-SEC-003`).

---

## 3. Defecto Propio en la Infraestructura de Pruebas (`MESH-QA-001`)

- **Archivo y líneas:** [`crates/mesh-e2e/src/lib.rs:104-158`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-e2e/src/lib.rs#L104-L158) (`ensure_cli_bins` / `workspace_target_dir`)
- **Descripción:**
  1. `workspace_target_dir()` lee únicamente la variable de entorno `CARGO_TARGET_DIR` y cae por defecto a `<workspace>/target`. Si un entorno CI o auditor ejecuta `cargo test --target-dir C:\tmp\isolated`, `cargo` no exporta `CARGO_TARGET_DIR` al proceso de test: `ensure_cli_bins()` compila en `<workspace>/target/debug` o falla provocando la caída masiva de **93 tests CLI** *(reproducido exactamente durante esta auditoría)*.
  2. `ensure_cli_bins()` ejecuta siempre `cargo build -p mesh-cli` **sin `--release`** y busca `target/debug/mesh.exe` (`lib.rs:116`), incluso cuando la suite se ejecuta con `cargo test --release`, testeando un binario debug distinto al perfil solicitado.
- **Discrepancia documental asociada:** [`docs/TEST_INFRA.md:4,8`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/docs/TEST_INFRA.md#L4-L8) declara falsamente que `mesh-e2e` no depende de crates internos.

---

## 4. Casos Independientes y Adversariales Creados y Ejecutados en la Auditoría

Sin alterar ni un byte de `outputs/moodm/mesh/`, ejecutamos en un arnés externo aislado **13 casos independientes de verificación semántica y adversarial**, cuyos resultados reales destaparon los defectos bloqueantes documentados:

| Caso Independiente | Resultado Esperado (Lenguaje Sano / VM Segura) | Resultado Real Obtenido en MESH 0.7.1 | Veredicto |
| :--- | :--- | :--- | :---: |
| `POC-1`: `emit windows.sessionChanged(epoch: 999999999)` con `CapabilityPolicy::empty()` | Rechazado con `CapabilityDenied`; `active_epoch` intacto | **Aceptado (`Ok(Void)`)**; `active_epoch = 999999999`; Spotify real bloqueado con `RejectedStaleEpoch` | **FALLO CRÍTICO** |
| `POC-3`: `.meshb` con `14,000` `MakeSome` (`weight <= 16384`, `fuel <= 100k`) en hilo de 1 MiB | Rechazado por límite de profundidad de valor sin caer | **Crash nativo del proceso `0xC00000FD` (`STATUS_STACK_OVERFLOW`)** | **FALLO CRÍTICO** |
| `EXTRA-A`: `fn main() -> Int { let bad: Int = unwrapOr(None, "TYPE_CONFUSION_STRING"); bad }` | Error de tipos en compilación (`E2xxx`) | **Compiló sin errores** y devolvió `Ok(String("TYPE_CONFUSION_STRING"))` | **FALLO CRÍTICO** |
| `EXTRA-C`: `let denom = 0; denom != 0 && (100 / denom > 5)` | Retorna `Ok(Bool(false))` por cortocircuito | **Abortó con `Err(DivisionByZero)`** | **FALLO CRÍTICO** |
| `POC-5`: `stream title: Int = 99999` + `widget { state { title: String = "Hello" } }` | Ámbitos aislados (`state.title == "Hello"`) | **Colisión y confusión de tipos:** `project_widget` emitió `Int(99999)` en prop `String` | **FALLO CRÍTICO** |
| `EXTRA-E`: `1 + 1 + ... + 1` (`30,000` términos) en `mesh_lang::parse` | Error `MAX_PARSE_DEPTH` limpio | **Crash nativo del proceso `0xC00000FD` (`STATUS_STACK_OVERFLOW`)** | **FALLO ALTO** |
| `EXTRA-D`: String local de `1 MiB` + `200 x log(s)` bajo `ResourceLimits::default()` | Bloqueado por `MemoryLimitExceeded` | **Alojó `200.0 MiB` de RAM no contabilizada usando solo `758` de fuel** | **FALLO ALTO** |
| `POC-4a`: Llamar `music.isQualifiedListen(35000, 180000)` definida en `stdlib/music.mesh` | Compila y devuelve `Bool(true)` | **Rechazado con `E2014: undefined module function`** (`stdlib/*.mesh` ignorados) | **FALLO ALTO** |
| `POC-4b`: Llamar `my.lib.addPair(p)` entre dos módulos vía `compile_modules` | Compila y devuelve `Int(30)` | **Rechazado con `E2014`** (`register_mesh_ast` ignora funciones) | **FALLO ALTO** |
| `POC-7`: `.meshb` con `return_type: Int` y `required_capabilities: [MediaControl]` devolviendo `String` sin permisos | Rechazado por verificador `.meshb` y por `CapabilityDenied` | **Ejecutó sin permisos y devolvió `Ok(String(...))`** | **FALLO ALTO** |
| `POC-6:i64_min`: Literal `-9223372036854775808` (`i64::MIN`) | Compila como `Int(i64::MIN)` | **Rechazado con `E1005` overflow** | **FALLO MEDIO** |
| `POC-6:list_index`: `let xs = [10, 20]; xs[0]` | Indexa lista o da error claro de operador `[]` no soportado | En bloque no final se parsea silenciosamente como `xs` seguido del literal `[0]` | **FALLO MEDIO** |
| `BENCH-ADV`: Bucle VM con `List<Int>` de `8,000` elem. en variable local | Degradación `O(1)` (~`25 M instr/s`) | **Cae `470x` a `0.0538 M instr/s`** por re-escaneo completo del heap en cada instrucción | **FALLO ALTO** |
