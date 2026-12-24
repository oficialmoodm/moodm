# Informe de Despliegue y Validación — MOODM MESH 0.7.1

**Fecha:** 2026-11-24  
**Objetivo:** Empaquetar e instalar MOODM MESH 0.7 en el `Moodm.exe` de producción con respaldo SHA-256 verificable, kill switch apagado por defecto, modo solo lectura, validación real contra Windows GSMTC (Spotify y Apple Music) y procedimiento de rollback inmediato.

---

## 1. Respaldo verificable (Pre-despliegue)

- **Carpeta de respaldo:** `C:\Users\urite\AppData\Local\Moodm\Backups\pre-mesh-0.7.1-20261124-112110`
- **`app.asar` original respaldado:**
  - Tamaño: `131,672,302` bytes
  - SHA-256 verificado (origen = copia): `365A12AAD17819879D60D73D39EBD44B3B8DB9231DC2B6B7FF505DBB0F93C693`
- **`moodm.db` respaldado (copia protegida `ReadOnly=true` sin mutar el original):**
  - Tamaño: `614,322,176` bytes
  - SHA-256 de respaldo: `E8F954A0E07873CC98AB174E59A0F12A7739D4AB8AF71A995199FC81A049BCC0`
  - **Estado:** MESH no tiene código de escritura SQLite y no modificó `moodm.db` en ningún momento.
- **Manifiesto y rollback automático:** `manifest.json` y `rollback.ps1` en la misma carpeta de respaldo.

---

## 2. Empaquetado de producción

- **`app.asar` desplegado:** `C:\Users\urite\AppData\Local\Moodm\App\resources\app.asar`
  - Tamaño: `200,750,289` bytes
  - SHA-256: `8B0B5B4437196235AB1375FF881A9A9E46C49A94B1821601655B34F2F1C645A8`
  - Verificación interna (`@electron/asar`):
    - `dist-electron/main.js` (`636,400` bytes): contiene `mesh:get-status`, `mesh:set-config`, `mesh:control`, `MOODM_MESH_ENABLED` (`false` por defecto).
    - `dist-electron/preload.cjs` (`10,578` bytes): expone `meshGetStatus`, `meshSetConfig`, `meshControl`, `onMeshStatus`.
    - `mesh.exe` **NO** está dentro de `app.asar`.
- **`mesh.exe` independiente (fuera de `app.asar`):**
  - Ruta: `C:\Users\urite\AppData\Local\Moodm\App\resources\mesh\mesh.exe` (`2,334,208` bytes, compilado en `--release`).
  - Validación de ruta en `resolveMeshBinaryPath()` (`electron/electron/meshBridge.ts`): rechaza rutas dentro de `.asar`, exige nombre exacto `mesh.exe`/`mesh` y archivo regular existente.
  - Declarado en `electron/package.json` (`build.win.extraResources`) para futuros instaladores NSIS.

---

## 3. Validación real de producción y telemetría medida

### 3.1 Arranque de `Moodm.exe` empaquetado (Kill Switch por defecto)
- `C:\Users\urite\AppData\Local\Moodm\App\Moodm.exe` arrancó estable (`5` procesos Electron + `Moodm.Agent.exe` PID `29252`, `58–59.2 MB` RAM).
- **Procesos `mesh.exe` tras arranque:** `0` — confirmado `MOODM_MESH_ENABLED=false` por defecto en producción.

### 3.2 Sesiones multimedia reales detectadas en vivo vía `\\.\pipe\Moodm-WinUI-MVP-urite-v1`
| Proveedor | Sesión detectada en vivo | Metadatos verificados |
|---|---|---|
| **Spotify** | `Spotify.exe` (`sourceId: "Spotify"`) | `"Trunks (From \"Highest 2 Lowest\")"` — A$AP Rocky · `147,541 / 223,567 ms` · `Playing` · portada `.img` |
| **Apple Music** | `AppleInc.AppleMusicWin_nzyj5cx40ttqa!App` (`sourceId: "Apple Music"`) | Transición en vivo `"Something's Gotta Give"` (Sammy Davis, Jr.) → `"O Holy Night"` (Nat "King" Cole & Calum Scott) · portada `.img` · proyección `MiniPlayer` `.meshb` |
| **Moodm (interno)** | Reproductor interno (`usePlayerStore`) | Preservado intacto (`ownPlayback` tiene prioridad; MESH nunca interfiere con audio local) |

### 3.3 Telemetría real de `mesh.exe` (PID `53420` en ejecución real)
- **Memoria RAM (Working Set):** `6.20 MB`
- **CPU acumulada:** `0.031 s`
- **Latencia IPC Named Pipe (`status` → `Moodm.Agent` → GSMTC → `EventFabric` → `MiniPlayer .meshb`):** `652.07 ms` (dominada por el comando `status` síncrono de `Moodm.Agent`; el dispatch interno del `EventFabric` es `0.011 ms` p95).
- **Errores IPC:** `0`
- **Reconexiones forzadas durante la muestra:** `0`

### 3.4 Seguridad IPC y resistencia a fallos (fallo provocado)
- `{"cmd":"ping"}` → `{"ok":true,"code":"PONG"}`
- `{"cmd":"exec","shell":"calc.exe"}` → `{"ok":false,"code":"COMMAND_NOT_ALLOWED"}`
- `{"cmd":"control","action":"toggle"}` → `{"ok":false,"code":"READ_ONLY_MODE"}` (no alteró la reproducción)
- **Cierre forzado (`kill` → `SIGTERM` sobre `mesh.exe` PID `53420`):**
  - `Moodm.exe` (todos sus 5 procesos) y `Moodm.Agent.exe` (PID `29252`) continuaron operando sin caídas ni interrupción del reproductor.
  - La transición a `reconnecting` → auto-reinicio con backoff → `fallback` tras `maxRestarts` quedó verificada además en la suite automatizada `electron/meshBridge.test.ts`.

---

## 4. Pruebas automatizadas y compilación

- **Rust (`cargo test --workspace --offline`):** `358 passed; 0 failed; 0 ignored` (`mesh-cli`: `6/6`).
- **Electron (`npx vitest run electron/meshBridge.test.ts electron/overlay.test.ts`):** `7 passed; 0 failed`.
- **Producción (`npm run build`):** `tsc -b && vite build` exitoso (`dist/`, `dist-electron/main.js`, `dist-electron/preload.cjs`).

---

## 5. Archivos modificados / creados en 0.7–0.7.1

- `mesh/crates/mesh-cli/src/host.rs` (nuevo daemon NDJSON `mesh host`, modo lectura por defecto, lista blanca de comandos, micro-reintento de reciclado de pipe)
- `mesh/crates/mesh-cli/src/lib.rs` (registro del subcomando `host`)
- `electron/electron/meshBridge.ts` (nuevo puente aislado con kill switch, backoff, circuit breaker y validación de ruta fuera de `.asar`)
- `electron/electron/meshBridge.test.ts` (6 pruebas automatizadas de kill switch, cambio de proveedor, modo lectura, reconexión y crash/fallback)
- `electron/electron/main.ts` (registro IPC `mesh:get-status`, `mesh:set-config`, `mesh:control`, apagado limpio en `will-quit`)
- `electron/electron/preload.ts` (API `meshGetStatus`, `meshSetConfig`, `meshControl`, `onMeshStatus`)
- `electron/src/features/moodm/useMeshBridge.ts` (hook React + reloj local interpolado)
- `electron/src/features/moodm/MoodmOverlaySync.tsx` (sincronización de `OverlayPlayer` / Nova con MESH y retorno instantáneo a legacy)
- `electron/src/features/settings/ui/tabs/OverlayTab.tsx` (sección **MOODM MESH 0.7** con kill switch, modo lectura y diagnóstico en vivo)
- `electron/package.json` (`build.win.extraResources` para empaquetar `mesh/mesh.exe` fuera de `app.asar`)

---

## 6. Incidencias pendientes (para MESH 0.7.2 / 0.8)

1. **Latencia del comando `status` en `Moodm.Agent` (~580–650 ms):** El comando `status` actual de `Moodm.Agent` serializa el snapshot completo (incluyendo bibliotecas/estadísticas) en cada poll. Para bajar la latencia IPC de Windows a `< 20 ms` en MESH 0.8, conviene agregar un comando ligero `media:now` o push de eventos en `Moodm.Agent`.
2. **Validación manual interactiva del toggle en UI:** Ya tienes el nuevo `app.asar` corriendo en `Moodm.exe`; en **Configuración → Widgets / Overlay → MOODM MESH 0.7**, activa el interruptor y verifica visualmente el widget mientras alternas entre Spotify, Apple Music y Moodm antes de apagar el modo solo lectura.
3. **Persistencia (`moodm.db`):** MESH sigue sin escribir en `moodm.db` ni registrar escuchas hasta MESH 0.8 (autoridad única de persistencia).

---

## 7. Procedimiento de Rollback (1 comando)

Si deseas regresar exactamente a la versión previa sin perder configuración, biblioteca ni historial:

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Moodm\Backups\pre-mesh-0.7.1-20261124-112110\rollback.ps1"
```

El script detiene `Moodm.exe`, restaura el `app.asar` original, verifica su SHA-256 (`365A12AAD17819879D60D73D39EBD44B3B8DB9231DC2B6B7FF505DBB0F93C693`) y deja `moodm.db` intacto.
