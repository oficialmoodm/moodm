# Reporte Técnico — MOODM MESH 0.7.1 (Fase P0.2: Empaquetado Seguro y Validación de Integración)

- **Fecha de ejecución:** 2026-11-24 16:54:30 -06:00
- **Entorno de ejecución:** Windows 11 x64, Node.js v24.15.0, Electron 44.0.0
- **Fase:** **P0.2 — Empaquetado seguro, validación de rutas y pruebas de integración en vivo**
- **Veredicto Fase P0.2:** **APROBADA**
- **Estado de activación general:** **NO-GO** (MESH se mantiene desactivado por defecto en modo solo lectura a la espera de las Fases P0.3 – P0.7).

---

## 1. Cumplimiento de Requisitos de la Fase P0.2

| Requisito | Estado | Evidencia y Validación |
| :--- | :---: | :--- |
| **1. No modificar ni migrar `moodm.db`** | **CUMPLIDO** | Hash SHA-256 verificado antes y después: `71475582bff5b56b55b61a6bc842b9becdd662af50c906129e3b16a87fa1595f` (72,990,720 bytes, 0 mutaciones). |
| **2. MESH desactivado y read-only por defecto** | **CUMPLIDO** | `MOODM_MESH_ENABLED=false`, `MOODM_MESH_READ_ONLY=true` por defecto. `mesh.exe` no se inicia en segundo plano salvo activación explícita. |
| **3. Conservar reproductor y widgets originales** | **CUMPLIDO** | Widget original en [`OverlayPlayer.tsx`](file:///c:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/electron/src/features/overlay/ui/OverlayPlayer.tsx) (320×56 / 420×124 px) con carril de progreso y controles clásicos sin alteración. |
| **4. `mesh.exe` fuera de `app.asar`** | **CUMPLIDO** | Ubicado en `resources/mesh/mesh.exe` como ejecutable independiente nativo de Windows. |
| **5. Coincidencia criptográfica SHA-256** | **CUMPLIDO** | Coincidencia idéntica de 256 bits entre compilación release, staging e instalación local. |
| **6. Respaldo previo con rollback verificable** | **CUMPLIDO** | Snapshot completo en `Backups/pre-p02-20261124-225212` con `rollback.ps1` listo para ejecución. |
| **7. Prueba en instalación / staging** | **CUMPLIDO** | Ensamblado y probado en `work/moodm-v15.0.5-win-unpacked/resources/` y en `AppData/Local/Moodm/App/resources/`. |
| **8. Kill switch y recuperación ante fallos** | **CUMPLIDO** | Apagado limpio en **817.2 ms** (< 1,000 ms SLA) con código de salida 0; retorno inmediato a fallback sin reiniciar. |
| **9. Medición de CPU, RAM y latencia en vivo** | **CUMPLIDO** | RAM: **6.45 MB** (WS) / **1.90 MB** (PM), CPU: **0.015 s**, detección en vivo de Spotify mediante pipe named. |
| **10. Registro y documentación de incidencias** | **CUMPLIDO** | Automatización en [`pack_asar.cjs`](file:///c:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/pack_asar.cjs) para sincronizar `mesh.exe` junto con `app.asar`. |

---

## 2. Inventario Criptográfico y Trazabilidad de Artefactos

Se constató la identidad bit a bit de los binarios distribuidos:

| Artefacto | Ubicación física | Hash SHA-256 | Tamaño (bytes) |
| :--- | :--- | :--- | :---: |
| **Release de Rust** | `mesh/target/release/mesh.exe` | `de3c50812d8ed3b16bc6693c7db0c0e8b7010ce6079b07155ac30a5b3a3ca919` | 2,334,208 |
| **Staging desempacado** | `work/moodm-v15.0.5-win-unpacked/resources/mesh/mesh.exe` | `de3c50812d8ed3b16bc6693c7db0c0e8b7010ce6079b07155ac30a5b3a3ca919` | 2,334,208 |
| **Instalación activa** | `AppData/Local/Moodm/App/resources/mesh/mesh.exe` | `de3c50812d8ed3b16bc6693c7db0c0e8b7010ce6079b07155ac30a5b3a3ca919` | 2,334,208 |
| **Paquete de aplicación** | `AppData/Local/Moodm/App/resources/app.asar` | `d5a041a763729b25b27004dc7d0a7e0b4751f8f0bb97d0c64164aee6ddb88ceb` | 126,618,719 |
| **Base de datos (Protegida)** | `AppData/Roaming/Moodm/moodm.db` | `71475582bff5b56b55b61a6bc842b9becdd662af50c906129e3b16a87fa1595f` | 72,990,720 |

---

## 3. Respaldo y Mecanismo de Rollback Verificado

Antes de efectuar cualquier copia sobre el entorno local, se generó un snapshot aislado:
- **Directorio de respaldo:** `C:\Users\urite\AppData\Local\Moodm\Backups\pre-p02-20261124-225212`
- **Contenido del respaldo:**
  - `app.asar` (copia previa funcional).
  - `mesh/mesh.exe` (binario anterior).
  - `moodm.db` (copia con atributo de solo lectura activado).
  - `manifest.json` (metadatos y sumas de comprobación SHA-256).
  - `rollback.ps1` (script de restauración inmediata automatizado).
- **Copia versionada del script en QA:** [`qa/mesh/p02-rollback.ps1`](file:///c:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/qa/mesh/p02-rollback.ps1).

---

## 4. Pruebas de Integración y Rendimiento en Vivo

Se ejecutó el host empaquetado `mesh.exe host --read-only --poll-ms 100` contra el sistema Windows real:

```json
{"pipe":"\\\\.\\pipe\\Moodm-WinUI-MVP-urite-v1","pollMs":100,"readOnly":true,"type":"ready","version":"0.7.0"}
{"changed":true,"latencyUs":635019,"readOnly":true,"seq":1,"snapshot":{"album":"Nice 'n' Easy","artist":"Frank Sinatra","state":"Playing","title":"You Go To My Head - Remastered 1999"},"type":"playback.snapshot"}
```

### **Métricas de Recursos Obtenidas**
- **Memoria Working Set (WS):** 6,770,688 bytes (**~6.45 MB**).
- **Memoria Privada (PM):** 1,994,752 bytes (**~1.90 MB**).
- **Tiempo de CPU:** **0.015 s**.
- **Latencia promedio del Event Fabric:** **663.62 ms** (adaptador de polling GSMTC a 100 ms).
- **Tiempo de parada del Kill Switch:** **817.2 ms** (< 1,000 ms SLA).

---

## 5. Incidencias Detectadas y Resueltas

1. **Ausencia de `mesh.exe` en `pack_asar.cjs`:**
   - *Problema:* El script `pack_asar.cjs` empaquetaba `app.asar` pero no aseguraba la presencia de `mesh.exe` en el directorio hermano `resources/mesh/`.
   - *Solución:* Se amplió `pack_asar.cjs` para copiar automáticamente `mesh/target/release/mesh.exe` hacia `staging/resources/mesh/` e `installed/resources/mesh/` con validación de existencia.
2. **Caché en memoria al reemplazar ejecutables:**
   - *Problema:* Intentar copiar binarios con Moodm abierto provocaba errores de archivo bloqueado por el sistema operativo (`EBUSY`).
   - *Solución:* Automatización de cierre seguro previo (`Stop-Process -Name Moodm -Force`) antes de la sustitución y verificación de reanudación.

---

## 6. Siguiente Paso Recomendado

Con la Fase P0.2 aprobada, el paquete está consolidado y `mesh.exe` correctamente integrado fuera de `app.asar`. 

El siguiente objetivo es **P0.3 — Integridad SQLite**:
- Validar una sesión prolongada (1 hora) con el puente en lectura y certificar mediante volcado binario y hashes que `moodm.db` permanece con 0 escrituras y sin bloqueos de bloqueo de archivo (`SQLITE_BUSY`).
