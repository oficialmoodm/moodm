# MOODM MESH — Hallazgos de Seguridad, Máquina Virtual, Aislamiento y Windows Bridge (Fases D, F y G)

- **Auditoría:** `SOURCE CODE AUDIT 01`
- **Alcance:** `mesh-runtime`, `mesh-bytecode`, `mesh-lang`, `mesh-fabric`, `mesh-windows`, `mesh-cli` (`host.rs`) y frontera IPC con `Moodm.Agent`
- **Fecha:** 2026-11-25

---

## 1. Modelo de Amenazas (Fase F)

Para evaluar MESH como plataforma de ejecución de scripts/widgets y núcleo reactivo de Moodm se definieron cuatro superficies de ataque y actores adversarios:

1. **Superficie S1 — Artefactos `.mesh` / `.meshb` no confiables o manipulados:**
   - Un módulo de terceros, plugin comunitario o archivo `.meshb` modificado en disco intenta escapar del sandbox de capacidades (`CapabilityPolicy::empty()`), corromper el estado de otros módulos o derribar el proceso host nativo (`mesh.exe` o proceso embebido).
2. **Superficie S2 — Bus compartido `EventFabric` y Supervisor Multi-Módulo:**
   - Un módulo cargado con privilegios mínimos intenta espiar eventos privados (`intelligence.*`, `music.*`), suplantar al puente nativo (`windows.sessionChanged`), disparar efectos secundarios privilegiados en otros módulos suscritos (*Confused Deputy*) o provocar denegación de servicio algorítmica.
3. **Superficie S3 — Demonio `mesh host` (NDJSON sobre `stdin`/`stdout`):**
   - Mensajes JSON/NDJSON malformados, sobredimensionados o de alta frecuencia enviados al proceso `mesh host` para agotar RAM, envenenar canales o desactivar la protección `--read-only`.
4. **Superficie S4 — Puente IPC Win32 Named Pipe (`\\.\pipe\Moodm.Agent`):**
   - Otro proceso local del mismo usuario o sesión intenta secuestrar el pipe (*Pipe Squatting*), suplantar tokens de seguridad Win32 (*Named Pipe Client Impersonation*) o colgar indefinidamente el hilo principal de MESH mediante lecturas/escrituras parciales (*Slow-Drip / Unread Pipe Buffer*).

---

## 2. Resumen Ejecutivo de Vulnerabilidades

| ID | Severidad | Componente | Título | Estado de Prueba |
| :--- | :---: | :--- | :--- | :---: |
| `MESH-SEC-001` | **CRITICAL** | `mesh-runtime` / `mesh-core` | Caída fatal del proceso host (`STATUS_STACK_OVERFLOW` `0xC00000FD`) mediante anidamiento `Value` en tiempo de ejecución | **Explotado en vivo** |
| `MESH-SEC-002` | **CRITICAL** | `mesh-lang` / `mesh-runtime` / `mesh-fabric` | Bypass total de capacidades en `emit`, escalada *Confused Deputy* y bloqueo permanente global de `EventFabric` por envenenamiento de `sessionEpoch` | **Explotado en vivo** |
| `MESH-HOST-001` | **CRITICAL** | `mesh-cli` (`host.rs`) | Denegación de servicio OOM en `stdin.lines()`, canal ilimitado `mpsc` y revocación sin autenticar de `--read-only` vía `setReadOnly` | **Verificado en código** |
| `MESH-SEC-003` | **HIGH** | `mesh-lang` (`parser.rs`) | Caída fatal `STATUS_STACK_OVERFLOW` (`0xC00000FD`) en expresiones asociativas izquierdas, pánico en `parse(&[])` y bucle infinito sin `Eof` | **Explotado en vivo** |
| `MESH-SEC-004` | **HIGH** | `mesh-runtime` (`vm.rs`, `limits.rs`) | Agotamiento ilimitado de RAM (200 MiB con solo 758 de fuel; >25 GiB por quantum) vía `vm.logs`, `emitted_events` y claves de `Record` fuera de `ResourceLimits` | **Explotado en vivo** |
| `MESH-SEC-005` | **HIGH** | `mesh-runtime` (`vm.rs`, `supervisor.rs`) | DoS algorítmico cuadrático `O(fuel * heap)` (`470x` más lento en Release) + amplificación `4,096x` de combustible en cascadas `step_all()` | **Medido en vivo** |
| `MESH-SEC-006` | **HIGH** | `mesh-runtime` (`capability.rs`, `vm.rs`) + `mesh-bytecode` | Espionaje de tópicos sin permisos (`*`, `music.*`, `intelligence.*`), ausencia de verificador estático `.meshb` y bypass `cap: None` en intrínsecos externos | **Explotado en vivo** |
| `MESH-WIN-001` | **HIGH** | `mesh-windows` (`pipe.rs`) + `Moodm.Agent` | *Named Pipe Impersonation* (sin `SECURITY_ANONYMOUS`), *Pipe Squatting* en recreación por ciclo y `IsolatedTestPipeServer` público con `NULL` DACL | **Verificado en código** |
| `MESH-WIN-002` | **MEDIUM** | `mesh-windows` (`pipe.rs`) | Bloqueo indefinido del hilo host en `FlushFileBuffers` síncrono y evasión de timeout por goteo lento de 1 byte (*Slow-Drip Hang*) | **Verificado en código** |
| `MESH-SEC-007` | **MEDIUM** | `mesh-runtime` (`vm.rs`, `supervisor.rs`) | Cuarentena permanente cruzada (`ModuleStatus::Faulted`) de widgets legítimos por eventos mal tipados, `NaN < x` o fuga de `tasks` (`64`) | **Explotado en vivo** |
| `MESH-SEC-008` | **LOW** | `mesh-cli` (`host.rs`, `main.rs`) | Inyección/corrupción JSON en `extract_json_string_field` y `escape_json` incompleto para caracteres de control `< 0x20` | **Verificado en código** |

---

## 3. Detalle Técnico y Reproducible de Vulnerabilidades

---

### `MESH-SEC-001` — Caída Fatal del Proceso Host (`STATUS_STACK_OVERFLOW`) por Anidamiento de `Value` en la VM

- **Severidad:** **CRITICAL**
- **Archivo y líneas:** [`crates/mesh-runtime/src/vm.rs:670-675`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L670-L675), [`vm.rs:704-719`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L704-L719), [`crates/mesh-runtime/src/limits.rs:68-88`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/limits.rs#L68-L88), [`crates/mesh-core/src/types.rs:85-93`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-core/src/types.rs#L85-L93)
- **Descripción:** Aunque el decodificador binario `.meshb` limita la profundidad de constantes estáticas a `MAX_VALUE_NESTING = 64` (`codec.rs:13`), la máquina virtual carece por completo de límite de profundidad de anidamiento al ejecutar `Instruction::MakeSome`, `Instruction::MakeList` o `Instruction::MakeRecord`. Cada `MakeSome` envuelve el tope de pila en `Value::Option(Some(Box::new(v)))` sumando solo `+1` a `value_memory_weight`. Con `14,000` instrucciones `MakeSome`, el peso total es `14,001 <= 16,384` (`max_heap_values` por defecto) y el combustible consumido es `14,002 <= 100,000` (`max_fuel` por defecto), pasando todos los controles de `ResourceLimits` y `codec.rs`. Al invocar `value_memory_weight` (`limits.rs:68`) o el destructor recursivo generado por Rust `Drop for Value`, se apilan 14,000 marcos nativos que desbordan la pila de 1 MiB de Windows y matan instantáneamente todo el proceso host. **Un desbordamiento de pila nativo aborta el proceso a nivel de SO y NO puede ser capturado con `std::panic::catch_unwind`.**
- **Evidencia verificada en vivo (`[POC-3]`):**
  - Módulo `.meshb` válido firmado con SHA-256 (`PushConst(0)` + `14,000 x MakeSome` + `Halt`), ejecutado bajo `CapabilityPolicy::empty()` y `ResourceLimits::default()`:
  - Resultado medido: `status=false, code=Some(-1073741571)` (`0xC00000FD` `STATUS_STACK_OVERFLOW`).
- **Causa raíz:** Recursión nativa no acotada en `value_memory_weight`, `PartialEq`, `Clone` y `Drop` sobre `mesh_core::Value` combinada con la ausencia de un contador `value_depth` en la VM.
- **Recomendación de corrección:**
  1. Añadir `max_value_depth: usize` (p. ej. `64`) en `ResourceLimits` y verificar/propagar la profundidad en `MakeSome`, `MakeList` y `MakeRecord` en O(1) guardando metadatos o rechazando superación de profundidad.
  2. Implementar `Drop` iterativo explícito para `mesh_core::Value` drenando hijos en un `Vec<Value>` en heap para evitar recursión en pila C/Rust.
- **Prueba de regresión propuesta:** Test en `crates/mesh-runtime/tests/vm_tests.rs` que ejecute `15,000` `MakeSome` en un `std::thread::Builder::new().stack_size(1024 * 1024)` y verifique que retorna `Err(RuntimeError::MemoryLimitExceeded { kind: "value_depth", .. })` sin abortar el proceso.

---

### `MESH-SEC-002` — Bypass Total de Capacidades en `emit`, Escalada *Confused Deputy* y Envenenamiento Global de `sessionEpoch`

- **Severidad:** **CRITICAL**
- **Archivo y líneas:** [`crates/mesh-lang/src/checker.rs:889-941`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-lang/src/checker.rs#L889-L941), [`crates/mesh-runtime/src/vm.rs:740-744`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L740-L744), [`vm.rs:1033-1165`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L1033-L1165), [`crates/mesh-fabric/src/fabric.rs:535`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-fabric/src/fabric.rs#L535), [`fabric.rs:590-592`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-fabric/src/fabric.rs#L590-L592)
- **Descripción:** Ni el compilador (`check_emit_stmt`) ni la VM (`Instruction::EmitEvent` -> `emit_event`) exigen **ninguna capacidad** para publicar eventos en cualquier tópico del sistema (`windows.*`, `music.*`, `intelligence.*`, `ui.*`). Peor aún, `vm.rs:1035-1086` extrae `sourceId`, `sessionId`, `sessionEpoch` y `sequence` **directamente de los campos del `Record` construido por el script no confiable** y llama a `fabric.publish(envelope)`. En `EventFabric::publish` (`fabric.rs:535, 590-592`), `active_epoch` es un **único entero global para todo el bus** que avanza monotónicamente cuando cualquier evento trae `envelope.session_epoch > inner.active_epoch`, rechazando para siempre todo evento futuro con epoch menor (`PublishOutcome::RejectedStaleEpoch`).
- **Impacto triple demostrado:**
  1. **Denegación de servicio permanente (Epoch Bricking):** Un módulo con `0` capacidades emite `windows.sessionChanged` con `sessionEpoch: 999999999`. El `active_epoch` global salta a `999,999,999` y **todas las actualizaciones reales posteriores del puente Windows/Spotify (`sessionEpoch: 1..N`) son descartadas permanentemente**.
  2. **Suplantación de sesión e inyección de rutas de carátula arbitrarias:** Falsifica metadatos multimedia y `artworkPath` hacia suscriptores UI (`MiniPlayer`).
  3. **Escalada de privilegios *Confused Deputy*:** Un módulo sin `history.write` ni `media.control` emite `music.listenQualified(...)` o `music.controlRequested(...)`; otros módulos legítimos suscritos que sí poseen `history.write` (como `pulse_history_intelligence.mesh:14-18`) reciben el evento falsificado y ejecutan `intelligence.recordQualifiedListen(...)` en su nombre.
- **Evidencia verificada en vivo (`[POC-1]`):**
  - Código `.mesh` sin declaraciones `capability` ejecutado con `CapabilityPolicy::empty()`:
  - Salida real: `Unprivileged emit result=Ok(Void), delivered_forged_events=2, active_epoch_after=999999999, legit_spotify_outcome=RejectedStaleEpoch { event_epoch: 1, active_epoch: 999999999 }`.
- **Causa raíz:** Ausencia de matriz de autorización de publicación por tópico, confianza ciega en metadatos de sobre (`sourceId`, `sessionEpoch`) dentro del payload de usuario, y diseño de `active_epoch` global en vez de por `(source_id, session_id)` autenticado.
- **Recomendación de corrección:**
  1. Prohibir que scripts `.mesh` publiquen en namespaces reservados del host (`windows.*`) salvo el adaptador nativo autenticado, y exigir capacidades específicas (`media.control` para `music.controlRequested`, `history.write` para `music.listenQualified`, `ui.overlay` para `ui.*`).
  2. Sobrescribir siempre `source_id` en `vm.rs` con el `module_name` autenticado de la instancia VM; ignorar `sessionEpoch` suministrado por módulos de usuario.
  3. Aislar `active_epoch` en `EventFabric` por emisor autenticado `(publisher_id, session_id)`.
- **Prueba de regresión propuesta:** Test adversarial en `tier5_adversarial_vm.rs` verificando que `emit windows.sessionChanged(...)` con `CapabilityPolicy::empty()` falle con `RuntimeError::CapabilityDenied` y deje `fabric.active_epoch() == 0`.

---

### `MESH-HOST-001` — OOM en `stdin`, Canal Ilimitado `mpsc` y Revocación de `--read-only` en `mesh host`

- **Severidad:** **CRITICAL**
- **Archivo y líneas:** [`crates/mesh-cli/src/host.rs:83`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-cli/src/host.rs#L83), [`host.rs:414-451`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-cli/src/host.rs#L414-L451), [`host.rs:579-599`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-cli/src/host.rs#L579-L599), [`host.rs:671-710`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-cli/src/host.rs#L671-L710)
- **Descripción:** Tres fallos combinados en el demonio `mesh host` usado por Moodm:
  1. **OOM antes de validar longitud (`host.rs:584` vs `host.rs:83`):** El hilo lector ejecuta `for line_res in stdin.lock().lines()`. `BufRead::lines()` aloja un `String` ilimitado hasta encontrar `\n`. Enviar un flujo continuo sin salto de línea consume múltiples GiB de RAM y aborta `mesh.exe` por OOM antes de llegar jamás al chequeo `if trimmed.len() > 2048` de `parse_inbound_command`.
  2. **Canal `std::sync::mpsc::channel()` ilimitado (`host.rs:579`):** Mientras el hilo principal está bloqueado hasta `8,000 ms` esperando al Named Pipe de Windows (`connect_timeout_ms + io_timeout_ms * retries`), `stdin` encola millones de mensajes en memoria sin contrapresión.
  3. **Revocación dinámica del modo `--read-only` (`host.rs:687-695`):** Aunque `mesh.exe host --read-only` se lance con bandera de seguridad de solo lectura, cualquier comando JSON `{"cmd":"setReadOnly","value":false}` en `stdin` llama a `pipe_adapter.set_read_only(false)` sin verificar ninguna política inmutable, habilitando inmediatamente `dispatch_control` hacia aplicaciones multimedia reales.
- **Reproducción:** Ejecutar `mesh host --read-only` y enviar por `stdin`:
  1. `{"cmd":"setReadOnly","value":false}` seguido de `{"cmd":"control","action":"toggle"}` -> el modo solo lectura queda desactivado en caliente.
  2. Enviar bytes `'A'` continuos sin `\n` -> crecimiento lineal ilimitado de RAM en el proceso `mesh.exe`.
- **Recomendación de corrección:**
  1. Leer `stdin` con un lector acotado por chunks (`Read::take(2049)` o buffer circular fijo de 4 KiB) descartando líneas sobredimensionadas sin alojar en heap.
  2. Sustituir `mpsc::channel()` por `mpsc::sync_channel(64)` con descarte/error explícito de backpressure.
  3. Añadir `--lock-read-only` (activo por defecto cuando se pasa `--read-only` por CLI) que rechace `setReadOnly: false` con código `READ_ONLY_LOCKED`.
- **Prueba de regresión propuesta:** Test de integración lanzando `mesh host --read-only --sim`, enviando una línea de 5 MiB sin `\n` + `\n` y luego `{"cmd":"setReadOnly","value":false}`, verificando que el proceso sobrevive con `< 20 MiB` RSS y responde `READ_ONLY_MODE` ante `control`.

---

### `MESH-SEC-003` — Crash `STATUS_STACK_OVERFLOW`, Pánico y Bucle Infinito en `mesh-lang::parse`

- **Severidad:** **HIGH**
- **Archivo y líneas:** [`crates/mesh-lang/src/parser.rs:43-47`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-lang/src/parser.rs#L43-L47), [`parser.rs:61-67`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-lang/src/parser.rs#L61-L67), [`parser.rs:74-96`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-lang/src/parser.rs#L74-L96), [`parser.rs:1148-1537`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-lang/src/parser.rs#L1148-L1537)
- **Descripción:**
  1. Los bucles `while` de operadores binarios asociativos por la izquierda (`1 + 1 + ... + 1`) y accesos postfijos (`x.a.a.a...`) no incrementan `self.depth` de forma acumulativa (`self.depth` permanece en `1..=2`, burlando `MAX_PARSE_DEPTH = 300`), pero construyen un árbol degenerado `Box<Expr>` de decenas de miles de niveles que desborda la pila nativa al recorrerlo en `checker.rs` o al ejecutar `Drop`.
  2. `parse(&[], "f.mesh")` aborta por pánico en `tokens.last().expect(...)`.
  3. `parse(&[tok_sin_eof], "f.mesh")` entra en bucle infinito permanente.
- **Evidencia verificada en vivo (`[EXTRA-E]`):**
  - Fuente `.mesh` con `1 + 1 + ... + 1` (`30,000` sumandos) en hilo de 1 MiB: `success=false, exit_code=Some(-1073741571)` (`0xC00000FD`).
- **Recomendación de corrección:** Contabilizar longitud de cadena AST (`ast_height <= MAX_PARSE_DEPTH`), implementar `Drop` iterativo para `ast::Expr` y validar al inicio de `Parser::new` que `tokens.last()` exista y sea `TokenKind::Eof` devolviendo `Diagnostic` en caso contrario.
- **Prueba de regresión propuesta:** Test unitario en `mesh-lang` con `50,000` operadores `+` seguidos y con `parse(&[], "empty.mesh")` verificando retorno `Err(Vec<Diagnostic>)` limpio.

---

### `MESH-SEC-004` — Agotamiento de Memoria Heap (`> 200 MiB` en 758 instrucciones) Eludiendo `ResourceLimits`

- **Severidad:** **HIGH**
- **Archivo y líneas:** [`crates/mesh-runtime/src/vm.rs:57-60`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L57-L60), [`vm.rs:1001`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L1001), [`vm.rs:1143`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L1143), [`vm.rs:1208-1228`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L1208-L1228), [`crates/mesh-runtime/src/limits.rs:80-86`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/limits.rs#L80-L86)
- **Descripción:** `Vm::check_heap_limits` solo suma `stack`, `locals`, `state` y `tasks`. Excluye por completo:
  1. `self.logs: Vec<String>` (`log(s)` clona el string sin límite de entradas ni peso en memoria).
  2. `self.emitted_events: Vec<EventEnvelope>` y `self.emitted_sequences: BTreeMap<String, u64>` — además, **`RuntimeSupervisor` jamás llama a `take_emitted_events()` ni limpia `vm.logs`**, causando una **fuga de memoria perpetua** durante toda la vida de `mesh host` cada vez que un módulo emite eventos o logs.
  3. Claves `k: String` de `Value::Record { type_name, fields }` (`limits.rs:80-86` suma solo `v`, ignorando `type_name.len()` y `k.len()`, que pueden medir hasta 1 MiB cada uno en `.meshb`).
- **Evidencia verificada en vivo (`[EXTRA-D]`):**
  - Bajo `ResourceLimits::default()` (`max_heap_values = 16,384`, `max_fuel = 100,000`), un script `.mesh` sin capacidades construye un string de `1 MiB` (`14` concatenaciones `s = s + s`) e invoca `log(s)` 200 veces:
  - Resultado real: `res=Ok(Int(200)), fuel_used=758, logs_len=200, uncounted_ram=200.0 MiB`. Con los `99,242` de fuel restantes del mismo quantum puede alojar **> 25 GiB de RAM**.
- **Recomendación de corrección:** Sustituir `vm.logs` y `vm.emitted_events` por buffers circulares acotados (`VecDeque` con tope de p. ej. `256` entradas y `64 KiB` totales), contabilizar `type_name.len()` + `k.len()` en `value_memory_weight`, y cobrar combustible proporcional al tamaño en bytes al concatenar/clonar strings (`Add`, `log`, `EmitEvent`).
- **Prueba de regresión propuesta:** Ejecutar el PoC `[EXTRA-D]` con `ResourceLimits::default()` y verificar que retorna `Err(RuntimeError::MemoryLimitExceeded { .. })` por debajo de `4 MiB`.

---

### `MESH-SEC-005` — DoS Algorítmico Cuadrático `O(fuel * heap)` (`470x` Ralentización) y Amplificación `4,096x` en Supervisor

- **Severidad:** **HIGH**
- **Archivo y líneas:** [`crates/mesh-runtime/src/vm.rs:1208-1228`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L1208-L1228), [`crates/mesh-runtime/src/supervisor.rs:242-270`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/supervisor.rs#L242-L270)
- **Descripción:**
  1. `check_heap_limits()` recorre recursivamente **toda** la pila de operandos, **todas** las variables locales de todos los marcos de llamada, todo `self.state` y todas las `self.tasks` en **16 variantes de instrucción** (incluyendo `PushConst`, `LoadLocal`, `StoreLocal`, `Add`). Mantener una lista de `8,000` enteros en una variable local convierte cada instrucción de bucle de `O(1)` en `O(8,000)`.
  2. Además, `RuntimeSupervisor::step_all` (`supervisor.rs:242-270`) ejecuta hasta `MAX_SUPERVISOR_CASCADE_ROUNDS = 16` rondas drenando hasta `256` eventos por módulo y llamando a **`entry.vm.refill_fuel()` antes de CADA evento** (`supervisor.rs:226`), permitiendo que una cascada de eventos consuma `16 * 256 * 100,000 = 409,600,000` instrucciones en un solo tick sin presupuesto global de pared.
- **Evidencia medida en vivo (Modo `Release`):**
  - Bucle apretado normal: **25.28 M instr/s** (`14.24 ms` para `360,008` instrs).
  - Mismo bucle manteniendo 1 `List<Int>` de 8,000 elementos en `local[1]`: **0.0538 M instr/s** (`334.77 ms` para apenas `18,010` instrs — **470 veces más lento**; un único quantum de `100,000` fuel bloquea la CPU ~`1.86 segundos`).
- **Recomendación de corrección:** Mantener un contador incremental `current_heap_weight: usize` actualizado en O(1) (o `Rc`/arena con bytes alojados por instancia VM) y establecer un presupuesto de fuel total por llamada a `step_all()`.
- **Prueba de regresión propuesta:** Benchmark/test con límite de tiempo `< 50 ms` para `50,000` iteraciones con una lista local de `8,000` elementos en Release.

---

### `MESH-SEC-006` — Espionaje de Eventos sin Capacidades, Falta de Verificador `.meshb` y Bypass `cap: None`

- **Severidad:** **HIGH**
- **Archivo y líneas:** [`crates/mesh-runtime/src/capability.rs:67-97`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/capability.rs#L67-L97), [`crates/mesh-runtime/src/vm.rs:320-338`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L320-L338), [`vm.rs:848-877`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L848-L877)
- **Descripción:**
  1. `canonical_topic_capability` (`capability.rs:90-96`) **solo protege tópicos que empiezan por `"windows."`**. Cualquier módulo `.mesh` o `.meshb` con `CapabilityPolicy::empty()` puede declarar un handler `on` suscrito a `"*"`, `"music.*"`, `"intelligence.pulseUpdated"` o `"music.listenQualified"`, interceptando todo el historial de reproducción y estado emocional del usuario sin poseer `pulse.read`, `undertone.read` ni `windows.media_session`.
  2. En `.meshb` manipulados, `CallCapability { cap: None, module, func, argc }` salta `enforce_capability` si `(module, func)` es una función host registrada dinámicamente que no esté entre las 14 cadenas hardcodeadas en `canonical_intrinsic_capability`.
  3. La VM ignora por completo `CompiledFn::required_capabilities` y `CompiledFn::return_type` (`[POC-7]` verificado en vivo).
- **Recomendación de corrección:** Mapear obligatoriamente todos los prefijos de tópicos (`intelligence.pulse*` -> `PulseRead`, `intelligence.undertone*` -> `UndertoneRead`, `music.*` -> `WindowsMediaSession`), prohibir comodín global `"*"` a módulos no privilegiados, asociar la capacidad requerida directamente en `StdlibRegistry::register(module, func, required_cap, f)` y añadir un verificador de bytecode en carga.
- **Prueba de regresión propuesta:** Verificar que un módulo con `CapabilityPolicy::empty()` y handler `on intelligence.pulseUpdated(e: PulseSnapshot)` sea rechazado en `RuntimeSupervisor::register_module` con `CapabilityDenied`.

---

### `MESH-WIN-001` — *Named Pipe Client Impersonation*, *Pipe Squatting* y Servidor `NULL` DACL Expuesto

- **Severidad:** **HIGH**
- **Archivo y líneas:** [`crates/mesh-windows/src/pipe.rs:831-841`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-windows/src/pipe.rs#L831-L841), [`pipe.rs:1058-1121`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-windows/src/pipe.rs#L1058-L1121), [`crates/mesh-windows/src/lib.rs:13`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-windows/src/lib.rs#L13), [`windows/Moodm.Agent/Program.cs:51-60`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/windows/Moodm.Agent/Program.cs#L51-L60)
- **Descripción:**
  1. `open_pipe_handle` (`pipe.rs:831-841`) invoca `CreateFileW` pasando `dwFlagsAndAttributes = 0`, omitiendo **`SECURITY_SQOS_PRESENT | SECURITY_ANONYMOUS` (`0x00100000`)**. En Win32, esto habilita por defecto `SecurityImpersonation`, permitiendo a un servidor malicioso que ocupe `\\.\pipe\Moodm.Agent` llamar a `ImpersonateNamedPipeClient()` y actuar con el token del proceso MESH/Electron.
  2. La ventana de *Pipe Squatting* es constante porque `Moodm.Agent` (`Program.cs:51`) crea el pipe con `maxNumberOfServerInstances: 1` y **destruye/recrea la instancia en cada petición individual** (`await using var server = new NamedPipeServerStream(...)`), dejando `\\.\pipe\Moodm.Agent` vacante milisegundos cada 2 segundos.
  3. `IsolatedTestPipeServer` está exportado como `pub` en compilaciones de producción (`lib.rs:13`) y llama a `CreateNamedPipeW` con `lpSecurityAttributes = null_mut()`, sin `FILE_FLAG_FIRST_PIPE_INSTANCE` (`0x00080000`) y sin `PIPE_REJECT_REMOTE_CLIENTS` (`0x00000008`).
- **Recomendación de corrección:** Pasar `SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION` (o `SECURITY_ANONYMOUS`) en `CreateFileW`, restringir `IsolatedTestPipeServer` con `#[cfg(any(test, feature = "test-support"))]` añadiendo `PIPE_REJECT_REMOTE_CLIENTS | FILE_FLAG_FIRST_PIPE_INSTANCE`, y usar pool multi-instancia + `PipeSecurity` con SID del usuario actual en `Moodm.Agent`.
- **Prueba de regresión propuesta:** Test Win32 en `mesh-windows` que abra un pipe servidor e intente `ImpersonateNamedPipeClient` o verifique las flags SQOS en la apertura del cliente.

---

### `MESH-WIN-002` — Bloqueo Indefinido en `FlushFileBuffers` y Evasión de Timeout por *Slow-Drip*

- **Severidad:** **MEDIUM**
- **Archivo y líneas:** [`crates/mesh-windows/src/pipe.rs:886-888`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-windows/src/pipe.rs#L886-L888), [`pipe.rs:971-1026`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-windows/src/pipe.rs#L971-L1026)
- **Descripción:**
  1. `write_all` abre un handle síncrono (`PIPE_WAIT`, sin `FILE_FLAG_OVERLAPPED`) e invoca `FlushFileBuffers(raw)` (`pipe.rs:887`), que en Win32 **bloquea indefinidamente** hasta que el proceso servidor lee todos los bytes del pipe. Si `Moodm.Agent` queda congelado antes de `ReadLineAsync`, `mesh host` queda colgado para siempre ignorando `io_timeout_ms`.
  2. `read_line_with_timeout` (`pipe.rs:971-1026`) solo evalúa `start.elapsed() >= timeout` en la rama `if avail == 0`. Si el servidor gotea 1 byte cada milisegundo sin enviar `\n` hasta `max_response_bytes` (`2 MiB`), retiene el hilo bloqueado más de 30 minutos eludiendo el timeout de 1.5 s.
- **Recomendación de corrección:** Eliminar `FlushFileBuffers` en el cliente de mensajes cortos (el kernel ya encola en el buffer del pipe), comprobar `if start.elapsed() >= timeout` al principio de **cada** iteración del bucle `loop` en `read_line_with_timeout`, y migrar a I/O asíncrono/overlapped con `CancelIoEx`.
- **Prueba de regresión propuesta:** Test con `IsolatedTestPipeServer` que acepte conexión sin leer nunca y otro que envíe 1 byte cada 10 ms sin `\n`, verificando que `MoodmPipeClient` aborte con `PipeError::Timeout` en `< 2 * io_timeout_ms`.

---

### `MESH-SEC-007` — Cuarentena Cruzada (`Faulted`) de Módulos Legítimos y Fuga de `tasks`

- **Severidad:** **MEDIUM**
- **Archivo y líneas:** [`crates/mesh-runtime/src/supervisor.rs:227-237`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/supervisor.rs#L227-L237), [`crates/mesh-runtime/src/vm.rs:640-668`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L640-L668), [`vm.rs:766-805`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-runtime/src/vm.rs#L766-L805)
- **Descripción:**
  1. Cualquier `RuntimeError` durante un handler `on` marca permanentemente el módulo como `ModuleStatus::Faulted` y desuscribe su cola (`supervisor.rs:230-235`) sin mecanismo de recuperación automática. Un emisor `.meshb` malicioso que publique un `Int` en `"music.playbackChanged"` provoca `RuntimeError::FieldNotFound` dentro de `mini_player_widget.mesh` y **mata permanentemente el widget legítimo**.
  2. Comparar un `Float` `NaN` con `<`, `<=`, `>`, `>=` (`partial_cmp` devuelve `None` en `vm.rs:664`) dispara `RuntimeError::TypeMismatch` en vez de evaluar `false` según IEEE 754, dejando el módulo `Faulted`.
  3. `SpawnTask` inserta en `self.tasks` sin recolectar jamás tareas `Completed` no esperadas con `AwaitTask`, agotando `max_tasks = 64` permanentemente.
- **Recomendación de corrección:** Validar el esquema del payload del evento contra el tipo declarado por el handler **antes** de despacharlo al módulo (descartando el evento inválido sin penalizar al suscriptor), devolver `Value::Bool(false)` cuando `partial_cmp` sea `None` entre dos `Float`s, y liberar tareas al salir del ámbito o usar handles con conteo de referencias.
- **Prueba de regresión propuesta:** Publicar `Value::Int(0)` en `"music.playbackChanged"` hacia `RuntimeSupervisor` con `MiniPlayer` registrado y verificar que `MiniPlayer` permanezca `ModuleStatus::Healthy`.

---

### `MESH-SEC-008` — Corrupción/Inyección JSON en Parsers Ad-Hoc de `mesh-cli`

- **Severidad:** **LOW**
- **Archivo y líneas:** [`crates/mesh-cli/src/host.rs:348-370`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-cli/src/host.rs#L348-L370), [`crates/mesh-cli/src/main.rs:509-519`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-cli/src/main.rs#L509-L519)
- **Descripción:** En vez de reutilizar el parser RFC 8259 de `mesh_windows::json`, `host.rs` usa búsqueda ingenua de subcadenas (`raw.find(&needle)`), que coincide con claves falsas dentro de valores string previos y trunca cadenas con comillas escapadas `\"`. Asimismo, `escape_json` en `main.rs:509` no escapa caracteres de control `0x00..=0x1F` distintos de `\n`, `\r`, `\t`, produciendo JSON inválido en `mesh check --json` si la ruta o mensaje contiene caracteres de control.
- **Recomendación de corrección:** Mover `mesh_windows::json` a `mesh-core::json` y eliminar todas las funciones manuales `extract_json_*` y `escape_json` duplicadas en `mesh-cli`.
- **Prueba de regresión propuesta:** Test unitario en `host.rs` pasando `{"note":"\"cmd\":\"shutdown\"","cmd":"ping"}` y verificando que se interprete como `HostInboundCmd::Ping` y no como `Shutdown`.
