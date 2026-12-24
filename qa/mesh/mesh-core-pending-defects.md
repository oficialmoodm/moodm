# Registro Separado de Defectos y Pendientes — MESH Core (Rust / Host)

**Última actualización:** 2026-11-26  
**Estado operativo global de MESH Core en clientes:** `MOODM_MESH_ENABLED=false` y `MOODM_MESH_READ_ONLY=true` por defecto.  
**Separación de autoridad:** `MESH Identity` (`accounts/`) **no** ejecuta ni confía en scripts del runtime MESH para autenticar sesiones, emitir tokens, cambiar contraseñas ni revocar dispositivos.

---

## 1. Defectos Críticos / Altos Cerrados y Verificados en Suite

Estos hallazgos cuentan con pruebas de regresión en `tier6_p0_stabilization.rs` y `tier7_identity_security.rs` (`362/362` tests en verde), pero **no sustituyen** los pendientes de la Sección 2:

| ID | Descripción | Estado | Evidencia |
| :--- | :--- | :--- | :--- |
| `MESH-SEC-001` | Desbordamiento de pila nativa (`0xC00000FD`) por anidamiento profundo de `Value` (`MakeSome`/`MakeList`). | Cerrado en código | `tier6_p0_stabilization::p0_01` |
| `MESH-SEC-002` | `emit` sin capacidad en tópicos del sistema (`windows.*`, `ui.*`, `music.controlRequested`) y envenenamiento de `active_epoch`. | Cerrado en código | `tier6_p0_stabilization::p0_02` |
| `MESH-COMP-001` | Ausencia de cortocircuito en `&&` y `\|\|` provocando efectos secundarios o división por cero. | Cerrado en código | `tier6_p0_stabilization::p0_03` |
| `MESH-LANG-001/002` | Inferencia insegura en `unwrapOr(None, x)` y colisión de nombres entre `stream` y `widget state`. | Cerrado en código | `tier6_p0_stabilization::p0_04`, `p0_05` |
| `MESH-HOST-001` | Lectura no acotada en `stdin` del daemon `mesh host` y bloqueo de modo `--read-only`. | Cerrado en código | `tier6_p0_stabilization::p0_06` |
| `MESH-SEC-003..007` | Límites de recursión en parser, contabilidad `O(1)` de heap VM, gating de `on` en bytecode y tolerancia a payloads malformados. | Cerrado en código | `tier6_p0_stabilization` |
| `MESH-SEC-008..010` | Prohibición absoluta de `emit` en tópicos autoritativos (`identity.*`, `device.*`, `account.*`, `security.*`), aislamiento de comodines `*` y protección contra bloqueo de `sequence` / `PlaybackSnapshot` en `EventFabric`. | Cerrado en Fase 0 | `tier7_identity_security` (`t7_01`..`t7_04`) |

---

## 2. Defectos y Riesgos Pendientes en MESH Core (Bloqueantes para Activación General)

Los siguientes puntos **siguen abiertos** y deben resolverse, probarse adversarialmente y auditarse de forma independiente antes de habilitar MESH por defecto o permitir módulos `.meshb` dinámicos:

| ID | Severidad | Componente | Descripción técnica del riesgo pendiente | Mitigación actual |
| :--- | :--- | :--- | :--- | :--- |
| `MESH-SIGN-001` | **Crítica** | `mesh-bytecode` / `meshBridge.ts` / Instalador | **Sin firma criptográfica de código ni de bytecode:** ni `mesh.exe` cuenta aún con firma Authenticode de producción verificada en arranque, ni el cargador `.meshb` verifica firmas Ed25519 de autoría sobre módulos compilados. | Solo se compilan fuentes embebidas estáticamente en el binario `mesh.exe`; `MOODM_MESH_ENABLED=false`. |
| `MESH-FUZZ-001` | **Alta** | `mesh-bytecode::codec` / `mesh-lang::parser` / `mesh-core::json` | **Ausencia de fuzzing continuo guiado por cobertura (`cargo-fuzz` / LibFuzzer):** las pruebas actuales son deterministas; falta campaña sostenida de fuzzing adversarial contra truncamientos, enteros extremos y grafos maliciosos en el decodificador `.meshb` y el parser NDJSON. | `.meshb` no acepta entradas remotas ni de red. |
| `MESH-SANDBOX-001` | **Alta** | `electron/meshBridge.ts` / Windows OS | **Sin aislamiento de proceso a nivel de SO:** `mesh.exe` se ejecuta como subproceso estándar del usuario sin Windows Job Object con `JOB_OBJECT_LIMIT_ACTIVE_PROCESS`, límite duro de memoria del kernel ni token restringido / AppContainer. | Límite de reinicios, modo `--read-only` y kill switch `< 1 s`. |
| `MESH-TOPIC-001` | **Media-Alta** | `mesh-lang` / `mesh-runtime` | **Tópicos `music.trackChanged` / `music.playbackChanged` / `music.positionTick` emisibles localmente:** por compatibilidad con suites heredadas, un módulo sin `media.observe` aún puede emitir esos tópicos hacia otros suscriptores de VM (aunque en Fase 0 ya no puede mutar `EventFabric::snapshot()` ni secuencias de sesiones externas). Debe migrarse a denegación por defecto total (`default-deny`) en MESH 0.8. | `publish_from_vm` bloquea mutación de `PlaybackSnapshot` y aísla `session_id` bajo prefijo `vm:`. |
| `MESH-DB-001` | **Alta** | `mesh-intelligence` / `moodm.db` | **Persistencia no auditada para producción:** no existe protocolo transaccional de único escritor entre `Moodm.Agent` y MESH para `moodm.db`. | `history.write` deshabilitado; MESH no enlaza ni abre SQLite. |
| `MESH-WIN-003` | **Media** | `Moodm.Agent` / `mesh-windows` | **Latencia de polling IPC (~580–650 ms):** el comando `status` serializa todo el estado del agente en cada ciclo en lugar de exponer un comando ligero `media:now` o eventos push. | Polling acotado (`>= 100 ms`) con timeout de pipe. |
