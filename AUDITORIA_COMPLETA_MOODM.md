# Auditoría Técnica y Funcional Exhaustiva — Moodm (`electron/`, `windows/`, `accounts/`)

**Fecha de auditoría (UTC):** `2026-11-22`  
**Directorio auditado:** `c:\Users\urite\Documents\Codex\2026-09-23\s-yo-lo-construir-a-como\outputs\moodm`  
**Alcance:** Auditoría integral de solo lectura sobre los tres subsistemas de escritorio y nube de Moodm: `electron/`, `windows/` y `accounts/`.

---

## 1. Encabezado y Alcance

### 1.1 Objetivo
Realizar una auditoría técnica, de seguridad, de integridad de datos, de rendimiento y funcional de extremo a extremo sobre la aplicación **Moodm**, inspeccionando archivo por archivo el código fuente activo, los contratos entre procesos e infraestructura, todas las vistas/rutas/controles interactivos de la interfaz, y ejecutando verificaciones estáticas, suites de pruebas e inspección aislada de la UI en tiempo de ejecución.

### 1.2 Subsistemas Auditados
1. **`electron/`** (Aplicación de escritorio Electron + React + TypeScript + Vite + Rust/WASM `signer`):
   - Frontend React (`electron/src/`): rutas, vistas principales y heredadas, modales, popovers, `PlayerDock`, ventanas flotantes `#/overlay` y `#/nova`, `MoGuide`, temas, localización i18n, stores Zustand, motores de audio (`playerEngine`, `playerRuntime`, `pitchShifter`, `kawarpEngine`, `inAppPlayer`, `vaultClient`), motores de letras/sincronización (`playbackClock`, `vocalSyncEngine`, `lyricsParser`, `lyricsService`, `useLyricsAnimator`, `translations`), módulo `Undertone` / `Undertone Play` (DSP + AlphaTab) y módulo `Pulse`.
   - Proceso principal y nativo (`electron/electron/`): `main.ts`, `preload.ts`, seguridad IPC, deeplinks `moodm://`, auto-updater Ed25519/SHA-256, `vault.ts` / `vault-codec.ts`, `moodm-agent.ts`, `system-bridge.ts`, `nova.ts`, `overlay.ts`, `touchbar.ts`, `moodm-lyrics.ts`, `pulse-service.ts`, `undertone-service.ts`, `account-storage.ts`, `crypto.ts` + `signer/` (Rust).
2. **`windows/`** (Ecosistema nativo Windows en C# / .NET 10 / WinUI 3 / WinForms):
   - `Moodm.Core`: modelos de dominio, `PlaybackTracker`, `PlaybackPosition`, `ArtworkIdentity`, `LibraryAnalytics`, `Lyrics`, `MusicCatalog`, `SocialProfile`, `SpectrumAnalyzer`.
   - `Moodm.Data`: `ListeningRepository` sobre SQLite WAL, cola `sync_queue`, exportación CSV.
   - `Moodm.Agent`: watcher GSMTC WinRT (`MediaWatcher.cs`), servidor `NamedPipeServerStream` y bucle de observación (`Program.cs`).
   - `Moodm.SystemBridge`: puente stdio JSONL para control de volumen WASAPI CoreAudio e inspección/desplazamiento de barra de tareas vía UIA/Win32.
   - `Moodm.App`: aplicación WinUI 3 (`MainWindow`, `AccountClient`, `AccountViews`, `SocialClient`, `SocialViews`, `InsightViews`, `LibraryViews`, `LyricsViews`, `SettingsV2`, `MoodmWidgetWindow`, `VisualizerAudio`, `VisualizerWindow`).
   - `Moodm.Tests` e `installer/`: suite xUnit e instalador WinForms (`MoodmInstaller.cs`, `CinematicInstallerVisuals.cs`).
3. **`accounts/`** (Backend de cuentas, metadatos y capa social en Cloudflare Workers + D1 + Better Auth):
   - Endpoints en `accounts/src/` (`index.ts`, `auth.ts`, `recovery.ts`, `social.ts`, `meta.ts`, `security-helpers.ts`).
   - Migraciones y seeds SQL (`migrations/0001_accounts.sql`, `migrations/0002_social.sql`, `seed_official.sql`, `seed_real_official_user.sql`, `release_10_0_0.sql`), scripts de seguridad/pruebas (`security/revoke-pre-rc-sessions.sql`, `scripts/test-auth.mjs`, `scripts/check-deploy.mjs`, `scripts/setup-prod-user.mjs`) y configuración (`wrangler.jsonc`, `package.json`, `tsconfig.json`).

### 1.3 Metodología y Política Estricta de Solo Lectura (R5)
- **Cero mutaciones de código fuente, configuraciones o paquetes:** Ningún archivo de código fuente, configuración o dependencia en `electron/`, `windows/` o `accounts/` fue editado.
- **Protección absoluta de bases de datos y entorno instalado:** Ninguna prueba leyó en escritura ni modificó `%LOCALAPPDATA%\Moodm\moodm.db`, `%LOCALAPPDATA%\Moodm\WindowsMvp\moodm.db`, `%LOCALAPPDATA%\Moodm\favorites.json`, `%LOCALAPPDATA%\Moodm\App`, ni las 24 copias/snapshots `moodm.db*` en `backup-2026-10-30/`, `backup-ui-2026-11-02/` y `recovery/`.
- **Aislamiento total de red y runtime UI:** La inspección en tiempo de ejecución de `electron/dist/` se realizó sirviendo los artefactos estáticos en modo solo lectura sobre `127.0.0.1` en un puerto efímero con Chromium headless (`chrome-headless-shell.exe`) vía CDP, perfil temporal desechable en `%TEMP%` y bloqueo de red (`Fetch.enable` → `BlockedByClient`) para el 100% de los dominios externos y endpoints de autenticación/salud. Nunca se ejecutó `wrangler deploy` ni mutaciones remotas.

---

## 2. Resumen Ejecutivo

### 2.1 Tabla Consolidada de Hallazgos Únicos Verificados (`97` totales)

Los hallazgos fueron reconciliados y deduplicados 1-a-1 entre subsistemas (fusionando el antiguo `EENG-004` / `system-bridge.ts:53` dentro de `WIN-009` para evitar doble conteo del bloqueo de `Moodm.SystemBridge`, acotando `ELEC-028` [antes `EENG-022`] al ámbito no solapado con `ACC-002`, y reclasificando `ACC-003` a `Bajo` tras verificar en disco que `/social` activo y `authStore.ts` sí cumplen el contrato vigente):

| Subsistema | Crítico | Alto | Medio | Bajo | Total único |
|---|---:|---:|---:|---:|---:|
| **`electron/`** (`ELEC-001` .. `ELEC-054`) | 2 | 13 | 27 | 12 | **54** |
| **`windows/`** (`WIN-001` .. `WIN-025`) | 3 | 13 | 7 | 2 | **25** |
| **`accounts/`** (`ACC-001` .. `ACC-018`) | 2 | 4 | 9 | 3 | **18** |
| **TOTAL GENERAL** | **7** | **30** | **43** | **17** | **97** |

### 2.2 Hallazgos Críticos Inmediatos (`7`)
1. **`ELEC-001` — Registro de `vault:*` IPC con `mainWindow === null`:** `registerVaultIpc(mainWindow)` en `electron/electron/main.ts:986` captura `null` por valor antes de `createWindow()` (`:1586`). Esto anula la validación de remitente en toda la bóveda cifrada (`!mainWindow` siempre es `true`) y silencia el evento `vault:saved`.
2. **`ELEC-002` — Ausencia de `isTrustedMainSender` en IPCs privilegiados y permisos previos a `createWindow`:** Ventanas secundarias (`#/overlay`, `#/nova`) comparten el mismo `preload.cjs` completo y pueden invocar limpieza destructiva de almacenamiento (`storage:clear-audio-cache`), firma criptográfica HMAC (`signer:sign-raw-payload`, `signer:sign-request`) y control de ventana principal sin verificación de origen.
3. **`WIN-001` — Respuestas `"ok"` / `"unavailable"` con CRLF rompen `JSON.parse` en Electron:** `Moodm.Agent/Program.cs:54,59,90-91` escribe `"ok\r\n"` mediante `StreamWriter`; `electron/electron/moodm-agent.ts:400-401,611-613` corta por `\n`, dejando `"ok\r"` y provocando `SyntaxError` en `JSON.parse`.
4. **`WIN-002` — Comandos de reproducción y `seek:` rotos entre UI y `Moodm.Agent`:** `LyricsViews.cs:319-322,388-390` envía `"prev"`, `"toggle"`, `"next"` y `"seek:<ms>"` que devuelven `{"error":"Unknown command"}` en `Program.cs:100`; `electron/src/features/moodm/pages.tsx:999` también envía `seek:<ms>` rechazado por la whitelist de `moodm-agent.ts:583-589`.
5. **`WIN-003` — Doble inversión de favoritos entre Electron y `Moodm.Agent`:** `favorite:<trackId>` es un toggle ciego ejecutado primero localmente por Electron (`updateLocalFavorite` en `moodm.db` + `favorites.json`) y luego reenviado al agente (`repository.ToggleFavorite` sin transacción en SQLite), revirtiendo de inmediato al eliminar un favorito.
6. **`ACC-001` — `browserBridge.ts` ignora la cabecera `set-auth-token` exigida por `bearer({ requireSignature: true })`:** En modo navegador, `browserBridge.ts:74-87` guarda `data.token` sin firma HMAC en `localStorage` (y no guarda token en `register`), causando que `/api/auth/get-session` rechace todas las sesiones autenticadas.
7. **`ACC-002` — `browserBridge.ts` invoca `/v1/auth/reset-password` en lugar de `/v1/auth/recover-with-key`:** La recuperación por clave de emergencia (`MOODM-XXXX-XXXX-XXXX`) en modo navegador envía `recoveryKey` al endpoint de código por correo (`/v1/auth/reset-password`), recibiendo siempre `400 "Código temporal inválido."`.

### 2.3 Riesgos Transversales Principales
- **Fronteras IPC y privilegios de ventanas secundarias (`ELEC-001`, `ELEC-002`, `ELEC-008`):** `sandbox: false` y `devTools: true` activos incluso en empaquetado de producción combinados con un `preload.ts` monolítico compartido con `#/overlay` y `#/nova`.
- **Desincronización de contratos entre capas (`WIN-001`, `WIN-002`, `WIN-003`, `WIN-009`, `ELEC-015`, `ACC-001`, `ACC-002`, `ACC-008`):** Rutas `/v1/tracks/*` inexistentes en el Worker devolviendo `index.html` (`SyntaxError`), doble puente de Overlay (`ELEC-003`), `Moodm.SystemBridge` fuera de solución y desactivado (`WIN-009`), y endpoints legacy en `AccountClient.cs` (`WIN-021`).
- **Concurrencia y estabilidad de captura/persistencia (`WIN-004`, `WIN-005`, `WIN-006`, `WIN-007`, `WIN-014`, `WIN-015`, `ACC-006`):** Lectura WinRT GSMTC sin cancelación ni protección COM, pipe IPC de instancia única, commits SQLite cada segundo sin dirty-check, condiciones de carrera en `VisualizerAudio` y verificaciones TOCTOU (`SELECT` + `DELETE` no atómico) en `accounts/src/recovery.ts`.
- **Deuda técnica por código heredado desconectado (`ELEC-012`, `ELEC-050`, `WIN-012`, `WIN-025`):** 13 archivos heredados de Ocean UI sin montar (incluyendo `UpdateModal`, `SettingsModal`, `AudioTab`, `StorageTab`, `PersonProfilePage`), `ArtistProfileShell` sobrescribiendo la vista real de artista en WinUI 3, y divergencias de versiones (`15.0.4` en Electron vs `6.0.4` / `7.4.0` / `10.5.9` en Windows).

---

## 3. Mapa de Cobertura (R1 y R4)

### 3.1 Subsistema `electron/` (`419` archivos en `src/` + `28` en `electron/` + `10` configuración/scripts/Rust)

| Área / Carpeta | Cantidad de archivos | Estado de inspección | Detalle de módulos y separación Activo vs. Heredado |
|---|---:|---|---|
| **Raíz, build y firmador Rust** | 10 archivos | 100% inspeccionado | `package.json` (158 lín.), `vite.config.ts` (105), `tsconfig.json` (30), `vitest.config.ts` (16), `index.html` (35), `public/cover-sw.js` (99), `scripts/repack-asar.cjs` (114), `signer/src/lib.rs` (11), `signer/src/crypto.rs` (163), `signer/src/ffi.rs` (168). |
| **Proceso Principal, Preload e IPC (`electron/electron/`)** | 28 archivos | 100% inspeccionado | `main.ts` (1,952 lín.), `preload.ts` (605), `ipc-security.ts` (93), `deeplink.ts` (61), `inapp-updater.ts` (500), `updater-security.ts` (131), `account-storage.ts` (185), `endpoints.ts` (38), `crypto.ts` (234), `signer.ts` (3 lín. WASM base64), `bundle-manager.ts` (349), `external-apis.ts` (114), `history-migration.ts` (70), `lyric-translation.ts` (129), `netdiag.ts` (78), `moodm-agent.ts` (693), `moodm-lyrics.ts` (724), `nova.ts` (914), `overlay.ts` (561), `pronunciation.ts` (30), `sleep-blocker.ts` (19), `pulse-service.ts` (371), `system-bridge.ts` (154), `touchbar.ts` (190, huérfano), `undertone-service.ts` (1,221), `vault.ts` (386), `vault-codec.ts` (117), `sqlite.d.ts` (10). *(Nota: existen además archivos `.test.ts` en `electron/electron/` ejecutados en Vitest).* |
| **`src/` Entrada, App y Assets** | 10 archivos | 100% inspeccionado | **Activos:** `main.tsx` (27), `electron.d.ts` (7), `vite-env.d.ts` (2), `app/App.tsx` (123), `app/DeeplinkHandler.tsx` (48), `app/EnvironmentWarning.tsx` (47), `app/globals.css` (429), `app/routes.tsx` (47). **Heredados/Test:** `app/AppShell.tsx` (37, no montado), `app/EnvironmentWarning.test.tsx` (65), `assets/animations/clean_duck.json` (1, usado solo en `StorageTab` no montado). |
| **`src/features/auth/` y `connectivity/`** | 19 archivos | 100% inspeccionado | **Activos:** `authStore.ts` (380), `AuthLock.tsx` (37), `LoginPage.tsx` (904), `moodm-access.css` (45), `diagnostics.ts` (155), `dump.ts` (91), `failureKind.ts` (24), `connectivityStore.ts` (111), `ConnectivityWall.tsx` (214), índices. **Auxiliar/Tests:** `useProfile.ts` (3) y 7 archivos `.test.{ts,tsx}`. |
| **`src/features/moodm/`** | 79 archivos | 100% inspeccionado | `45` módulos fuente (`MoodmFrame.tsx`, `PlayerDock.tsx`, `MoodmOverlaySync.tsx`, `MoodAtmosphere.tsx`, `MoGuide.tsx`, `AccountSwitcherModal.tsx`, `pages.tsx` 3,717 lín., `Music.tsx`, `MusicAlbumsSection.tsx`, `Collections.tsx`, `Replay.tsx`, `ArtistHistory.tsx`, `StoriesPage.tsx`, `Social.tsx`, `InlineLyrics.tsx`, `ProfileCustomization.tsx`, `AppearancePalette.tsx`, `Pronunciation.tsx`, `AutoStickerVideo.tsx`, `MedalBadge3D.tsx`, `state.tsx`, `collectionsStore.ts`, `lyricOffsets.ts`, `lyricsPersonalization.ts`, `useCurrentLyricPreview.ts`, `moodmAiEngine.ts`, `spotifyAndAlbumAudio.ts`, `inAppPlayer.ts`, `volumeControl.ts`, `ownerAccess.ts`, `albums.ts`, `achievements.ts`, `atmosphere.ts`, `listeningThresholds.ts`, `lyricSections.ts`, `musicCatalog.ts`, `musicRatings.ts`, `publicArtwork.ts`, `recent.ts`, `replayModel.ts`, `replayPalettes.ts`, `sessionConsolidation.ts`, `vaultClient.ts`, más `PlayableMusicSection.tsx` y `MoodmWidget.tsx` heredados no montados) + `8` CSS (`moodm.css`, `refinement.css`, `studio.css`, `musicRedesign.css`, `archive.css`, `mo-guide.css`, `mo-welcome.css`, `widget.css`) + `26` `.test.{ts,tsx}`. |
| **`src/features/pulse/` y `undertone/`** | 35 archivos | 100% inspeccionado | **Pulse (7):** `PulsePage.tsx`, `PulseWidgets.tsx`, `pulseStore.ts`, `pulseEngine.ts`, `types.ts`, `pulse.css`, `pulse.test.tsx`. **Undertone (28):** `UndertonePage.tsx`, `undertoneStore.ts`, `UndertoneBreakdownGrid.tsx`, `SpectrogramCanvas.tsx`, `modules/*` (7 módulos), `play/*` (`PlayModule.tsx`, `InstrumentStage.tsx`, `CalibrationModal.tsx`, `AlphaTabScoreView.tsx`, `liveAudioCapture.ts`, `performanceEngine.ts`, `playInstruments.ts`, `playTypes.ts`, `scoreImporter.ts`, `play.test.tsx`), `demoDataset.ts`, `dspAnalyzer.ts`, `musicTheory.ts`, `studioAudioEngine.ts`, `types.ts`, `undertone.css`, `undertone.test.tsx`. |
| **`src/features/overlay/`, `nova/`, `touchbar/`, `navigation/`** | 29 archivos | 100% inspeccionado | **Overlay (7):** `OverlayPlayer.tsx`, `useOverlaySync.ts`, `overlaySettingsStore.ts`, `shortcutUtils.ts`, `contracts.ts`, `index.ts`, test. **Nova (5):** `NovaWidget.tsx`, `novaSettingsStore.ts`, `useNovaSync.ts`, `contracts.ts`, `index.ts`. **TouchBar (3):** `useTouchBarSync.ts`, `contracts.ts`, `index.ts`. **Navigation (14):** `WindowControls.tsx` y `useDisableButtonFocus.ts` activos; `AppFrame.tsx` (1,224 lín.), `RightDrawer.tsx` (1,157), `Sidebar.tsx` (238), `PageTransition.tsx` (36) y `useGlobalShortcuts.ts` heredados no montados; `shortcutGuards.ts` + 4 tests. |
| **`src/features/settings/`, `updater/`, `profile/`, `player/`** | 49 archivos | 100% inspeccionado | **Settings/Updater/Profile:** `OverlayTab.tsx`, `AboutTab.tsx`, `controls.tsx`, `customizationStore.ts`, `useThemeCustomizationSync.ts` y `updaterStore.ts` activos; `SettingsModal.tsx`, `AppearanceTab.tsx`, `CustomizationTab.tsx`, `AudioTab.tsx`, `PlaybackTab.tsx`, `StorageTab.tsx`, `PixelEditionSettings.tsx`, `UpdateModal.tsx`, `UpdateToastBridge.tsx` y `PersonProfilePage.tsx` (1,217 lín.) heredados no montados. **Player:** `playerEngine.ts`, `playerRuntime.ts`, `pitchShifter.ts`, `playbackTelemetry.ts`, `kawarpEngine.ts`, `volume.ts`, `playerStore.ts`, `usePlayerState.ts`, `useAppIconSync.ts` activos; `MiniPlayer.tsx` (941), `FullscreenPlayer.tsx` (562), `SongCard*`, `SpeedPitchPicker`, `TimelineSlider`, `VolumePicker` heredados/tests. |
| **`src/features/{artist,collection,home,library,search,covers,lyrics}`, `themes/`, `languages/`, `shared/`** | 198 archivos | 100% inspeccionado en código activo, contratos y motores | **Activos:** `covers/` (`CoverSwRegistrar`, `AppImage`, `coverArt`, `coverSigner`), `lyrics/` (motores `playbackClock.ts`, `vocalSyncEngine.ts`, `lyricsParser.ts`, `lyricsService.ts`, `lyricsStore.ts`, `lyricsCache.ts`, `translations.ts`, `syllables.ts` + tests; `LyricsProviderIsland.tsx` no montado), `themes/` (`ThemeProvider`, `theme-storage`, `PixelMosaicBackground`; `PixelPlayer.tsx` no montado), `languages/` (`I18nProvider`, `translator`, `locales/{en,es,ru,uk}.json`), `shared/` (`api/*` 7 archivos, `cache/queryCache.ts`, `presence/*`, `storage/*`, `telemetry/*`, `utils/*`, `hooks/*`, `ui/*` 28 archivos). **Heredados no montados:** `features/artist/` (6), `features/collection/` (6), `features/home/` (9, tipo `useDailyMixes` importado por `moodmAiEngine.ts`), `features/library/` (27), `features/search/` (12). |

> **Cifras consolidadas `electron/`:** `419` archivos totales en `electron/src/` + `28` archivos fuente en `electron/electron/` + configuración/scripts/Rust. De los `343` módulos `.ts`/`.tsx` de producción en `electron/src/` y `electron/electron/` (excluyendo `.d.ts` y `.test.*`), `223` (`65.0%`) no tienen archivo de prueba dedicado ni importación directa desde tests.

### 3.2 Subsistema `windows/` (`63` archivos activos / `8,699` líneas inspeccionadas)

| Proyecto / Carpeta | Archivos | Líneas totales | Cobertura y rol |
|---|---:|---:|---|
| **Raíz `windows/`** | 4 | 126 | `Moodm.sln` (91), `Directory.Build.props` (9), `global.json` (2, SDK `10.0.401`), `build.ps1` (24). |
| **`Moodm.Core`** | 10 | 996 | `Moodm.Core.csproj` (2), `Models.cs` (57), `PlaybackTracker.cs` (99), `PlaybackPosition.cs` (12), `ArtworkIdentity.cs` (22), `LibraryAnalytics.cs` (140), `Lyrics.cs` (475), `MusicCatalog.cs` (31), `SocialProfile.cs` (99), `SpectrumAnalyzer.cs` (59). |
| **`Moodm.Data`** | 2 | 144 | `Moodm.Data.csproj` (2), `ListeningRepository.cs` (142). |
| **`Moodm.Agent`** | 3 | 259 | `Moodm.Agent.csproj` (5), `MediaWatcher.cs` (129), `Program.cs` (125). |
| **`Moodm.SystemBridge`** | 1 | 787 | `Program.cs` (787) — sin `.csproj`, fuera de `Moodm.sln` y `build.ps1`. |
| **`Moodm.App`** | 31 | 4,622 | `Moodm.App.csproj`, `App.xaml*`, `MainWindow.xaml*` (37+372), `MainPage.xaml*` (19+21, muerto), `AccountClient.cs` (182), `AccountViews.cs` (335), `ArtistProfileViews.cs` (18), `ChartViews.cs` (76), `DashboardAtmosphere.cs` (137), `InsightViews.cs` (222), `LibraryViews.cs` (206), `LyricsViews.cs` (667), `MoodmWidgetWindow.cs` (424), `PreviewData.cs` (29), `SearchViews.cs` (53), `SettingsV2.cs` (343), `SocialClient.cs` (37), `SocialViews.cs` (1,164), `UiPreferences.cs` (150), `VisualizerAudio.cs` (56), `VisualizerPalette.cs` (83), `VisualizerWindow.cs` (168), manifiestos y `PublishProfiles`. |
| **`Moodm.Tests`** | 10 | 310 | `Moodm.Tests.csproj` (2) + 9 suites xUnit (`ArtworkIdentityTests`, `LibraryAnalyticsTests`, `ListeningTests`, `LyricHighlightTests`, `LyricsTests`, `MusicCatalogTests`, `PlaybackPositionTests`, `SocialProfileTests`, `SpectrumAnalyzerTests`). |
| **`installer/`** | 2 | 1,455 | `CinematicInstallerVisuals.cs` (357), `MoodmInstaller.cs` (1,098). |
| **Total `windows/`** | **63** | **8,699** | **100% de archivos activos inspeccionados** (excluyendo `bin/`, `obj/`, `Assets/` y binarios compilados), más cruce con `electron/electron/moodm-agent.ts` (693) y `system-bridge.ts` (154). |

### 3.3 Subsistema `accounts/` (`29` archivos inspeccionados)

| Categoría / Archivo | Archivos | Líneas | Rol principal |
|---|---:|---:|---|
| **Código fuente Worker (`accounts/src/`)** | 6 | 1,685 | `index.ts` (206), `auth.ts` (116), `recovery.ts` (800), `security-helpers.ts` (225), `social.ts` (222), `meta.ts` (116). |
| **Migraciones, seeds y SQL (`accounts/migrations/`, raíz, `security/`)** | 7 | 258 | `0001_accounts.sql` (15), `0002_social.sql` (67), `seed_official.sql` (53), `seed_real_official_user.sql` (76), `release_10_0_0.sql` (37), `security/revoke-pre-rc-sessions.sql` (5), más verificación de `better-auth` `bearer/index.mjs` y `hmac.mjs` en `node_modules/`. |
| **Scripts (`accounts/scripts/`)** | 5 | 358 | `check-deploy.mjs` (6), `do-reset.mjs` (6), `schema.mjs` (11), `setup-prod-user.mjs` (18), `test-auth.mjs` (317). |
| **Configuración, docs, logs y lockfiles** | 11 | — | `wrangler.jsonc` (22), `package.json` (18), `tsconfig.json` (1), `.dev.vars.example` (8), `.dev.vars` (8, inspeccionado solo claves/longitudes), `README.md` (49), `resend-domain-setup.json` (40), `dev.log` (111), `dev-error.log` (3), `pnpm-workspace.yaml` (3), `package-lock.json` (1,964), `pnpm-lock.yaml` (1,203). *(Nota: 6+6+5+12 = 29 archivos totales inventariados).* |

---

## 4. Resultados de Verificación Estática, Pruebas y Ejecución Aislada (R3)

### 4.1 Resultados en `electron/`
1. **Chequeo de tipos TypeScript:**
   - `npx tsc --noEmit --pretty false` → **Exit code `0`** (`0` errores diagnósticos).
   - `npx tsc -b -v --dry` → **Exit code `0`** (verifica el único proyecto `tsconfig.json` con `"noEmit": true`; no se ejecutó en modo no-dry para preservar la marca de tiempo de `electron/tsconfig.tsbuildinfo` de `2026-11-18T14:04:11.6509264Z`).
   - **Lint:** `eslint` (`^9`) figura en `devDependencies`, pero no existe `eslint.config.js` ni script `"lint"` en `electron/package.json`.
2. **Suite de pruebas (`npx vitest run --reporter=verbose`, Vitest `v4.1.12`):**
   - **Exit code:** `1` (`112.84 s`).
   - **Archivos de prueba:** `98` totales — **`97 passed`**, **`1 failed`**.
   - **Pruebas individuales:** `457` totales — **`456 passed`**, **`1 failed`**, `0 skipped`.
   - **Fallo exacto (`1 / 457`):** `electron/moodm-lyrics.test.ts:50-51` (`Moodm lyrics lookup > sends duration in seconds to LRCLIB and identifies Moodm version in User-Agent`):
     ```text
     FAIL  electron/moodm-lyrics.test.ts > Moodm lyrics lookup > sends duration in seconds to LRCLIB and identifies Moodm version in User-Agent
     AssertionError: expected { Object (User-Agent) } to match object { 'User-Agent': StringMatching{…} }
     - Expected: "User-Agent": StringMatching /^Moodm\/15\.0\.3/
     + Received: "User-Agent": "Moodm/15.0.4 (Windows Studio Edition)"
     ```
     Causa: `electron/package.json` fue actualizado a `"15.0.4"`, por lo que `process.env.npm_package_version` en `moodm-lyrics.ts:67` devuelve `"15.0.4"` mientras el test exige `/^Moodm\/15\.0\.3/` (y `moodm-lyrics.ts:67` retiene `'15.0.3'` como fallback).
   - **Errores no controlados (`3`):** `EnvironmentTeardownError: [vitest-worker]: Closing rpc while "onUserConsoleLog" was pending` originados en `src/features/player/engine/playerStateMachine.test.ts` por logs asíncronos posteriores al teardown.
   - **Inestabilidad observada (flaky):** `electron/moodm-agent.test.ts:60` (benchmark de 25,000 filas SQLite) pasó en `worker_static_checks` pero superó el timeout por defecto de `5000 ms` en una corrida previa bajo carga concurrente.
   - **Advertencias relevantes:** `224` advertencias de React `act(...)`, `59` de `Window's scrollTo()`, `52` de `HTMLMediaElement's load()`, `45` de `HTMLMediaElement's pause()`, props DOM desconocidos en `Toast.test.tsx` (`dragConstraints`, `dragElastic`, `drag={false}`), cambio de input controlado a no controlado en `widget.test.tsx`, y `2` avisos de `Reduced Motion`.
   - **Efecto colateral de test:** `electron/electron/nova.test.ts:50` mockea `app.getPath: () => ""`, haciendo que `NovaManager.savePersistedSettings()` sobrescriba `electron/nova-settings.json` en el CWD durante cada corrida de Vitest (`ELEC-054`).
   - **Brecha de cobertura:** `223 / 343` (`65.0%`) módulos de producción en `electron/src` y `electron/electron` carecen de archivo de prueba e importación directa desde tests (incluyendo `main.ts`, `preload.ts`, `inapp-updater.ts`, `system-bridge.ts`, `touchbar.ts`, `undertone-service.ts`, `App.tsx`, `routes.tsx`, `pages.tsx`, `Music.tsx`, `ArtistHistory.tsx`, `SettingsModal`, `OverlayPlayer`, `NovaWidget`, `kawarpEngine.ts`, `pitchShifter.ts`, `browserBridge.ts`).

### 4.2 Resultados en `accounts/`
1. **Chequeo TypeScript (`npx tsc --noEmit --pretty false`):** **Exit code `0`**, `0` errores.
2. **Suite local (`node scripts/test-auth.mjs` bajo Node `v24.15.0`):** **Exit code `0`**. Salida:
   `Todas las pruebas de seguridad, PKCE, cifrado de recuperación, CORS y privacidad pasaron.` (con 4 `WARN [Better Auth]` esperados en `stderr` por rutas negativas).
3. **Brechas críticas de cobertura:** `scripts/test-auth.mjs` cubre `index.ts`, `auth.ts`, `recovery.ts` (parcial) y `security-helpers.ts`, pero tiene **0 pruebas** para `src/meta.ts` (`/v1/meta/*`), `src/social.ts` (`/v1/social/*`, `/v1/releases/*`, `/v1/official/posts`), `GET /v1/auth/oauth/google/start`, `GET /v1/auth/oauth/google/callback` y `POST /v1/auth/recovery-key/regenerate`. Además, la base SQLite en memoria de `test-auth.mjs:8` no activa `PRAGMA foreign_keys = ON;`.

### 4.3 Resultados en `windows/`
1. **Toolchain:** El `dotnet` en `PATH` del sistema (`8.0.420`) falla contra `windows/global.json` (`10.0.401`, código `-2147450725`). El SDK fijado por `windows/build.ps1:4` en `work/tooling/dotnet/dotnet.exe` corresponde a **.NET SDK `10.0.401`** (MSBuild `18.9.11`).
2. **Compilación (`dotnet build Moodm.sln --no-restore -c Debug --nologo`):** **Exit code `0`**. Compiló `Moodm.Core`, `Moodm.Data`, `Moodm.Agent`, `Moodm.Tests` y `Moodm.App` con `0` errores y `4` advertencias `CS8602` en `Moodm.Tests/LyricsTests.cs:64-67` (`parsed[1].Words[0]` y `[1]` sin operador `!` tras `Assert.NotNull`).
3. **Pruebas (`dotnet test Moodm.Tests/Moodm.Tests.csproj --no-restore`):**
   - `Release`: **42/42 aprobadas**, 0 fallidas, 0 omitidas (`486 ms` ejecución / `1.9172 s` total).
   - `Debug`: **42/42 aprobadas**, 0 fallidas, 0 omitidas (`494 ms`) tras compilar `Debug` en la verificación estática (actualizando el binario previo desactualizado de `10/10` pruebas).
4. **Brechas:** `windows/Moodm.SystemBridge/Program.cs` carece de `.csproj`, está fuera de `Moodm.sln` y `build.ps1`, y no se compila ni prueba. `Moodm.Agent`, `Moodm.SystemBridge`, `Moodm.App` e `installer/` tienen **0 pruebas automatizadas**.

### 4.4 Verificación Aislada de la UI en Tiempo de Ejecución (`electron/dist/` + CDP)
La inspección se ejecutó en tres pasadas aisladas (Pasada A en modo navegador puro con `browserBridge.ts`; Pasadas B y C con mock de `window.oceanElectron` en memoria sobre las **21 rutas** de `routes.tsx` + `#/overlay` + `#/nova`, `MoGuide`, `PlayerDock`, `WindowControls`, 9 pestañas de `/settings` y 6 atajos de teclado):

1. **Pasada A (Modo navegador sin `window.oceanElectron` nativo):**
   - `EnvironmentWarning` no se mostró (`hasOceanElectron: true, isElectronFlag: false, envWarningVisible: false`) por el proxy de `browserBridge.ts:171` (`ELEC-051`).
   - Navegar directamente a `#/login` redirigió de vuelta a `#/` (`AuthLock.tsx:20-25` + `browserBridge.ts:135-136`, `ELEC-011`).
   - En `#/` se observó el aviso esperado de degradación local: `"No se pudo cargar el historial local. Reintentando conexión…"`, y los botones de transporte del `PlayerDock` quedaron correctamente `disabled`.
   - `0` excepciones JS no capturadas.
2. **Pasadas B y C (Navegación completa de 23 vistas, `MoGuide`, `PlayerDock`, `WindowControls`, 9 pestañas de `/settings`, 6 atajos):**
   - **`MoGuide`:** Probado en `/` (`"¡Hola, Auditor!"` → `"Cómo funciona"` → `"Anterior"` → `"Entendido"` → `closedAfterDone: true`) y `"Omitir"`.
   - **`PlayerDock`:** `Anterior` (`media:previous`), `Pausar`/`Reproducir` (`media:toggle` con cambio de etiqueta), `Siguiente` (`media:next`), `Añadir a favoritos` (`favorite:trk-ivy` → `Quitar de favoritos`), `Alternar widget flotante` (`toggleOverlay`), `Silenciar` (`volume:set:0.000:AppleMusic` → `Activar sonido`), popover `Agregar a playlist` (creó `"Audit Playlist"` y cerró con `mousedown` exterior), y slider `Volumen` (`0.42`).
   - **`WindowControls`:** `Minimize`, `Maximize`, `Close` invocaron IPC correctamente.
   - **Atajos de teclado (`MoodmFrame.tsx:135-189`):** `Ctrl+K`, `Ctrl+L`, `Ctrl+;`, `Ctrl+M`, `Ctrl+F` (`#/` → `#/explore`) y `Escape` en `#/lyrics` (`#/lyrics` → `#/explore`) funcionaron correctamente.
   - **Errores verbatim capturados en consola / runtime:**
     1. **Crash en `#/nova` al pulsar `Expandir HUD Nova` (`ELEC-014`):**
        ```text
        Error: Minified React error #31; visit https://react.dev/errors/31?args[]=object%20with%20keys%20%7Bid%2C%20title%7D for the full message or use the non-minified dev environment for full errors and additional helpful warnings.
            at Na (http://127.0.0.1:58702/assets/index-RBpE7uzE.js:8:37577)
        ```
     2. **Errores de parseo AlphaTex en `#/undertone/play` (`ELEC-041`):**
        ```text
        [AlphaTab][AlphaTex] Error while parsing alphaTex: There are errors in the parsed alphaTex, check the diagnostics for details
        parser diagnostics:
          Hint AT400(4,1)->(4,2): The dots separating score metadata, score contents and the sync points can be removed.
          Warning AT301(5,5)->(5,8): Metadata arguments should be wrapped into parenthesis.
        semantic diagnostics:
          Error AT209(9,25)->(9,28): Unexpected percussion articulation value 'am', expected: oneOf().
          Error AT209(10,29)->(10,31): Unexpected percussion articulation value 'f', expected: oneOf().
          Error AT209(11,25)->(11,27): Unexpected percussion articulation value 'c', expected: oneOf().
          Error AT209(12,29)->(12,31): Unexpected percussion articulation value 'g', expected: oneOf().
          Error AT209(13,25)->(13,28): Unexpected percussion articulation value 'am', expected: oneOf().
          Error AT209(14,29)->(14,31): Unexpected percussion articulation value 'f', expected: oneOf().
          Error AT209(15,25)->(15,27): Unexpected percussion articulation value 'c', expected: oneOf().
          Error AT209(16,29)->(16,31): Unexpected percussion articulation value 'g', expected: oneOf().
        ```
     3. **`TypeError` en `#/undertone` y `#/undertone/play` al pulsar `Pista actual` (`ELEC-042`):**
        ```text
        TypeError: Cannot read properties of undefined (reading 'bpm')
            at l4 (http://127.0.0.1:58702/assets/index-RBpE7uzE.js:147:42311)
        ```
        *(Y durante el barrido rápido secuencial en Pasada B tras ese fallo: `-32000: Inspected target navigated or closed` al pulsar `Demo conceptual`, no reproducido al aislar `Demo conceptual` en Pasada C).*
     4. **Fallo de reproducción en `#/pulse` (`Reproducir mix`) y `#/music` (`ELEC-015`):**
        ```text
        [LoadAndPlayError] nights::frank ocean SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
        [PlaybackError] nights::frank ocean Unexpected token '<', "<!DOCTYPE "... is not valid JSON
        [LoadAndPlayError] ivy::frank ocean SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
        [PlaybackError] ivy::frank ocean Unexpected token '<', "<!DOCTYPE "... is not valid JSON
        [LoadAndPlayError] pyramids::frank ocean SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
        [PlaybackError] pyramids::frank ocean Unexpected token '<', "<!DOCTYPE "... is not valid JSON
        [LoadAndPlayError] white ferrari::frank ocean SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
        ```
        Precedido de `GET /v1/tracks/*/lyrics`, `POST /v1/tracks/*/playback` y `POST /v1/tracks/*/radio` recibiendo `index.html`.
     5. **Advertencia en `#/music` (`Cargar audio local`):**
        `"File chooser dialog can only be shown with a user activation."` (y 11 miniaturas `https://i.ytimg.com/vi/.../hqdefault.jpg` bloqueadas por el aislamiento de red offline).

---

## 5. Matriz Completa de Vistas, Rutas, Modales, Atajos y Controles Interactivos (R2)

**Taxonomía R4 aplicada:** `OK` · `Bug` · `Sin efecto / Muerto` · `Inconsistente` · `Bloqueado / No verificable en runtime`.

### 5.1 Rutas de la Aplicación (`electron/src/app/routes.tsx`, `App.tsx`, `DeeplinkHandler.tsx`)

| Ruta / Entrada | Componente / Destino | Archivo y líneas | Estado R4 | Evidencia / Comportamiento verificado (estático + runtime) |
|---|---|---|---|---|
| `#/` | `Home` | `app/routes.tsx:24`, `features/moodm/pages.tsx:304` | **OK** | Renderizó `1722` chars; botón `Activar Moodm Pulse`, barra lateral y dock respondieron. |
| `#/music` | `Music` | `app/routes.tsx:25`, `features/moodm/Music.tsx` | **Bug** | Vista tabla reproduce con error JSON en `/v1/tracks/*/playback` (`ELEC-015`); vista cuadrícula solo filtra búsqueda (`ELEC-040`); `blob:` URLs locales sin `revokeObjectURL`; 11 miniaturas `i.ytimg.com` externas fallan offline. |
| `#/replay` | `Replay` | `app/routes.tsx:26`, `features/moodm/Replay.tsx:1292` | **Bloqueado / No verificable en runtime** | Para cuentas no incluidas en la whitelist SHA-256 (`ownerAccess.ts`), renderiza únicamente `./media/moodm-replay-soon.mp4` con `0/0` controles interactivos (`ELEC-032`). |
| `#/playlists` | `Collections` | `app/routes.tsx:27`, `features/moodm/Collections.tsx:1098` | **Bloqueado / No verificable en runtime** | Para cuentas no-owner renderiza únicamente `./media/moodm-playlists-soon.mp4` con `0/0` controles, contradiciendo la creación de playlists desde Dock/Lyrics/Pulse (`ELEC-032`). |
| `#/lyrics` | `Lyrics` | `app/routes.tsx:28`, `features/moodm/pages.tsx:861` | **Inconsistente** | En runtime respondió `6/6` controles y ocultó barra lateral/dock; estáticamente `freeScrollTimeoutRef` filtra timer/cierre obsoleto (`ELEC-048`) y popover sin `Escape` (`ELEC-049`). |
| `#/player` | `Lyrics` (alias) | `app/routes.tsx:29` | **OK** | En runtime `23/24` botones cambiaron estado (`-0.1s` ya en límite o delta mínimo). |
| `#/activity` | `History` | `app/routes.tsx:30`, `features/moodm/pages.tsx:1924` | **OK** | `8/8` botones respondieron correctamente en runtime. |
| `#/library` | `Library` | `app/routes.tsx:31`, `features/moodm/pages.tsx:3583` | **OK** | `9/9` botones y pestañas cambiaron estado correctamente (`Canciones` activa inicial). |
| `#/statistics` | `Statistics` | `app/routes.tsx:32`, `features/moodm/pages.tsx:2099` | **Inconsistente** | Controles de periodo/gráfica respondieron (`6/6` OK en runtime), pero suma base artificial de `+70 horas` en `resolveMonotonicListeningMs` (`ELEC-037`). |
| `#/undertone` | `UndertonePage` | `app/routes.tsx:33`, `features/undertone/UndertonePage.tsx` | **Bug** | `Pista actual` con análisis parcial lanza `TypeError` en `.bpm` (`ELEC-042`); loop RAF recreado 60x/s por `currentTimeSec` en deps (`ELEC-033`); en Pasada B `Demo conceptual` sufrió cierre `-32000` (en Pasada C aislada respondió `"92 BPM · La menor · 4/4 · -9.8 LUFS"`). |
| `#/undertone/play` | `UndertonePage (initialModule="play")` | `app/routes.tsx:34` | **Bug** | Emite 8 errores `AlphaTex Error AT209` + `AT301`/`AT400` en `playInstruments.ts:446-453` (`ELEC-041`), sufre el mismo `TypeError` en `.bpm` (`ELEC-042`), loop RAF 60x/s (`ELEC-033`) y desincronización en `CalibrationModal` (`ELEC-036`). |
| `#/pulse` | `PulsePage` | `app/routes.tsx:35`, `features/pulse/PulsePage.tsx` | **Bug** | Mood pills, Ollama insight, toggles (`pulseSetSettings`) y diario (`add`/`delete`) funcionan `OK`; sin embargo, `Reproducir mix` falla contra `/v1/tracks/*` devolviendo HTML (`SyntaxError`) y no inicia audio (`ELEC-015`). |
| `#/settings` | `Settings` | `app/routes.tsx:36`, `features/moodm/pages.tsx:2458` | **Bug** | Las 9 pestañas (`General`, `Personalización`, `Widget de Escritorio`, `Música y Calidad`, `Seguimiento`, `Spotify`, `Biblioteca y Datos`, `Cuenta`, `Acerca de`) cambiaron limpio en runtime (`Spotify` y `Cuenta` sin botones en cuerpo); tiene controles muertos (`moodm_interactive_bg`, `moodm_lyric_anim`, `moodm_lyric_size`, pitch local `−1 st`/`0`/`+1 st`), audio local desacoplado (`ELEC-030`, `ELEC-031`) y `Buscar actualizaciones` sin `UpdateModal` montado (`ELEC-012`). |
| `#/profile` | `Profile` | `app/routes.tsx:37`, `features/moodm/pages.tsx:3105` | **Bug** | Pestañas (`Resumen`, `Estadísticas`, `Favoritos`, `Medallas`, `Actividad`) y `Cambiar cuenta` funcionan; `Añadir cuenta` / `Crear nueva cuenta` rebotan en `AuthLock` (`ELEC-011`); `Editar perfil` duplica `Personalizar Banner e Identidad` y `Ver las 16 medallas →` no cierra el editor (`ELEC-052`). |
| `#/artists` | `ArtistHistory` (directorio) | `app/routes.tsx:38`, `features/moodm/ArtistHistory.tsx:837` | **OK** | Buscador libre operativo (dispara consultas externas Deezer/iTunes bloqueadas en offline). |
| `#/artist/:name` | `ArtistHistory` (perfil) | `app/routes.tsx:39`, `features/moodm/ArtistHistory.tsx` | **Bug** | `8/10` controles respondieron en runtime, pero clic en canciones de listas no reproduce la pista seleccionada (`ELEC-013`), botón `Seguir` es volátil en RAM y usa estadísticas sintéticas (`24.8 M`) (`ELEC-039`). |
| `#/person` | `Profile` (alias) | `app/routes.tsx:40` | **Inconsistente** | En runtime funciona igual que `#/profile` (`14/14` botones); ignora `PersonProfilePage.tsx` (1,217 líneas huérfanas, `ELEC-050`). |
| `#/explore` | `Library (explore)` | `app/routes.tsx:41`, `features/moodm/pages.tsx:3583` | **Inconsistente** | Pestañas `Artistas`/`Álbumes` cambian; enviar prompt vacío en `Generar sesión con Moodm DJ` es no-op silencioso (`ELEC-053`) y tarjetas Moodm DJ no tienen acción de reproducción (`ELEC-049`). |
| `#/stories` | `StoriesPage` | `app/routes.tsx:42`, `features/moodm/StoriesPage.tsx` | **OK** | Verificado en runtime (`739` chars de resumen de hitos de solo lectura, `0/0` botones). |
| `#/social` | `Social` | `app/routes.tsx:43`, `features/moodm/Social.tsx` | **OK** | Verificado en runtime (`397` chars, botón `Buscar` deshabilitado cuando el campo está vacío; contrato alineado con `accounts/src/social.ts`). |
| `#/login` | `LoginPage` | `app/routes.tsx:44`, `features/auth/ui/LoginPage.tsx` | **Bug** | En modo anónimo todos los controles funcionan (`18` botones, toggle contraseña, registro 2 pasos, recuperación, Google OAuth, continuar local, cuentas guardadas, selector de álbumes); en modo navegador sin token, `AuthLock` redirige `#/login` → `#/` (`ELEC-011`). |
| `*` (catch-all) | `<Navigate to="/" replace />` | `app/routes.tsx:45` | **Bug** | Absorbe silenciosamente rutas rotas emitidas por `DeeplinkHandler` (`/artist?id=...`, `/collection?type=...`) (`ELEC-009`). |
| `#/overlay` | `OverlayPlayer` | `app/App.tsx:83-96` | **Bug** | En runtime aislado los 5 botones responden sin errores; pero en ventana principal activa sufre doble disparo por `useOverlaySync` + `MoodmOverlaySync` (`ELEC-003`), re-registro `keydown` 60x/s (`ELEC-034`), sin `ErrorBoundary` compacto ni `I18nProvider` (`ELEC-038`), y `useDisableButtonFocus` (`ELEC-045`). |
| `#/nova` | `NovaWidget` | `app/App.tsx:68-81` | **Bug** | Píldora compacta funciona; pulsar `Expandir HUD Nova` produce **crash fatal React Error #31** cuando `track.album` es `{ id, title }` (`ELEC-014`), sin `ErrorBoundary` compacto ni `I18nProvider` (`ELEC-038`), menú de idioma sin `Escape` (`ELEC-049`) y `useDisableButtonFocus` (`ELEC-045`). |
| `moodm://artist\|album\|playlist` | `DeeplinkHandler` | `app/DeeplinkHandler.tsx:28-36` | **Bug** | Navega a `/artist?id=` y `/collection?type=` inexistentes en `routes.tsx` (`ELEC-009`). |

### 5.2 Shell Principal, Barra Lateral, Ventana, `MoGuide` y Modales Globales

| Vista / Componente | Control / Elemento | Archivo y líneas | Manejador / Destino | Estado R4 | Evidencia / Observaciones |
|---|---|---|---|---|---|
| `MoodmFrame` (Modo inmersivo `/lyrics`) | Botón `Volver a Inicio` | `features/moodm/MoodmFrame.tsx:263` | `navigate('/')` | **OK** | Verificado en runtime en `#/lyrics`. *(Nota: el logo lateral en `MoodmFrame.tsx:301-306` es un `<div>` estático sin `onClick`).* |
| `MoodmFrame` (Sidebar) | Enlaces `<NavLink>` principales y secundarios | `features/moodm/MoodmFrame.tsx:314-355` | React Router `<NavLink>` | **OK** | Navegación completa operativa; se oculta en `/lyrics`. |
| `WindowControls` | Botón `Minimizar` | `features/navigation/ui/WindowControls.tsx:75-87` | `handleMinimize` (IPC) | **Inconsistente** | Invocó IPC `minimize` en runtime `OK`; usa `text-white/70` fijo invisible en tema claro y variables `isDarkMode`/`isGlass` sin uso (`ELEC-046`). |
| `WindowControls` | Botón `Maximizar / Restaurar` | `features/navigation/ui/WindowControls.tsx:88-108` | `handleMaximize` (IPC) | **Inconsistente** | Invocó `toggleMaximize` en runtime `OK`; mismo contraste fijo `text-white/70` (`ELEC-046`). |
| `WindowControls` | Botón `Cerrar` | `features/navigation/ui/WindowControls.tsx:109-118` | `handleClose` (IPC) | **Inconsistente** | Invocó `close` en runtime `OK`; mismo contraste fijo `text-white/70` (`ELEC-046`). |
| `EnvironmentWarning` | Banner de advertencia web | `app/EnvironmentWarning.tsx:19` | `setDismissed(true)` | **Sin efecto / Muerto** | Nunca se renderiza en navegador porque `main.tsx:14` instala el proxy `window.oceanElectron` (`ELEC-051`). |
| `ConnectivityWall` | Cerrar modal de error de red | `features/connectivity/ui/ConnectivityWall.tsx:78` | `reset()` | **OK** | Cierra tras activación por umbral (3 fallos en 60 s). |
| `ConnectivityWall` | Toggle detalles diagnósticos (`StatusDot`) | `features/connectivity/ui/ConnectivityWall.tsx:14-22, 124` | `setShowChecks(v => !v)` | **Bug** | `StatusDot` retorna siempre `null` sin renderizar el indicador de estado (`ELEC-047`). |
| `ConnectivityWall` | `Reintentar conexión` / `Copiar` / `Descargar` | `features/connectivity/ui/ConnectivityWall.tsx:187, 195, 203` | `retry()`, `handleCopy()`, `downloadDump()` | **OK** | Ejecuta diagnósticos y exporta volcado sanitizado. |
| `MoGuide` | `Cómo funciona` / `Anterior` / `Entendido` / `Omitir` | `features/moodm/MoGuide.tsx:60` | `setStep(0\|1)`, `close()` | **OK** | Verificado en runtime: avanzó pasos, retrocedió y cerró limpio en todas las rutas. |
| `AccountSwitcherModal` | Tarjeta cuenta (`div`) + botón `Cambiar a esta cuenta` | `features/moodm/AccountSwitcherModal.tsx:349, 424-443` | `handleSelectAccount(acc)` | **Bug** | Falta `e.stopPropagation()` en el botón interno: dispara `handleSelectAccount` dos veces por clic (`ELEC-029`). |
| `UpdateModal` / `UpdateToastBridge` | `Actualizar aquí` / `Instalar` / `Omitir` | `features/updater/ui/UpdateModal.tsx`, `UpdateToastBridge.tsx` | `startDownload`, `installUpdate`, `skipUpdate` | **Sin efecto / Muerto** | Solo montados en `AppFrame.tsx:1210-1211` heredado, ausentes en `MoodmFrame`/`App` (`ELEC-012`). |
| `SettingsModal` | Tabs `Appearance`, `Customization`, `Audio`, `Playback`, `Storage` | `features/settings/ui/SettingsModal.tsx` | `useModalStore().closeSettings` | **Sin efecto / Muerto** | Solo montado en `AppFrame.tsx:1209` heredado, inalcanzable en runtime (`ELEC-012`, `ELEC-050`). |

### 5.3 `PlayerDock` (`electron/src/features/moodm/PlayerDock.tsx`)

| Control | Archivo y líneas | Manejador / Destino | Estado R4 | Evidencia / Observaciones |
|---|---|---|---|---|
| Botón `Volver a nativa` (audio local activo) | `PlayerDock.tsx:247` | `handleReturnToNative` | **OK** | Devuelve el control al origen SMTC. |
| Botón `Detener audio local` | `PlayerDock.tsx:269` | `handleStopLocal` | **OK** | Invoca `playerEngine.stop()`. |
| Botón `Anterior` | `PlayerDock.tsx:292` | `handlePrev` | **OK** | Verificado en runtime: `moodmAgent("media:previous")` o `playerEngine.skipPrevious`. |
| Botón `Pausar / Reproducir` | `PlayerDock.tsx:300` | `handleToggle` | **OK** | Verificado en runtime: `moodmAgent("media:toggle")` alternó etiqueta `Pausar` ↔ `Reproducir`. |
| Botón `Siguiente` | `PlayerDock.tsx:304` | `handleNext` | **OK** | Verificado en runtime: `moodmAgent("media:next")` o `playerEngine.skipNext`. |
| Botón `Añadir a favoritos / Quitar` | `PlayerDock.tsx:349` | `toggleFavorite(trackId)` | **OK** *(en UI; ver `WIN-003`)* | En UI alternó etiqueta `Añadir a favoritos` → `Quitar de favoritos`; en backend Windows sufre doble toggle con `Moodm.Agent` (`WIN-003`). |
| Botón abrir popover `Agregar a playlist` | `PlayerDock.tsx:362` | `setPlaylistMenuOpen(v => !v)` | **Inconsistente** | Popover abrió y cerró con `mousedown` exterior en runtime, pero crea playlists locales ocultadas luego por `/playlists` para no-owners (`ELEC-032`). |
| Popover: input + botón `Crear` | `PlayerDock.tsx:393` | `handleQuickCreate` | **OK** | Verificado en runtime: creó `"Audit Playlist"` y lo añadió a la lista. |
| Popover: seleccionar playlist existente | `PlayerDock.tsx:423` | `handleAddToPlaylist(pl.id)` | **OK** | Añade la pista sin duplicados en `collectionsStore`. |
| Píldora `UT` (Undertone) | `PlayerDock.tsx:456` | `navigate('/undertone')` | **OK** | Abre Undertone Studio con la pista actual. |
| Botón `Alternar widget flotante` | `PlayerDock.tsx:482` | `window.oceanElectron?.toggleOverlay?.()` | **OK** | Verificado en runtime invocando `toggleOverlay`. |
| Botón `Silenciar / Activar sonido` + slider `Volumen` | `PlayerDock.tsx:493` | `volumeCtrl.toggleMute` / `setVolume` | **OK** | Verificado en runtime: silenciar (`volume:set:0.000:AppleMusic`), etiqueta a `Activar sonido`, y slider a `0.42`. |

### 5.4 Ventanas Flotantes: `OverlayPlayer` (`#/overlay`) y `NovaWidget` (`#/nova`)

| Vista | Control | Archivo y líneas | Manejador / Destino | Estado R4 | Evidencia / Observaciones |
|---|---|---|---|---|---|
| `OverlayPlayer` | Botón 1 (`Cambiar a modo Moodom`) | `OverlayPlayer.tsx:383` | `setOverlayExpanded` / `sendAction` | **Bug** | Responde en aislado; en runtime real dispara doble acción por `useOverlaySync` + `MoodmOverlaySync` (`ELEC-003`) y pierde foco por `useDisableButtonFocus` (`ELEC-045`). |
| `OverlayPlayer` | Botón 2 (`Quitar Me gusta` / `Me gusta`) | `OverlayPlayer.tsx:404` | `sendAction({ type: "like" })` | **Bug** | Doble disparo en ventana principal (`ELEC-003`) y sin foco de teclado (`ELEC-045`). |
| `OverlayPlayer` | Botón 3 (`Anterior`) | `OverlayPlayer.tsx:425` | `sendAction({ type: "previous" })` | **Bug** | Doble disparo en ventana principal (`ELEC-003`) y sin foco de teclado (`ELEC-045`). |
| `OverlayPlayer` | Botón 4 (`Pausar` / `Reproducir`) | `OverlayPlayer.tsx:442` | `sendAction({ type: "togglePlay" })` | **Bug** | Doble disparo que se auto-anula (`ELEC-003`) y sin foco de teclado (`ELEC-045`). |
| `OverlayPlayer` | Botón 5 (`Siguiente`) | `OverlayPlayer.tsx:463` | `sendAction({ type: "next" })` | **Bug** | Doble disparo en ventana principal (`ELEC-003`) y sin foco de teclado (`ELEC-045`). |
| `NovaWidget` | `Expandir HUD Nova` (píldora → HUD) | `NovaWidget.tsx:257, 431-433, 1010` | `setIsExpanded(true)` | **Bug** | **Crash fatal** (Minified React error #31) al renderizar `state.track.album` como objeto `{ id, title }` (`ELEC-014`). |
| `NovaWidget` | Píldora compacta (`Anterior`, `Pausar`, `Siguiente`) | `NovaWidget.tsx:1010-1073` | `sendNovaAction` | **Bug** | Acciones dispararon en runtime; `useDisableButtonFocus` bloquea `Tab` (`ELEC-045`). |
| `NovaWidget` | HUD: enfocar ventana principal / colapsar | `NovaWidget.tsx:349, 363` | `sendAction("focusMainWindow")`, `setIsExpanded(false)` | **OK** | — |
| `NovaWidget` | HUD: barra de progreso (`seek`) y clic en línea de letra | `NovaWidget.tsx:457, 730` | `sendAction({ type: "seek", ... })` | **OK** *(sujeto a `WIN-002` si fuente SMTC)* | Funciona en audio propio; si la fuente es SMTC Windows, `seek:` es rechazado (`WIN-002`). |
| `NovaWidget` | HUD: Shuffle / Prev / TogglePlay / Next / Repeat | `NovaWidget.tsx:480-519` | `sendAction(...)` | **Bug** | `useDisableButtonFocus` (`:130`) desenfoca todos los botones en `focusin` (`ELEC-045`). |
| `NovaWidget` | HUD: `Me gusta` (`540`) y `Silenciar / Activar sonido` (`554`) | `NovaWidget.tsx:540, 554` | `sendAction("like")`, `sendAction("setVolume")` | **OK** | Corregido mapeo respecto a borrador previo: `:554` controla silencio/volumen, no "Añadir". |
| `NovaWidget` | HUD: `Pron.` (`616`), `Trad.` (`634`) y menú idioma (`652, 665`) | `NovaWidget.tsx:616, 634, 652, 665` | `sendAction({ type: "setLanguagePrefs", ... })`, `setLyricsLangMenuOpen` | **Bug** | `:616` (`Pron.`) y `:634` (`Trad.`) propagan preferencias; el menú de idioma (`:665`) no cierra con `Escape` ni clic exterior (`ELEC-049`). |
| `NovaWidget` | HUD: pestañas `Cola` / `Historial` y selección de pista | `NovaWidget.tsx:789, 806, 834, 898` | `setRightPanelTab`, `sendAction` | **OK** | Cambio de panel y selección de pista. |

### 5.5 Autenticación (`LoginPage.tsx`) y Controles Detallados de Páginas Activas

| Vista | Control | Archivo y líneas | Manejador / Destino | Estado R4 | Evidencia / Observaciones |
|---|---|---|---|---|---|
| `LoginPage` | Selector de pistas y álbumes Rocky (`LONG.LIVE.A$AP`, `AT.LONG.LAST.A$AP`, `TESTING`) | `LoginPage.tsx:388, 413` | `setSelectedTrackIdx`, `handleSelectAlbum` | **OK** | Verificado en runtime en `#/login`. |
| `LoginPage` | Pestaña `Iniciar sesión` / `Crear cuenta` (2 pasos) | `LoginPage.tsx:534, 546, 688, 891` | `selectMode("login" \| "register")` | **OK** | Verificado en runtime: cambió a `"Paso 1 de 2"`. |
| `LoginPage` | Cuentas guardadas (`pill`) | `LoginPage.tsx:585` | Login rápido con cuenta guardada | **OK** | Verificado en runtime. |
| `LoginPage` | `¿Olvidaste tu contraseña?` (`Clave` / `Correo`) | `LoginPage.tsx:636, 643, 801, 884` | `setRecoveryMethod`, `handleRequestEmailReset` | **OK** *(ver nota `ACC-011`)* | Fija `emailReset: true` ignorando `emailResetAvailable` (`ACC-011`). |
| `LoginPage` | Mostrar/ocultar contraseña y confirmación | `LoginPage.tsx:714, 739` | `setShowPassword`, `setShowConfirmPassword` | **OK** | Verificado en runtime: alternó `password` ↔ `text`. |
| `LoginPage` | `Continuar con Google` | `LoginPage.tsx:905` | `handleOAuthLogin()` | **OK** | Verificado en runtime invocando `oauth-start`. |
| `LoginPage` | `Continuar sin cuenta en este equipo` | `LoginPage.tsx:913` | `continueLocally(); navigate("/", { replace: true })` | **OK** | Verificado en runtime: navegó a `#/`. |
| `Settings` (`/settings`) | 9 pestañas (`General`, `Personalización`, `Widget de Escritorio`, `Música y Calidad`, `Seguimiento`, `Spotify`, `Biblioteca y Datos`, `Cuenta`, `Acerca de`) | `pages.tsx:2458-3096` | `setSettingsCategory(...)` | **Inconsistente** | Todas cambiaron limpio en runtime; `Spotify` y `Cuenta` (con sesión activa) no muestran botones interactivos en el cuerpo de la pestaña. |
| `Settings` (`/settings`) | Toggles `moodm_interactive_bg`, `moodm_lyric_anim`, `moodm_lyric_size` | `pages.tsx:2498, 2505, 2519, 2578, 2734, 2788` | `localStorage.setItem(...)` | **Sin efecto / Muerto** | Ningún módulo en `electron/src/` lee estas 3 claves (`ELEC-031`). |
| `Settings` (`/settings`) | `Widget de Escritorio` (`<OverlayTab />`) + slider Nova + temas + Pixel Edition | `pages.tsx:2955`, `OverlayTab.tsx` | `overlaySettingsStore`, `novaSettingsStore`, `ThemeProvider` | **OK** | Verificado en runtime: checkboxes, selects, slider `range`, temas y toggle Pixel respondieron. |
| `Settings` (`/settings`) | Botones Pitch `−1 st` / `0` / `+1 st` | `pages.tsx:2979-2981` | `setPitchSemitones(...)` | **Sin efecto / Muerto** | Solo estado React local; nunca invoca `playerEngine.setPitchSemitones` (`ELEC-030`). |
| `Settings` (`/settings`) | `Cargar audio local` | `pages.tsx:2592-2602, 2997` | `handleAudioFileInput` | **Bug** | Crea `new Audio(url)` huérfano fuera de `playerEngine`, sin pausa ni `revokeObjectURL` (`ELEC-030`). |
| `Settings` (`/settings`) | Pausar / Reanudar seguimiento | `pages.tsx:3019` | `tracking()` (`moodmAgent`) | **OK** | Alterna el estado de seguimiento SMTC. |
| `Settings` (`/settings`) | `Acerca de` → `Buscar actualizaciones` | `pages.tsx:3094`, `AboutTab.tsx:92-115, 262` | `useUpdaterStore.getState().checkForUpdates()` | **Bug** | Invocó IPC `checkForUpdates` en runtime, pero `UpdateModal` y `UpdateToastBridge` no están montados en `MoodmFrame` (`ELEC-012`). |
| `Profile` (`/profile`) | `Personalizar Banner e Identidad` / `Editar perfil` / `Ver las 16 medallas →` | `pages.tsx:3199-3209, 3280-3288, 3503-3509` | `setEditingProfile(true)`, `setTab('Medallas')` | **Inconsistente** | Verificado en runtime: `Editar perfil` es no-op si el editor ya está abierto y `Ver las 16 medallas →` deja el editor abierto arriba (`ELEC-052`). |
| `Profile` (`/profile`) | `Añadir cuenta` / `Crear nueva cuenta` (en `AccountSwitcherModal`) | `pages.tsx:3347-3352` | `navigate('/login')` | **Bug** | `AuthLock` redirige inmediatamente de `/login` a `/` (`ELEC-011`). |
| `Library` (`/explore`) | `Generar sesión con Moodm DJ` + tarjetas de pistas DJ | `pages.tsx:3714-3771` | `setSubmittedDjPrompt`, `<div>` estático | **Sin efecto / Muerto** | Prompt vacío es no-op silencioso (`ELEC-053`); las tarjetas de pista no tienen `onClick` ni botón de reproducir (`ELEC-049`). |
| `Lyrics` (`/lyrics`) | Scroll libre + popover playlist | `pages.tsx:950, 1023-1034, 1743` | `freeScrollTimeoutRef`, `setPlaylistMenuOpen` | **Bug** | Timer de 4 s sin limpieza al desmontar y con closure obsoleto (`ELEC-048`); menú sin cierre por `Escape` (`ELEC-049`). |
| `Music` (`/music`) | Fila en vista Tabla vs Tarjeta en vista Cuadrícula | `Music.tsx:427, 481` | `play(trk, [trk])` vs `setQuery(...)` | **Inconsistente** | En tabla intenta reproducir (choca con `ELEC-015`); en cuadrícula solo rellena el buscador (`ELEC-040`). |
| `Music` (`/music`) | Carga de archivo local + filtros/vista | `Music.tsx:388, 799, 956-1003` | `URL.createObjectURL(file)`, `setActiveFilter`, `setViewMode` | **Bug** | Filtros funcionan; sin gesto directo de usuario Chrome advierte en `<input type="file">`, y `ObjectURL` nunca se revoca (`ELEC-040`). |
| `ArtistHistory` (`/artist/:name`) | Botón `Seguir` + filas de `Canciones populares` y `Catálogo completo` | `ArtistHistory.tsx:826-834, 1351-1358, 1447, 1540` | `setFollowing`, `handlePlayArtist` | **Bug** | `Seguir` no persiste (`ELEC-039`) y todas las filas de canciones llaman a `handlePlayArtist` haciendo toggle global en vez de reproducir la pista clicada (`ELEC-013`). |
| `PulsePage` (`/pulse`) | Toggles (`forceDemo`, activar Pulse, retrato), Ollama insight, diario y `Reproducir mix` | `PulsePage.tsx:232-617` | `pulse.*`, `handleOllamaInsight`, `handlePlayShift`, `handleSaveShiftPlaylist` | **Bug** | Toggles, Ollama, guardar playlist y diario funcionan `OK` en runtime; `Reproducir mix` falla contra `/v1/tracks/*` devolviendo HTML (`ELEC-015`). |
| `UndertonePage` (`/undertone`) | `Demo conceptual`, `Pista actual`, `Analizar audio local`, `Bóveda`, Play/Loop/Metrónomo | `UndertonePage.tsx:171-293, 536-542, 939-946` | `inspectTrackInfo`, RAF loop | **Bug** | `Pista actual` lanza `TypeError` en `.bpm` ante análisis parcial (`ELEC-042`), RAF loop se destruye 60x/s (`ELEC-033`) y en Play dispara 8 `Error AT209` (`ELEC-041`). |
| `CalibrationModal` & `HarmonyModule` | Edición/cancelación calibración y selector Hz | `CalibrationModal.tsx:26`, `HarmonyModule.tsx:42` | `useState(config)`, `useState(tuningHz)` | **Bug** | Estado local no se resincroniza si cambian props externas o de pista (`ELEC-036`). |

### 5.6 Atajos de Teclado Globales y Locales

| Contexto | Combinación | Archivo y líneas | Acción | Estado R4 | Evidencia / Observaciones |
|---|---|---|---|---|---|
| `MoodmFrame` | `Escape` (en `/lyrics`) | `MoodmFrame.tsx:136-139` | `navigate(-1)` | **OK** | Verificado en runtime: `#/lyrics` → `#/explore`. |
| `MoodmFrame` | `Ctrl/Cmd + K` | `MoodmFrame.tsx:149-154` | Pista anterior | **Bug** | Ejecutó `media:previous` en runtime; pero lee `snapshot?.Playback` con closure obsoleto (`deps: [navigate, isLyricsPage]`, `ELEC-035`). |
| `MoodmFrame` | `Ctrl/Cmd + L` | `MoodmFrame.tsx:155-160` | Play / Pausa | **Bug** | Ejecutó `media:toggle` en runtime; mismo closure obsoleto de `snapshot` (`ELEC-035`). |
| `MoodmFrame` | `Ctrl/Cmd + Ñ` / `;` / `Semicolon` | `MoodmFrame.tsx:161-175` | Pista siguiente | **Bug** | Ejecutó `media:next` en runtime (`Ctrl+;`); mismo closure obsoleto de `snapshot` (`ELEC-035`). |
| `MoodmFrame` | `Ctrl/Cmd + M` | `MoodmFrame.tsx:176-180` | `toggleOverlay?.()` | **OK** | Verificado en runtime invocando `toggleOverlay`. |
| `MoodmFrame` | `Ctrl/Cmd + F` | `MoodmFrame.tsx:181-185` | `navigate('/explore')` | **OK** | Verificado en runtime: `#/` → `#/explore`. |
| `OverlayPlayer` | `Space`, `ArrowUp/Down/Left/Right`, `F`, `L`, `J/[`, `K/]` | `OverlayPlayer.tsx:189-246` | Transporte, seek y volumen | **Bug** | `currentPosMs` en deps re-registra el listener `keydown` 60x/s (`ELEC-034`) y dispara acciones duplicadas en ventana principal (`ELEC-003`). |
| `Dialog` / `DropdownMenu` | `Escape` / clic exterior | `Dialog.tsx:32-42`, `DropdownMenu.tsx:97-120` | Cierre de modal/menú | **OK** | Implementado en primitivos compartidos. |
| `AppFrame` (`useGlobalShortcuts`) | Atajos heredados de Ocean | `features/navigation/hooks/useGlobalShortcuts.ts` | Navegación / `SearchModal` | **Sin efecto / Muerto** | `AppFrame` no está montado en la aplicación activa (`ELEC-050`). |

---

## 6. Listado Individualizado de los 97 Hallazgos Verificados (R4)

> **Nota de trazabilidad y deduplicación:** Se listan los **97 hallazgos únicos** (`54` en `electron/`, `25` en `windows/`, `18` en `accounts/`). El antiguo hallazgo `EENG-004` (`electron/electron/system-bridge.ts:53`, `return null;`) quedó fusionado en `WIN-009` como defecto transversal `windows + electron/main`, renumerando de forma continua `ELEC-001`..`ELEC-054` e indicando en cada encabezado su identificador previo en `verified_electron.md` y origen.

---

### 6.1 Subsistema `electron/` (`ELEC-001` .. `ELEC-054` — 54 únicos: 2 Crítico, 13 Alto, 27 Medio, 12 Bajo)

#### `ELEC-001` — Registro de `vault:*` IPC con `mainWindow === null`: bypass total de validación de remitente y pérdida del evento `vault:saved`
- **ID único:** `ELEC-001` *(trazabilidad: `verified_electron:ELEC-001` / `EENG-001`)*
- **Severidad:** Crítico
- **Categoría:** Seguridad IPC / Funcionalidad
- **Subsistema:** `electron/main`
- **Archivo(s) y líneas exactas:**
  - `electron/electron/main.ts:134, 986, 1586`
  - `electron/electron/vault.ts:145, 153-156, 232`
- **Evidencia verificada:**
  ```ts
  // electron/electron/main.ts:134, 986, 1586
  134: let mainWindow: BrowserWindow | null = null;
  ...
  986:     registerVaultIpc(mainWindow);
  ...
  1586:     createWindow();

  // electron/electron/vault.ts:153-156, 232
  153:   const isTrustedSender = (event: Electron.IpcMainInvokeEvent) =>
  154:     !mainWindow ||
  155:     (event.sender.id === mainWindow.webContents.id &&
  156:       event.senderFrame === mainWindow.webContents.mainFrame);
  ...
  232:         mainWindow?.webContents.send("vault:saved", {
  ```
- **Causa raíz:** `registerVaultIpc(mainWindow)` captura el parámetro por valor cuando `mainWindow` aún es `null` (`createWindow()` se ejecuta 600 líneas después en `main.ts:1586`). La condición `!mainWindow` evalúa siempre a `true`, anulando la verificación de origen/frame en `vault:save-track`, `vault:list-tracks`, `vault:unpack-for-play` y `vault:cleanup-play`, y `mainWindow?.webContents.send("vault:saved", ...)` es siempre no-op.
- **Pasos de reproducción:**
  1. Invocar `vault:*` desde una ventana secundaria (`#/overlay` o `#/nova`) o guardar una pista en la bóveda desde la ventana principal.
  2. El handler acepta el remitente secundario sin rechazarlo y el evento `vault:saved` nunca se emite.
- **Recomendación concreta:** Pasar un getter `() => mainWindow` a `registerVaultIpc`, exigir `win && !win.isDestroyed()` en `isTrustedSender` sin permitir `!mainWindow`, y usar `getMainWindow()?.webContents.send("vault:saved", ...)`.

#### `ELEC-002` — Ausencia de validación `isTrustedMainSender` en handlers IPC destructivos, de firma HMAC, control de ventana y permisos previos a `createWindow`
- **ID único:** `ELEC-002` *(trazabilidad: `verified_electron:ELEC-002` / `EENG-002`)*
- **Severidad:** Crítico
- **Categoría:** Seguridad IPC / Endurecimiento
- **Subsistema:** `electron/main`
- **Archivo(s) y líneas exactas:**
  - `electron/electron/main.ts:427-435, 444-456, 1144-1173, 1187, 1374-1473, 1533-1584`
  - `electron/electron/nova.ts:773-835`
  - `electron/electron/overlay.ts:486-559`
- **Evidencia verificada:**
  ```ts
  // electron/electron/main.ts:427-435
  427:       session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
  428:         if (!playAllowedPermissions.has(permission)) return false;
  429:         if (!mainWindow || !webContents) return true;
  430:         return webContents.id === mainWindow.webContents.id;
  431:       });
  432:       session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
  433:         const isMain = !mainWindow || webContents.id === mainWindow.webContents.id;
  434:         callback(Boolean(isMain && playAllowedPermissions.has(permission)));
  435:       });
  // :1144, 1166, 1171, 1187, 1428, 1442, 1461, 1533-1560 -> ninguno invoca isTrustedMainSender(event)
  ```
- **Causa raíz:** `OverlayManager` y `NovaManager` (`main.ts:444-456`) reutilizan el mismo `preload.cjs` completo que `mainWindow`. Los handlers privilegiados (`storage:clear-covers-cache`, `storage:clear-audio-cache`, `storage:clear-http-cache`, `signer:sign-request`, `signer:sign-monitor-request`, `signer:sign-raw-payload`, `window:minimize`, `window:toggle-maximize`, `window:toggle-fullscreen`, `window:close`, `app:set-icon`, `nova:inspect-taskbar`, `nova:update-settings`, `overlay:update-settings`) no comprueban `isTrustedMainSender(event)`. Además, `storage:clear-audio-cache` borra `*.indexeddb.blob` y `blob_storage` directamente en disco mientras hay conexiones IndexedDB activas, y los handlers de permisos permiten acceso cuando `!mainWindow`.
- **Pasos de reproducción:**
  1. Desde un `webContents` secundario (`#/overlay` o `#/nova`), invocar `window.oceanElectron.signRawPayload(new Uint8Array([1, 2, 3]))` o `clearAudioCache(true)`.
  2. La operación se ejecuta sin validación de ventana remitente.
- **Recomendación concreta:** Aplicar `isTrustedMainSender(event)` en todos los handlers privilegiados, crear un preload mínimo aislado para `#/overlay` y `#/nova`, requerir `Boolean(mainWindow && webContents && webContents.id === mainWindow.webContents.id)` en permisos, y limpiar IndexedDB mediante APIs de Chromium tras cerrar conexiones.

#### `ELEC-003` — Doble montaje simultáneo de `OverlaySync` y `MoodmOverlaySync`: acciones IPC duplicadas y colisión de estado
- **ID único:** `ELEC-003` *(trazabilidad: `verified_electron:ELEC-003` / `EUI-001` + `EENG-003` fusionados)*
- **Severidad:** Alto
- **Categoría:** Estado / Sincronización IPC / Ventanas
- **Subsistema:** `electron/src` (`app`, `overlay`, `moodm`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/app/App.tsx:115, 124`
  - `electron/src/features/auth/ui/AuthLock.tsx:40`
  - `electron/src/features/moodm/MoodmFrame.tsx:392`
  - `electron/src/features/overlay/hooks/useOverlaySync.ts:49-109, 153`
  - `electron/src/features/moodm/MoodmOverlaySync.tsx:281-305, 334-339, 530-531`
- **Evidencia verificada:**
  ```tsx
  // App.tsx:115, 124
  <OverlaySync />
  ...
  <AuthLock><AppRoutes /><MoGuide /></AuthLock>

  // MoodmFrame.tsx:392
  <MoodmOverlaySync />

  // useOverlaySync.ts:49-52, 153
  const cleanup = window.oceanElectron.onOverlayAction((action: OverlayAction) => {
    switch (action.type) {
      case "togglePlay": void playerEngine.togglePlayPause(); break;
  ...
  window.oceanElectron.overlayUpdateState(payload);

  // MoodmOverlaySync.tsx:284, 334, 530-531
  else if (action.type === 'togglePlay') playerEngine.togglePlayPause();
  const cleanupOverlay = window.oceanElectron?.onOverlayAction?.(handleAction);
  window.oceanElectron?.overlayUpdateState(payload);
  ```
- **Causa raíz:** En toda ruta autenticada o local coexisten `<OverlaySync />` en `App.tsx` y `<MoodmOverlaySync />` en `MoodmFrame.tsx`. Ambos escuchan `overlay:action` y emiten `overlayUpdateState` con estructuras incompatibles (`useOverlaySync` omite `queue`, `history`, `undertone`, `plainLyrics`, `translation` y sobrescribe sesiones SMTC externas). Cada clic en `#/overlay` dispara dos `togglePlay` (auto-anulándose), dobles skips, dobles saltos de volumen y doble toggle de favorito.
- **Pasos de reproducción:**
  1. Iniciar sesión (`MoodmFrame` activo) y abrir `#/overlay` con audio local activo.
  2. Pulsar Play/Pausa o Siguiente en el overlay: ambos puentes procesan el mismo evento `overlay:action`.
- **Recomendación concreta:** Retirar `<OverlaySync />` de `App.tsx` dejando un único puente unificado en `MoodmFrame`.

#### `ELEC-004` — Subsistema `touchbar:*` huérfano en proceso principal y bucle `requestAnimationFrame` activo en todas las plataformas
- **ID único:** `ELEC-004` *(trazabilidad: `verified_electron:ELEC-005` / `EENG-005`)*
- **Severidad:** Alto
- **Categoría:** IPC / Rendimiento / Sincronización
- **Subsistema:** `electron/main` + `electron/src` (`app`, `touchbar`)
- **Archivo(s) y líneas exactas:**
  - `electron/electron/touchbar.ts` (190 líneas sin importar en `main.ts`)
  - `electron/electron/main.ts:440-442`
  - `electron/electron/preload.ts:476-496`
  - `electron/src/app/App.tsx:113`
  - `electron/src/features/touchbar/hooks/useTouchBarSync.ts:138-180`
- **Evidencia verificada:**
  ```ts
  // electron/electron/main.ts:440-442
  ipcMain.on("touchbar:update-state", (_event, state: { status: string }) => {
    updateSleepBlocker(state.status);
  });
  // electron/electron/preload.ts:486-489
  sendTouchBarAction: (action) => { ipcRenderer.send("touchbar:send-action", action); },
  getTouchBarInitialState: () => ipcRenderer.invoke("touchbar:get-initial-state"),
  ```
- **Causa raíz:** `TouchBarManager` no se importa en `main.ts`. `touchbar:get-initial-state` lanza error por handler inexistente, `touchbar:send-action` se descarta y `touchbar:action`/`touchbar:request-sync` nunca se emiten. Además, `<TouchBarSync />` se monta incondicionalmente en `App.tsx:113` en Windows y corre un bucle RAF continuo (`useTouchBarSync.ts:138-180`) escribiendo `useLyricsStore.setActiveLineIndex` y compitiendo con `useLyricsAnimator`.
- **Pasos de reproducción:**
  1. Ejecutar la app en Windows, reproducir audio local o invocar `window.oceanElectron.getTouchBarInitialState()`.
  2. La invocación falla por canal no registrado mientras el bucle RAF sigue ejecutándose en segundo plano.
- **Recomendación concreta:** Condicionar `TouchBarSync` a `macOS` (`platform === 'darwin'`) y decidir entre registrar `TouchBarManager` o retirar los canales muertos de `preload.ts`.

#### `ELEC-005` — `cmudict.dict` omitido en el empaquetado `electron-builder`: fallo `ENOENT` garantizado de pronunciación fonética
- **ID único:** `ELEC-005` *(trazabilidad: `verified_electron:ELEC-006` / `EENG-006`)*
- **Severidad:** Alto
- **Categoría:** Empaquetado / Recursos
- **Subsistema:** `electron/main`
- **Archivo(s) y líneas exactas:**
  - `electron/electron/pronunciation.ts:19-20`
  - `electron/package.json:43-46, 98-114`
- **Evidencia verificada:**
  ```ts
  // electron/electron/pronunciation.ts:19-20
  const entries=new Map<string,string[]>();const directory=path.dirname(fileURLToPath(import.meta.url));
  const raw=fs.readFileSync(path.join(directory,'..','data','cmudict.dict'),'utf8');
  // electron/package.json:43-46
  "files": [ "dist/**/*", "dist-electron/**/*" ],
  ```
- **Causa raíz:** `electron-builder` solo empaqueta `dist/`, `dist-electron/` y los `extraResources` explícitos (`windows/release/agent`, licencia, icono), dejando fuera `electron/data/cmudict.dict`. En builds empaquetados, `moodm:pronunciation` lanza `ENOENT`.
- **Pasos de reproducción:**
  1. Empaquetar la aplicación con `electron-builder`.
  2. Activar pronunciación fonética (`Pron.`) en Letras o Nova: falla al intentar leer `cmudict.dict`.
- **Recomendación concreta:** Incluir `"data/**/*"` en `build.files` o en `extraResources`, resolviendo la ruta desde `process.resourcesPath` cuando `app.isPackaged` es verdadero.

#### `ELEC-006` — Restauración de sesión offline selecciona `list[0]` sin ordenar: mezcla perfil de primera cuenta guardada con token de otra cuenta
- **ID único:** `ELEC-006` *(trazabilidad: `verified_electron:ELEC-007` / `EENG-007`)*
- **Severidad:** Alto
- **Categoría:** Autenticación / Sesión Offline
- **Subsistema:** `electron/main`
- **Archivo(s) y líneas exactas:**
  - `electron/electron/main.ts:919-931`
  - `electron/electron/account-storage.ts:63-73, 123-131`
- **Evidencia verificada:**
  ```ts
  // electron/electron/main.ts:920-926
  if (action === "session" && accountToken) {
    const list = loadStoredAccounts(savedAccountsFile);
    const cached = list[0];
    if (cached) {
      const switchedUser = activateAuthenticatedSession(cached, accountToken, ...);
  ```
- **Causa raíz:** `recordAccountLogin()` añade nuevas cuentas al final (`list.push(entry)`) y actualiza in-place sin ordenar por `lastActive`. Cuando `get-session` falla por falta de red en modo offline (`catch`), `main.ts:922` activa siempre `list[0]` junto con el `accountToken` vigente (correspondiente a la última cuenta iniciada o cambiada), mezclando el perfil de Cuenta A con el token de Cuenta B.
- **Pasos de reproducción:**
  1. Iniciar sesión con Cuenta A y luego con Cuenta B (`remember: true`).
  2. Desconectar la red y reiniciar la app: se restaura el perfil de Cuenta A con el token de Cuenta B.
- **Recomendación concreta:** Persistir `activeAccountId` junto al token cifrado o emparejar la cuenta por token descifrado / `lastActive` descendente.

#### `ELEC-007` — `sandbox: false` y DevTools (`devTools: true` + `F12`/`Ctrl+Shift+I`) habilitados en builds empaquetados de producción
- **ID único:** `ELEC-007` *(trazabilidad: `verified_electron:ELEC-008` / `EENG-008`)*
- **Severidad:** Alto
- **Categoría:** Seguridad / Endurecimiento Electron
- **Subsistema:** `electron/main`
- **Archivo(s) y líneas exactas:** `electron/electron/main.ts:188-197, 282-290`
- **Evidencia verificada:**
  ```ts
  192:       sandbox: false,
  193:       devTools: true,
  194:       // devTools disabled when packaged
  ...
  284:       if (input.key === "F12" || ((input.control || input.meta) && input.shift && input.key.toLowerCase() === "i")) {
  288:         mainWindow?.webContents.toggleDevTools();
  ```
- **Causa raíz:** A pesar del comentario en la línea 194, `devTools: true`, `sandbox: false` y los atajos en `before-input-event` permanecen habilitados incondicionalmente sin comprobar `!app.isPackaged`.
- **Pasos de reproducción:**
  1. Abrir el build empaquetado de producción.
  2. Presionar `F12` o `Ctrl+Shift+I`: se abre DevTools completo sobre el renderer con acceso al bridge IPC privilegiado.
- **Recomendación concreta:** Establecer `sandbox: true`, `devTools: !app.isPackaged`, y restringir el atajo en `before-input-event` con `if (!app.isPackaged)`.

#### `ELEC-008` — Comandos `SET_REVERB_ENABLED` y `SET_REVERB_LEVEL` omitidos en `PlayerEngine.dispatch()`
- **ID único:** `ELEC-008` *(trazabilidad: `verified_electron:ELEC-009` / `EENG-009`)*
- **Severidad:** Alto
- **Categoría:** Motor de Audio
- **Subsistema:** `electron/engines`
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/player/store/playerStore.ts:90-91`
  - `electron/src/features/player/engine/playerEngine.ts:157-198`
- **Evidencia verificada:**
  ```ts
  // playerStore.ts:90-91
  | { type: "SET_REVERB_ENABLED"; enabled: boolean }
  | { type: "SET_REVERB_LEVEL"; level: number }
  // playerEngine.ts:191-198 -> termina tras SET_PITCH_SEMITONES y TOGGLE_PLAY_PAUSE sin cases de reverb
  ```
- **Causa raíz:** El `switch (command.type)` en `PlayerEngine.dispatch()` no contempla `SET_REVERB_ENABLED` ni `SET_REVERB_LEVEL`, descartando los comandos silenciosamente.
- **Pasos de reproducción:**
  1. Despachar `usePlayerStore.getState().dispatch({ type: "SET_REVERB_ENABLED", enabled: true })`.
  2. El estado de reverberación en el motor de audio no cambia.
- **Recomendación concreta:** Añadir ambos `case` en `PlayerEngine.dispatch()` delegando a `setIsReverbEnabled` y `setReverbLevel`.

#### `ELEC-009` — Deeplinks `moodm://` y enlaces de `PersonProfilePage` navegan a rutas inexistentes
- **ID único:** `ELEC-009` *(trazabilidad: `verified_electron:ELEC-010` / `EUI-002`)*
- **Severidad:** Alto
- **Categoría:** Navegación / Enrutamiento
- **Subsistema:** `electron/src` (`app`, `routes`, `moodm`, `profile`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/app/DeeplinkHandler.tsx:28-36`
  - `electron/src/app/routes.tsx:38-45`
  - `electron/src/features/moodm/ArtistHistory.tsx:311-315`
  - `electron/src/features/profile/ui/PersonProfilePage.tsx:741-745`
- **Evidencia verificada:**
  ```tsx
  // DeeplinkHandler.tsx:28-36
  case "artist": navigate(`/artist?id=${encodeURIComponent(target.id)}`); break;
  case "album": navigate(`/collection?type=album&id=${encodeURIComponent(target.id)}`); break;
  case "playlist": navigate(`/collection?type=playlist&id=${encodeURIComponent(target.id)}`); break;
  // routes.tsx:38-45
  <Route path="/artists" element={<ArtistHistory />} />
  <Route path="/artist/:name" element={<ArtistHistory />} />
  <Route path="*" element={<Navigate to="/" replace />} />
  ```
- **Causa raíz:** `AppRoutes` no define `/artist` ni `/collection` (usa `/artist/:name` y `/playlists`), por lo que cualquier deeplink de artista, álbum o playlist cae en el catch-all `*` y redirige a `/`.
- **Pasos de reproducción:**
  1. Abrir un enlace `moodm://artist/<id>` o `moodm://album/<id>`.
  2. El router redirige a `/` ignorando el destino solicitado.
- **Recomendación concreta:** Actualizar `DeeplinkHandler` para navegar a rutas válidas (`/artist/${encodeURIComponent(target.id)}`, `/playlists` o `/music`) o añadir rutas adaptadoras en `routes.tsx`.

#### `ELEC-010` — Violación de React Rules of Hooks tras retornos tempranos en `App` y `MusicAlbumsSection`
- **ID único:** `ELEC-010` *(trazabilidad: `verified_electron:ELEC-011` / `EUI-003`)*
- **Severidad:** Alto
- **Categoría:** Estabilidad / Ciclo de vida React
- **Subsistema:** `electron/src` (`app`, `moodm`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/app/App.tsx:68-98`
  - `electron/src/features/moodm/MusicAlbumsSection.tsx:81-96`
- **Evidencia verificada:**
  ```tsx
  // App.tsx:68, 83, 98
  if (isNova) { return (...); }
  if (isOverlay) { return (...); }
  useWindowDrag();

  // MusicAlbumsSection.tsx:81, 85, 94
  if (!albums.length) return null;
  ...
  const [hydratedTracksByAlbum, setHydratedTracksByAlbum] = useState<Record<string, MusicAlbumTrack[]>>({});
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  ```
- **Causa raíz:** Ambos componentes ejecutan hooks (`useWindowDrag`, `useState`, `useRef`, `useEffect`) después de sentencias `return` condicionales. Cuando `albums` pasa de `[]` a no vacío en `MusicAlbumsSection` o cambia el hash en `App`, React lanza excepción por cambio en la cantidad/orden de hooks.
- **Pasos de reproducción:**
  1. Renderizar `MusicAlbumsSection` con `albums = []` y posteriormente hidratar `albums` con elementos.
  2. React aborta el render por violación de Rules of Hooks.
- **Recomendación concreta:** Mover `if (!albums.length) return null;` debajo de todos los hooks en `MusicAlbumsSection`, y extraer el shell principal en `App.tsx` para ejecutar `useWindowDrag()` sin saltos condicionales.

#### `ELEC-011` — Flujo "Añadir/Crear cuenta" en `Profile` y acceso directo a `#/login` en modo browser bloqueados por `AuthLock`
- **ID único:** `ELEC-011` *(trazabilidad: `verified_electron:ELEC-012` / `EUI-004` + `runtime_report.md` §3.2)*
- **Severidad:** Alto
- **Categoría:** Autenticación / Flujo de usuario
- **Subsistema:** `electron/src` (`moodm`, `auth`, `shared/api`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/moodm/pages.tsx:3347-3352`
  - `electron/src/features/auth/ui/AuthLock.tsx:20-25`
  - `electron/src/shared/api/browserBridge.ts:134-136`
  - `electron/src/features/auth/store/authStore.ts:103`
- **Evidencia verificada:**
  ```tsx
  // pages.tsx:3347-3352
  onAddNewAccount={() => { navigate('/login'); }}
  onCreateNewAccount={() => { navigate('/login'); }}
  // AuthLock.tsx:20-25
  if ((status === "authenticated" || status === "local") && pathname === "/login") {
    navigate("/", { replace: true });
  }
  ```
- **Causa raíz:** (1) `Profile` navega a `/login` desde `AccountSwitcherModal` sin llamar a `connectAccount()`, por lo que `AuthLock` devuelve inmediatamente a `/`. (2) En modo browser sin `moodm_token`, `browserBridge.ts:136` retorna `{ ok: false, status: 401 }`, `authStore` lo mapea a `status: "local"`, y `AuthLock` bloquea la navegación directa a `#/login` (verificado en Pasada A de `runtime_report.md`).
- **Pasos de reproducción:**
  1. En `/profile`, abrir `AccountSwitcherModal` y pulsar `Añadir cuenta` o `Crear nueva cuenta`, o abrir `#/login` en navegador sin token.
  2. `AuthLock` redirige inmediatamente de vuelta a `/`.
- **Recomendación concreta:** Invocar `connectAccount()` (o estado explícito `addingAccount`) en `onAddNewAccount` / `onCreateNewAccount`, y distinguir sesión local elegida explícitamente por el usuario frente a ausencia de bridge nativo en navegador.

#### `ELEC-012` — UI del Updater (`UpdateModal`, `UpdateToastBridge`) y `SettingsModal` desconectados de la app activa
- **ID único:** `ELEC-012` *(trazabilidad: `verified_electron:ELEC-013` / `EUI-005`)*
- **Severidad:** Alto
- **Categoría:** Arquitectura / Funcionalidad faltante
- **Subsistema:** `electron/src` (`updater`, `settings`, `navigation`, `moodm`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/navigation/ui/AppFrame.tsx:1209-1211`
  - `electron/src/features/settings/ui/tabs/AboutTab.tsx:96-101`
  - `electron/src/features/moodm/pages.tsx:2953-3096`
- **Evidencia verificada:**
  ```tsx
  // AppFrame.tsx:1209-1211 (no montado)
  <SettingsModal />
  <UpdateModal />
  <UpdateToastBridge />
  // AboutTab.tsx:100-101 (montado en pages.tsx:3094)
  if (status === "available" && info) {
    useUpdaterStore.getState().openDialog();
  }
  ```
- **Causa raíz:** `MoodmFrame.tsx` no monta `<UpdateModal />` ni `<UpdateToastBridge />`. Cuando `AboutTab` encuentra una actualización y llama a `openDialog()`, ningún diálogo aparece en pantalla ni existen notificaciones automáticas al iniciar. Asimismo, `SettingsModal` (con `AudioTab`, `AppearanceTab`, `CustomizationTab`, `PlaybackTab` y `StorageTab`) es inalcanzable desde la UI activa.
- **Pasos de reproducción:**
  1. Ir a `/settings` → `Acerca de` → `Buscar actualizaciones` cuando exista versión disponible.
  2. `openDialog()` actualiza el store pero no hay modal montado en el árbol React activo.
- **Recomendación concreta:** Montar `<UpdateModal />` y `<UpdateToastBridge />` en `App.tsx` / `MoodmFrame.tsx` e integrar las pestañas de configuración faltantes en `/settings`.

#### `ELEC-013` — Clic en canciones de `ArtistHistory.tsx` no reproduce la canción seleccionada
- **ID único:** `ELEC-013` *(trazabilidad: `verified_electron:ELEC-014` / `EUI-006`)*
- **Severidad:** Alto
- **Categoría:** Reproducción / Integración UI
- **Subsistema:** `electron/src` (`moodm`)
- **Archivo(s) y líneas exactas:** `electron/src/features/moodm/ArtistHistory.tsx:826-834, 1444-1448, 1537-1541`
- **Evidencia verificada:**
  ```tsx
  // ArtistHistory.tsx:826-834, 1447, 1540
  function handlePlayArtist() {
    const pState = usePlayerStore.getState();
    const own = !!pState.currentTrack && (pState.status === 'playing' || pState.status === 'loading');
    if (own) playerEngine.togglePlayPause();
    else void window.oceanElectron?.moodmAgent('media:toggle').catch(() => {});
  }
  ...
  <div className="artist-song-row artist-v12-track-row" key={t.id} onClick={handlePlayArtist}>
  ```
- **Causa raíz:** Tanto "Canciones populares" (`:1447`) como "Catálogo completo" (`:1540`) asignan `onClick={handlePlayArtist}` sin recibir ni pasar la pista clicada, haciendo únicamente toggle play/pause global.
- **Pasos de reproducción:**
  1. Navegar a `/artist/Frank%20Ocean`.
  2. Hacer clic en cualquier canción de las listas: solo alterna reproducción/pausa de lo que ya sonaba.
- **Recomendación concreta:** Implementar `handlePlayTrack(t)` resolviendo el stream con `resolveTrackAudioStream(t.title, displayName)` y llamando a `playerEngine.playTrack(...)`.

#### `ELEC-014` — Crash de `NovaWidget` (React Error #31) al expandir HUD con `track.album` como objeto `{ id, title }`
- **ID único:** `ELEC-014` *(trazabilidad: `verified_electron:ELEC-015` / `RT-001`)*
- **Severidad:** Alto
- **Categoría:** Estabilidad / Widgets Flotantes
- **Subsistema:** `electron/src` (`nova`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/nova/NovaWidget.tsx:257, 431-433`
  - Comparar con `electron/src/features/moodm/MoodmOverlaySync.tsx:53-56` y `electron/src/features/overlay/hooks/useOverlaySync.ts:137-139`
- **Evidencia verificada:**
  ```tsx
  // NovaWidget.tsx:257, 431-433
  257:   const trackAlbum = state.track?.album || "Biblioteca";
  ...
  431:   <p className="text-[10.5px] truncate" style={{ color: themeConfig.textTertiary }}>
  432:     {trackAlbum}
  433:   </p>
  ```
  Error capturado en runtime (`runtime_report.md` §5.1.1):
  ```text
  Error: Minified React error #31; visit https://react.dev/errors/31?args[]=object%20with%20keys%20%7Bid%2C%20title%7D for the full message or use the non-minified dev environment for full errors and additional helpful warnings.
      at Na (http://127.0.0.1:58702/assets/index-RBpE7uzE.js:8:37577)
  ```
- **Causa raíz:** `NovaWidget.tsx:257` no normaliza `state.track?.album` cuando el payload contiene `album` como objeto `{ id, title }` (forma estándar de `Track.album` en el dominio) en lugar de string. Al pulsar `Expandir HUD Nova`, renderiza el objeto directamente en JSX y derriba el widget completo hasta `RootErrorBoundary`.
- **Pasos de reproducción:**
  1. Abrir `#/nova` con `track.album = { id: "alb", title: "Blonde" }`.
  2. Pulsar el botón `Expandir HUD Nova`: el widget colapsa a `RootErrorBoundary` (`Reintentar`).
- **Recomendación concreta:** Normalizar `const rawAlbum = state.track?.album as unknown; const trackAlbum = (typeof rawAlbum === "string" ? rawAlbum : (rawAlbum as { title?: string } | null)?.title) || "Biblioteca";`.

#### `ELEC-015` — Peticiones `/v1/tracks/*` contra origen local/worker inexistente devuelven HTML (`<!DOCTYPE ...`) y rompen reproducción en `PulsePage` y `Music`
- **ID único:** `ELEC-015` *(trazabilidad: `verified_electron:ELEC-016` / `RT-002`)*
- **Severidad:** Alto
- **Categoría:** Red / API / Reproducción
- **Subsistema:** `electron/src` (`shared/api`, `player`, `pulse`, `moodm`) + `electron/vite.config.ts`
- **Archivo(s) y líneas exactas:**
  - `electron/src/shared/api/endpoints.ts:7-28`
  - `electron/vite.config.ts:60-97`
  - `electron/src/shared/api/api.ts:230, 451, 670, 685, 700, 901, 915`
  - `electron/src/features/player/engine/playerRuntime.ts:621`
  - Verificado en `accounts/src/` (`0` ocurrencias de `/v1/tracks/`)
- **Evidencia verificada:**
  ```ts
  // electron/src/shared/api/endpoints.ts:7-15, 25-28
  7: const isLocalBrowser = typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || ...);
  13: const DEFAULT_ACCOUNTS = isLocalBrowser ? window.location.origin : "https://moodm-accounts.societext.workers.dev";
  25: export const MOODM_API_ORIGIN = normalizeOrigin(import.meta.env.VITE_API_URL, DEFAULT_ACCOUNTS);

  // electron/src/shared/api/api.ts:451
  451:   return res.json() as Promise<T>;
  ```
  Errores capturados en runtime (`runtime_report.md` §5.1.4):
  ```text
  [LoadAndPlayError] nights::frank ocean SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  [PlaybackError] nights::frank ocean Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  ```
- **Causa raíz:** (1) `endpoints.ts` deriva `MOODM_API_ORIGIN` desde `DEFAULT_ACCOUNTS`, que en `localhost`/`127.0.0.1` apunta a `window.location.origin`, pero `vite.config.ts:60-97` solo proxea `/health`, `/v1/auth` y `/api/auth` (no `/v1/tracks/*`). (2) En producción Electron (`moodm-accounts.societext.workers.dev`), el Worker `accounts/src/` tampoco implementa rutas `/v1/tracks/*`. (3) `api.ts:451` invoca `res.json()` sin verificar `Content-Type: application/json`, por lo que la respuesta HTML del fallback SPA (`index.html`) lanza `SyntaxError` e impide reproducir pistas sin `sourceUrl` en `PulsePage` (`Reproducir mix`) y `Music`.
- **Pasos de reproducción:**
  1. En `#/pulse` pulsar `Reproducir mix`, o en `#/music` hacer clic en pistas que deleguen a `playerRuntime.loadAndPlay` sin `sourceUrl`.
  2. La app solicita `/v1/tracks/*/lyrics`, `/v1/tracks/*/playback` y `/v1/tracks/*/radio`, recibe `<!DOCTYPE html>` y falla con `SyntaxError`.
- **Recomendación concreta:** Resolver streams locales/preview vía `resolveTrackAudioStream` o IPC antes de llamar a `api.createPlaybackSession`, apuntar `MOODM_API_ORIGIN` a un backend multimedia real cuando exista, y validar `content-type` en `api.ts` antes de `res.json()`.

#### `ELEC-016` — Carrera entre actualización de volumen y `pause()` cancela el fade e impide pausar `<audio>`
- **ID único:** `ELEC-016` *(trazabilidad: `verified_electron:ELEC-017` / `EENG-010`)*
- **Severidad:** Medio
- **Categoría:** Motor de Audio
- **Subsistema:** `electron/engines`
- **Archivo(s) y líneas exactas:** `electron/src/features/player/engine/playerRuntime.ts:57-63, 766-777`
- **Evidencia verificada:**
  ```ts
  // playerRuntime.ts:57-63, 770-776
  if (state.volume !== prevState.volume) {
    this.cancelFade();
    if (!this.audio.paused) this.audio.volume = state.volume;
  }
  ...
  usePlayerStore.getState().setStatus("paused");
  this.fadeVolume(0, 180, () => {
    if (epoch !== this.loadEpoch) return;
    this.audio.pause();
  });
  ```
- **Causa raíz:** Un cambio de volumen durante los `180 ms` de fade-out dispara `cancelFade()`, cancelando el callback que invoca `this.audio.pause()`. La UI queda mostrando `"paused"` pero el elemento `<audio>` sigue reproduciendo.
- **Pasos de reproducción:**
  1. Pausar la reproducción de audio propio y mover el slider de volumen antes de transcurridos `180 ms`.
  2. El audio continúa sonando con la UI en estado pausado.
- **Recomendación concreta:** Ejecutar `this.audio.pause()` dentro de `cancelFade()` cuando `usePlayerStore.getState().status === "paused"`.

#### `ELEC-017` — Caché de audio en IndexedDB y heap JS crece sin límite (`playerRuntime` omite `audioCache.enforceCacheLimit()`)
- **ID único:** `ELEC-017` *(trazabilidad: `verified_electron:ELEC-018` / `EENG-011`)*
- **Severidad:** Medio
- **Categoría:** Almacenamiento / Memoria
- **Subsistema:** `electron/engines`
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/player/engine/playerRuntime.ts:451-454, 935-937`
  - `electron/src/shared/storage/oceanDb.ts:274-293`
  - `electron/src/shared/storage/audioCache.ts:34-54`
- **Evidencia verificada:**
  ```ts
  // playerRuntime.ts:452, 936
  await oceanDb.putAudio(track.id, blob, mimeType);
  // oceanDb.ts:285
  this.memAudio.set(trackId, record);
  ```
- **Causa raíz:** `playerRuntime` escribe directamente en `oceanDb.putAudio` sin llamar a `audioCache.enforceCacheLimit()`, y `oceanDb.memAudio` retiene todos los `Blob` en memoria RAM sin política de evicción.
- **Pasos de reproducción:**
  1. Reproducir y precargar pistas en sesiones prolongadas superando la cuota configurada de 3 GB.
  2. Ni IndexedDB ni `memAudio` evictan entradas antiguas.
- **Recomendación concreta:** Enrutar escrituras mediante `audioCache` con `enforceCacheLimit()` y acotar o eliminar `memAudio`.

#### `ELEC-018` — Desajuste de clave `localStorage` en idioma destino de traducción, `error`/`retry` inoperantes y heurística de origen defectuosa
- **ID único:** `ELEC-018` *(trazabilidad: `verified_electron:ELEC-019` / `EENG-012`)*
- **Severidad:** Medio
- **Categoría:** Letras / Traducción
- **Subsistema:** `electron/engines`
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/moodm/lyricsPersonalization.ts:25-26`
  - `electron/src/features/lyrics/translations.ts:31-36, 59-76, 93-96, 128-155`
- **Evidencia verificada:**
  ```ts
  // lyricsPersonalization.ts:26 vs translations.ts:34
  translationLang: 'moodm_translate_target_lang'
  target: preference('moodm_translation_target', 'es')
  // translations.ts:75, 130-151
  return target === 'en' ? 'es' : 'en';
  await Promise.allSettled(promises);
  }, [sliceHash, source, target, enabled]);
  retry: () => setRevision(r => r + 1),
  ```
- **Causa raíz:** Se utilizan dos claves distintas en `localStorage`; la heurística `resolveExplicitSource` asume inglés para idiomas latinos sin caracteres `ñ¿¡`; `Promise.allSettled` oculta fallos dejando `error` muerto; y `retry()` incrementa `revision`, que está ausente del arreglo de dependencias del `useEffect`.
- **Pasos de reproducción:**
  1. Cambiar el idioma destino en personalización de letras o pulsar `retry()` tras un fallo de traducción.
  2. El idioma seleccionado no surte efecto y `retry()` no re-dispara la petición.
- **Recomendación concreta:** Unificar la clave de idioma en `localStorage`, agregar `revision` a las dependencias del `useEffect` y propagar errores reales en lugar de tragarlos con `Promise.allSettled`.

#### `ELEC-019` — Bajo `repeat === "one"`, la repetición automática omite `telemetry.startTrack()` y `flushCurrentTrack()`
- **ID único:** `ELEC-019` *(trazabilidad: `verified_electron:ELEC-020` / `EENG-013`)*
- **Severidad:** Medio
- **Categoría:** Motor de Audio / Telemetría
- **Subsistema:** `electron/engines`
- **Archivo(s) y líneas exactas:** `electron/src/features/player/engine/playerEngine.ts:65-68, 86-100`
- **Evidencia verificada:**
  ```ts
  // playerEngine.ts:88-96
  if (trackId !== prevTrackId) { ... this.telemetry.startTrack(...); }
  ```
- **Causa raíz:** Al repetirse automáticamente la misma pista bajo `repeat === "one"`, `trackId === prevTrackId`, por lo que la guarda omite el cierre e inicio de seguimiento de telemetría por cada repetición.
- **Pasos de reproducción:**
  1. Activar `repeat = "one"` y dejar que la misma pista se repita varias veces.
  2. Las repeticiones sucesivas no registran nuevos ciclos en `telemetry`.
- **Recomendación concreta:** Invocar explícitamente `flushCurrentTrack()` y `telemetry.startTrack(...)` al reiniciar la pista en repetición.

#### `ELEC-020` — `fetchLyricsForTrack` publica estado duplicado en `useLyricsStore` degradando formato y proveedor
- **ID único:** `ELEC-020` *(trazabilidad: `verified_electron:ELEC-021` / `EENG-014`)*
- **Severidad:** Medio
- **Categoría:** Letras / Estado
- **Subsistema:** `electron/engines`
- **Archivo(s) y líneas exactas:** `electron/src/features/player/engine/playerEngine.ts:1078-1107`
- **Evidencia verificada:**
  ```ts
  1078: const lookupRes = await fetchLyricsUnified({ title: track.title, artist: track.artists || "", durationMs, publishToStore: true })...
  1093: const parsed = parseRawLyrics(content, "lrc", track.durationMs);
  1094: useLyricsStore.getState().setLyricsState({ ..., rawFormat: "lrc", currentLyricsTrackId: trackId, activeProvider: "lrclib" as any, ... });
  ```
- **Causa raíz:** `fetchLyricsUnified` publica primero bajo `entry.key` (al no recibir `trackId`), y acto seguido `playerEngine` re-parsea el texto como `"lrc"` plano y sobrescribe el store fijando `activeProvider: "lrclib"` aunque provenga de otro proveedor o formato enriquecido.
- **Pasos de reproducción:**
  1. Reproducir una pista que entre por el flujo `resolveFallbackLrcLib`.
  2. `useLyricsStore` sufre una doble actualización y pierde el formato/proveedor real.
- **Recomendación concreta:** Pasar `trackId` a `fetchLyricsUnified` y eliminar el segundo `setLyricsState` redundante.

#### `ELEC-021` — `pitchShifter.ts` mantiene 12 fuentes en loop perpetuo aun inactivo, normalizador en cadena sin UI activa para desactivarlo y `crossOrigin = "anonymous"` obligatorio
- **ID único:** `ELEC-021` *(trazabilidad: `verified_electron:ELEC-022` / `EENG-015`)*
- **Severidad:** Medio
- **Categoría:** Motor de Audio / WebAudio
- **Subsistema:** `electron/engines`
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/player/engine/pitchShifter.ts:342-395, 443, 456-469`
  - `electron/src/features/player/engine/playerRuntime.ts:39`
- **Evidencia verificada:**
  ```ts
  // pitchShifter.ts:342, 389-392, 467-468
  const shifter = new HannPitchShifter(ctx);
  ...
  const normalizer = ctx.createDynamicsCompressor();
  normalizer.threshold.value = -18; ... normalizer.ratio.value = 3;
  ...
  this.graph.normalizer.threshold.setTargetAtTime(normalization ? -18 : 0, now, 0.025);
  this.graph.normalizer.ratio.setTargetAtTime(normalization ? 3 : 1, now, 0.025);
  // playerRuntime.ts:39
  audio.crossOrigin = "anonymous";
  ```
- **Causa raíz:** `HannPitchShifter` mantiene 12 fuentes en bucle aunque no exista cambio de pitch o velocidad. Además, aunque `applyMoodmAudioProfile()` (llamado en `:443`) ajusta `ratio = 1` cuando `localStorage.getItem("moodm.audio.normalization") === "false"`, la única UI que configura esa clave (`AudioTab.tsx`) está desconectada (`ELEC-012`) y el `DynamicsCompressorNode` sigue insertado en el grafo. Asimismo, `audio.crossOrigin = "anonymous"` hace fallar streams HTTP externos sin cabeceras CORS.
- **Pasos de reproducción:**
  1. Cargar un stream de audio HTTP externo sin cabecera `Access-Control-Allow-Origin`.
  2. La carga falla por la política `crossOrigin = "anonymous"`.
- **Recomendación concreta:** Activar `HannPitchShifter` bajo demanda, exponer el ajuste de normalización en la vista activa `/settings`, y contemplar un fallback sin `crossOrigin` para streams sin CORS.

#### `ELEC-022` — Desajustes en sincronización de letras: heurística `tryParseRichsync`, intro prematura en línea 0 y reloj en `useLyricsAnimator`
- **ID único:** `ELEC-022` *(trazabilidad: `verified_electron:ELEC-023` / `EENG-016`)*
- **Severidad:** Medio
- **Categoría:** Letras / Sincronización
- **Subsistema:** `electron/engines`
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/lyrics/engine/lyricsParser.ts:57-66`
  - `electron/src/features/moodm/useCurrentLyricPreview.ts:78-82`
  - `electron/src/features/lyrics/hooks/useLyricsAnimator.ts:250-254`
- **Evidencia verificada:**
  ```ts
  // lyricsParser.ts:59
  const wordStart = rawOffsetMs >= startMs ? rawOffsetMs : startMs + rawOffsetMs;
  // useCurrentLyricPreview.ts:80
  const chosen = idx >= 0 ? syncedLines[idx] : syncedLines[0];
  ```
- **Causa raíz:** En `tryParseRichsync`, las palabras del final de líneas tempranas con offset relativo `>= startMs` se interpretan erróneamente como timestamps absolutos; `useCurrentLyricPreview` muestra la primera línea cantada durante intros instrumentales largas; y `useLyricsAnimator` alimenta `clockRef.observe` desde el store al cambiar `isPlaying`.
- **Pasos de reproducción:**
  1. Cargar una letra RichSync con la primera línea a los `2 s` y duración mayor a `2 s`, o reproducir una canción con intro instrumental de `15 s`.
  2. La letra muestra palabras desplazadas o la primera línea antes de tiempo.
- **Recomendación concreta:** Determinar si los offsets RichSync son absolutos o relativos a nivel de toda la canción, devolver `'♪'` en `useCurrentLyricPreview` cuando `idx < 0`, y leer `audioEl.currentTime * 1000` cuando el reproductor propio está activo.

#### `ELEC-023` — Fuga de `URL.createObjectURL` y re-renderizado continuo a 60–120 FPS en `InAppPlayer`
- **ID único:** `ELEC-023` *(trazabilidad: `verified_electron:ELEC-024` / `EENG-017`)*
- **Severidad:** Medio
- **Categoría:** Motor de Audio Local / Rendimiento
- **Subsistema:** `electron/engines`
- **Archivo(s) y líneas exactas:** `electron/src/features/moodm/inAppPlayer.ts:178-183, 254-268`
- **Evidencia verificada:**
  ```ts
  178: this.notify();
  179: if (this.isPlaying) requestAnimationFrame(tick);
  ...
  254: public loadLocalFile(file: File) {
  255:   const url = URL.createObjectURL(file);
  ```
- **Causa raíz:** `loadLocalFile()` nunca revoca los `blob:` URLs previos y `tick()` dispara `this.notify()` (`CustomEvent` sobre `window`) en cada frame (60–120 Hz). *(Véase también `ELEC-040` para la fuga equivalente en `Music.tsx:388`).*
- **Pasos de reproducción:**
  1. Cargar múltiples archivos locales y mantener la reproducción en `InAppPlayer`.
  2. Los `ObjectURL` quedan retenidos en memoria y la ventana recibe 60–120 notificaciones por segundo.
- **Recomendación concreta:** Guardar y revocar `lastObjectUrl` al cambiar de pista y limitar `notify()` a una cadencia de `4–10 Hz`.

#### `ELEC-024` — Cuellos de botella síncronos/base64 en Bóveda y Undertone, corrupción de `plainLyrics` en `vaultClient` y omisión de `.gp7` en diálogo
- **ID único:** `ELEC-024` *(trazabilidad: `verified_electron:ELEC-025` / `EENG-018`)*
- **Severidad:** Medio
- **Categoría:** Bóveda / IPC / Undertone
- **Subsistema:** `electron/main`
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/moodm/vaultClient.ts:55-87`
  - `electron/electron/vault.ts:227-228`
  - `electron/electron/undertone-service.ts:649, 1170-1183`
  - `electron/electron/main.ts:1238`
- **Evidencia verificada:**
  ```ts
  // vaultClient.ts:82-86
  lyrics = { syncedLyrics: cachedItem.candidate.lyrics.content, plainLyrics: cachedItem.candidate.lyrics.content, instrumental: false };
  // main.ts:1238 (falta "gp7", sí permitido en undertone-service.ts:649)
  { name: "Partituras y Tablaturas", extensions: ["musicxml", "xml", "mxl", "gp", "gp3", "gp4", "gp5", "gpx", "mid", "midi", "tex"] }
  ```
- **Causa raíz:** La transferencia base64 más `zlib.gzipSync` / `fs.writeFileSync` / `fs.readFileSync` bloquean el event loop del proceso principal; `vaultClient` guarda timestamps LRC `[mm:ss.xx]` dentro de `plainLyrics`; y `dialog:pick-score-file` omite `"gp7"` pese a estar soportado en `undertone-service.ts:649`.
- **Pasos de reproducción:**
  1. Abrir el selector de partituras buscando un archivo `.gp7` o guardar/leer un archivo FLAC grande en Bóveda o Undertone.
  2. El filtro oculta los archivos `.gp7` y la E/S síncrona congela brevemente el proceso principal.
- **Recomendación concreta:** Utilizar buffers binarios y E/S asíncrona, limpiar etiquetas `[mm:ss.xx]` al poblar `plainLyrics` y añadir `"gp7"` a `main.ts:1238`.

#### `ELEC-025` — Desajuste de nombre de `CacheStorage` (`"ocean-covers-v2"` vs `"moodm-covers-v2"`) rompe medición/limpieza de caché de portadas
- **ID único:** `ELEC-025` *(trazabilidad: `verified_electron:ELEC-026` / `EENG-019`)*
- **Severidad:** Medio
- **Categoría:** Almacenamiento / Caché
- **Subsistema:** `electron/engines`
- **Archivo(s) y líneas exactas:**
  - `electron/src/shared/utils/cacheManager.ts:160-162`
  - `electron/public/cover-sw.js:1`
- **Evidencia verificada:**
  ```ts
  // cacheManager.ts:160
  const hasCovers = await window.caches.has("ocean-covers-v2");
  // cover-sw.js:1
  const CACHE_NAME = "moodm-covers-v2";
  ```
- **Causa raíz:** Nombre de caché desfasado tras el rebranding; `getCoverCacheBytes()` reporta siempre `{ bytes: 0, count: 0 }` y el limpiador no vacía la caché activa.
- **Pasos de reproducción:**
  1. Consultar estadísticas de caché o limpiar caché de portadas en modo web con el Service Worker activo.
  2. Reporta `0 bytes` mientras `"moodm-covers-v2"` sigue ocupando espacio.
- **Recomendación concreta:** Consultar y limpiar `"moodm-covers-v2"` (manteniendo la limpieza de `"ocean-covers-v2"` como legado).

#### `ELEC-026` — `inapp-updater` apunta por defecto al dominio preview y su script PowerShell carece de manejo de elevación UAC / permisos en `Program Files`
- **ID único:** `ELEC-026` *(trazabilidad: `verified_electron:ELEC-027` / `EENG-020`)*
- **Severidad:** Medio
- **Categoría:** Actualizador
- **Subsistema:** `electron/main`
- **Archivo(s) y líneas exactas:**
  - `electron/electron/inapp-updater.ts:18-19, 343-360`
  - `electron/electron/endpoints.ts:7`
  - `electron/package.json:74`
- **Evidencia verificada:**
  ```ts
  // endpoints.ts:7
  export const DEFAULT_WEB_URL = "https://moodm-winui-preview-20260924.societext.workers.dev";
  // inapp-updater.ts:348, 358
  "Copy-Item -Path (Join-Path $staging '*') -Destination $target -Recurse -Force"
  ["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", scriptPath]
  ```
- **Causa raíz:** El actualizador usa una URL preview fechada como origen por defecto y ejecuta PowerShell oculto sin comprobar permisos de escritura ni solicitar elevación `RunAs` cuando el usuario instala en una ruta protegida (`allowToChangeInstallationDirectory: true`).
- **Pasos de reproducción:**
  1. Instalar la aplicación en `C:\Program Files\Moodm` y lanzar una actualización ZIP in-app.
  2. `Copy-Item` falla silenciosamente sin permisos de administrador.
- **Recomendación concreta:** Usar un dominio estable de producción, comprobar permisos de escritura en `targetDir` antes de cerrar la app, solicitar elevación si es necesario y registrar logs del script PS1.

#### `ELEC-027` — `api.ts` omite cabeceras `authorization` en minúsculas, `streamLyrics` carece de timeout/refresh 401 y `TelemetryClient` es no-op
- **ID único:** `ELEC-027` *(trazabilidad: `verified_electron:ELEC-028` / `EENG-021`)*
- **Severidad:** Medio
- **Categoría:** Red / API / Observabilidad
- **Subsistema:** `electron/engines`
- **Archivo(s) y líneas exactas:**
  - `electron/src/shared/api/api.ts:199-200, 911-942`
  - `electron/src/shared/telemetry/telemetryClient.ts:50-86`
- **Evidencia verificada:**
  ```ts
  // api.ts:200
  const { Authorization: _ignoredAuth, ...restHeaders } = extraHeaders;
  // telemetryClient.ts:53, 78
  public trackEvent(_event: ClientTelemetryEvent): void {}
  public async reportError(_error: Error | string | unknown, _context?: Record<string, unknown>): Promise<void> {}
  ```
- **Causa raíz:** El filtrado de cabeceras es sensible a mayúsculas/minúsculas (`authorization` en minúsculas sobrevive); `streamLyrics` no aplica timeout ni reintento tras `401`; y los métodos de `TelemetryClient` son stubs vacíos.
- **Pasos de reproducción:**
  1. Invocar `streamLyrics` con un token expirado o llamar a `telemetry.reportError`.
  2. La petición SSE no refresca sesión y la telemetría se descarta silenciosamente.
- **Recomendación concreta:** Normalizar el filtrado de cabeceras sin distinguir mayúsculas, aplicar timeout y refresh en `streamLyrics`, y registrar errores locales en `TelemetryClient`.

#### `ELEC-028` — URL preview por defecto en endpoints, `pickedMediaRegistry` volátil en RAM y mojibake `?` en mensajes de `main.ts`
- **ID único:** `ELEC-028` *(trazabilidad: `verified_electron:ELEC-029` / `EENG-022`, acotado; ref. cruzada `ACC-002`)*
- **Severidad:** Medio
- **Categoría:** API / Rutas / UX
- **Subsistema:** `electron/main` + `electron/src` (`shared/api`)
- **Archivo(s) y líneas exactas:**
  - `electron/electron/endpoints.ts:7`
  - `electron/src/shared/api/endpoints.ts:19`
  - `electron/electron/main.ts:529, 546, 678, 756, 783, 1265-1274`
  - Referencia cruzada: `ACC-002` (`electron/src/shared/api/browserBridge.ts:114` vs `electron/electron/main.ts:848-850` y `accounts/src/recovery.ts:268-286, 351-366`)
- **Evidencia verificada:**
  ```ts
  // electron/electron/endpoints.ts:7 & electron/src/shared/api/endpoints.ts:19
  export const DEFAULT_WEB_URL = "https://moodm-winui-preview-20260924.societext.workers.dev";
  // electron/electron/main.ts:529, 546, 1265-1274
  "La sesi?n de inicio con Google expir?. Int?ntalo de nuevo."
  "La nueva contrase?a debe tener al menos 8 caracteres."
  const pickedMediaRegistry = new Map<string, string>();
  ```
- **Causa raíz:** (1) Los módulos `endpoints.ts` mantienen como fallback por defecto la URL temporal `moodm-winui-preview-20260924.societext.workers.dev`. (2) `pickedMediaRegistry` vive exclusivamente en RAM (`Map<string, string>`), por lo que las pistas locales `moodm-media://picked/...` registradas mediante `pickMediaFiles()` quedan inválidas al reiniciar la aplicación. (3) Múltiples literales de error en `main.ts:529, 546, 678, 756, 783` contienen `?` por corrupción de codificación UTF-8. *(Nota de reconciliación con `ACC-002`: en el backend `accounts/src/recovery.ts` sí existen ambos endpoints —`/v1/auth/recover-with-key` para clave de emergencia y `/v1/auth/reset-password` como alias de código por correo—, por lo que `main.ts:850` es correcto y el defecto contractual reside en `browserBridge.ts:114`, contabilizado en `ACC-002`.)*
- **Pasos de reproducción:**
  1. Añadir una pista local mediante `pickMediaFiles()`, cerrar y reabrir la aplicación, e intentar reproducirla desde la cola persistida.
  2. El protocolo `moodm-media://picked/...` no encuentra la ruta en `pickedMediaRegistry`.
- **Recomendación concreta:** Persistir `pickedMediaRegistry` en disco validando la existencia del archivo al cargar, actualizar `DEFAULT_WEB_URL` al dominio estable de producción y restaurar los caracteres acentuados UTF-8 en `main.ts`.

#### `ELEC-029` — Doble disparo de `handleSelectAccount` al pulsar "Cambiar a esta cuenta" en `AccountSwitcherModal`
- **ID único:** `ELEC-029` *(trazabilidad: `verified_electron:ELEC-030` / `EUI-007`)*
- **Severidad:** Medio
- **Categoría:** Eventos DOM / Estado
- **Subsistema:** `electron/src` (`moodm`)
- **Archivo(s) y líneas exactas:** `electron/src/features/moodm/AccountSwitcherModal.tsx:94-116, 347-349, 424-443`
- **Evidencia verificada:**
  ```tsx
  // AccountSwitcherModal.tsx:349, 424-427, 443
  onClick={() => !isCurrent && !isSwitching && handleSelectAccount(acc)}
  ...
  <button type="button" disabled={isSwitching} onClick={() => handleSelectAccount(acc)}>
    {isSwitching ? 'Cambiando…' : 'Cambiar a esta cuenta'}
  </button>
  ```
- **Causa raíz:** El botón interno `'Cambiar a esta cuenta'` no llama a `e.stopPropagation()`, y el bloqueo `isSwitching` depende de estado asíncrono de React sin un `useRef` síncrono. Al hacer clic en el botón, el evento burbujea al contenedor `div` padre y ejecuta `handleSelectAccount(acc)` dos veces en el mismo tick.
- **Pasos de reproducción:**
  1. Abrir `AccountSwitcherModal` con más de una cuenta guardada.
  2. Hacer clic sobre `'Cambiar a esta cuenta'`: `handleSelectAccount` se invoca por duplicado.
- **Recomendación concreta:** Invocar `e.stopPropagation()` en el `onClick` del botón interno y proteger `handleSelectAccount` con un `useRef<boolean>` síncrono.

#### `ELEC-030` — `Pitch Shifter` y carga de audio local inoperantes/desacoplados en la ruta activa `/settings`
- **ID único:** `ELEC-030` *(trazabilidad: `verified_electron:ELEC-031` / `EUI-008`)*
- **Severidad:** Medio
- **Categoría:** Audio / Controles muertos
- **Subsistema:** `electron/src` (`moodm`)
- **Archivo(s) y líneas exactas:** `electron/src/features/moodm/pages.tsx:2525, 2592-2602, 2971-3001`
- **Evidencia verificada:**
  ```tsx
  2525: const [pitchSemitones, setPitchSemitones] = useState(0);
  2597: const url = URL.createObjectURL(file); const audio = new Audio(url); audio.play().catch(() => {});
  2979: <button onClick={() => setPitchSemitones(p => p - 1)}>−1 st</button>
  ```
- **Causa raíz:** Los botones `−1 st` / `0` / `+1 st` mutan únicamente estado local de React sin llamar a `playerEngine.setPitchSemitones(...)`. Por su parte, `handleAudioFileInput` crea una instancia `new Audio(url)` huérfana fuera de `playerEngine`, sin control para pausarla ni llamada a `URL.revokeObjectURL(url)`.
- **Pasos de reproducción:**
  1. Ir a `/settings` → `Música y Calidad`.
  2. Pulsar `−1 st` o `+1 st`, o cargar un archivo de audio local: el pitch real del reproductor no cambia y el audio cargado no tiene controles de pausa/parada.
- **Recomendación concreta:** Conectar ambos controles directamente con `playerEngine` y revocar el `ObjectURL` al reemplazar o finalizar.

#### `ELEC-031` — Preferencias persistidas sin consumidor y perfiles de audio parcialmente ignorados
- **ID único:** `ELEC-031` *(trazabilidad: `verified_electron:ELEC-032` / `EUI-009`)*
- **Severidad:** Medio
- **Categoría:** Estado muerto / Inconsistencia UI-Motor
- **Subsistema:** `electron/src` (`moodm`, `settings`, `player`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/moodm/pages.tsx:2498, 2505, 2519, 2578, 2734, 2788`
  - `electron/src/features/settings/ui/tabs/CustomizationTab.tsx:44, 50, 175, 196`
  - `electron/src/features/settings/ui/tabs/AudioTab.tsx:39-66` vs `electron/src/features/player/engine/pitchShifter.ts:456-469`
- **Evidencia verificada:**
  Verificado mediante búsqueda completa en `electron/src/`: las claves `moodm_interactive_bg`, `moodm_lyric_anim`, `moodm_lyric_size`, `moodm_ui_controls_design_v10` y `moodm_ui_lyrics_bg_v10` carecen de consumidores fuera de sus archivos declarantes, y `pitchShifter.applyMoodmAudioProfile` ignora `sub`, `presence`, `tuningHz` y `gapless`.
- **Causa raíz:** Controles y claves de configuración migrados o conservados de versiones anteriores cuya lectura nunca se conectó al renderizador de letras/atmósfera ni al grafo WebAudio activo.
- **Pasos de reproducción:**
  1. Modificar animación/tamaño de letra o iluminación reactiva en `/settings`.
  2. Abrir `/lyrics` y comprobar que las preferencias guardadas no alteran el comportamiento visual.
- **Recomendación concreta:** Conectar las claves activas a `Lyrics` y `MoodAtmosphere` y retirar o implementar las claves y bandas de audio huérfanas.

#### `ELEC-032` — Bloqueo contradictorio por lista blanca SHA-256 en `/playlists` y `/replay`
- **ID único:** `ELEC-032` *(trazabilidad: `verified_electron:ELEC-033` / `EUI-010`)*
- **Severidad:** Medio
- **Categoría:** Control de acceso / UX inconsistente
- **Subsistema:** `electron/src` (`moodm`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/moodm/ownerAccess.ts:103-110`
  - `electron/src/features/moodm/Collections.tsx:1098`
  - `electron/src/features/moodm/Replay.tsx:1292`
- **Evidencia verificada:**
  ```tsx
  // Collections.tsx:1098 & Replay.tsx:1292
  if (!isOwnerAccount(authUser)) { return (... <video src="./media/moodm-*-soon.mp4" ... /> ); }
  ```
- **Causa raíz:** Aunque `PlayerDock`, `Lyrics` y `PulsePage` permiten a cualquier usuario crear y guardar playlists en `collectionsStore`, la ruta `/playlists` (junto con `/replay`) oculta toda la vista tras un video de bloqueo para cualquier cuenta fuera de 4 hashes SHA-256 hardcoded en `ownerAccess.ts`.
- **Pasos de reproducción:**
  1. Con una cuenta estándar (`!isOwnerAccount`), crear una playlist desde `PlayerDock` y navegar a `#/playlists`.
  2. La pantalla muestra únicamente el video `moodm-playlists-soon.mp4` sin acceso a las playlists recién creadas.
- **Recomendación concreta:** Habilitar `/playlists` para playlists locales de cualquier usuario y reservar `isOwnerAccount` únicamente para herramientas internas de desarrollo.

#### `ELEC-033` — Loop `requestAnimationFrame` en `UndertonePage` se destruye y recrea 60x/s + instanciación de motor en render
- **ID único:** `ELEC-033` *(trazabilidad: `verified_electron:ELEC-034` / `EUI-011`)*
- **Severidad:** Medio
- **Categoría:** Rendimiento / Ciclo de vida React
- **Subsistema:** `electron/src` (`undertone`)
- **Archivo(s) y líneas exactas:** `electron/src/features/undertone/UndertonePage.tsx:171-172, 229-293`
- **Evidencia verificada:**
  ```tsx
  172: if (!engineRef.current) engineRef.current = new UndertoneStudioAudioEngine();
  ...
  242: setCurrentTimeSec(nextTime);
  292: currentTimeSec, // en arreglo de dependencias del useEffect de RAF
  ```
- **Causa raíz:** `currentTimeSec` está incluido en las dependencias del `useEffect` que actualiza `setCurrentTimeSec` en cada frame, provocando cancelación y re-suscripción de `requestAnimationFrame` 60 veces por segundo durante la reproducción; adicionalmente, la instancia del motor de audio se crea durante la fase de render.
- **Pasos de reproducción:**
  1. Abrir `/undertone` y activar la reproducción del análisis.
  2. En cada frame de animación se ejecuta el cleanup y re-registro completo del efecto.
- **Recomendación concreta:** Leer el tiempo actual desde un `useRef` dentro de `tick`, eliminar `currentTimeSec` del arreglo de dependencias del efecto RAF e instanciar `UndertoneStudioAudioEngine` dentro de `useEffect`.

#### `ELEC-034` — Re-registro continuo del listener global `keydown` (60x/s) en `OverlayPlayer`
- **ID único:** `ELEC-034` *(trazabilidad: `verified_electron:ELEC-035` / `EUI-012`)*
- **Severidad:** Medio
- **Categoría:** Rendimiento / Eventos DOM
- **Subsistema:** `electron/src` (`overlay`)
- **Archivo(s) y líneas exactas:** `electron/src/features/overlay/ui/OverlayPlayer.tsx:189-246`
- **Evidencia verificada:**
  ```tsx
  244: window.addEventListener("keydown", handleKeyDown);
  245: return () => window.removeEventListener("keydown", handleKeyDown);
  246: }, [currentPosMs, durationMs, sendAction]);
  ```
- **Causa raíz:** `currentPosMs` (actualizado mediante RAF) figura en el arreglo de dependencias del `useEffect` de teclado, desregistrando y volviendo a registrar `window.addEventListener("keydown", ...)` 60 veces por segundo mientras hay reproducción activa.
- **Pasos de reproducción:**
  1. Abrir `#/overlay` durante la reproducción de una canción.
  2. El listener de teclado se desmonta y remonta continuamente en cada frame.
- **Recomendación concreta:** Almacenar `currentPosMs` y `durationMs` en `useRef` para mantener estable la suscripción a `keydown`.

#### `ELEC-035` — Closure obsoleto (`stale closure`) en atajos globales de teclado de `MoodmFrame`
- **ID único:** `ELEC-035` *(trazabilidad: `verified_electron:ELEC-036` / `EUI-013`)*
- **Severidad:** Medio
- **Categoría:** Eventos teclado / Estado obsoleto
- **Subsistema:** `electron/src` (`moodm`)
- **Archivo(s) y líneas exactas:** `electron/src/features/moodm/MoodmFrame.tsx:134-190`
- **Evidencia verificada:**
  ```tsx
  146: const isNativePlaying = snapshot?.Playback === 'Playing';
  ...
  190: }, [navigate, isLyricsPage]);
  ```
- **Causa raíz:** `snapshot` no está incluido en las dependencias `[navigate, isLyricsPage]` ni se lee mediante `useRef`. Si cambia el estado de reproducción SMTC nativa sin cambiar de ruta, los atajos `Ctrl+K`, `Ctrl+L` y `Ctrl+Ñ` leen un valor obsoleto de `snapshot`.
- **Pasos de reproducción:**
  1. Pausar la reproducción local, iniciar reproducción en Spotify/Apple Music sin cambiar de ruta y pulsar `Ctrl+L`.
  2. El manejador evalúa un `snapshot?.Playback` congelado de un render anterior.
- **Recomendación concreta:** Leer `snapshot?.Playback` desde un `useRef` sincronizado o incluir `snapshot?.Playback` en las dependencias del efecto.

#### `ELEC-036` — Estado local de modales y módulos Undertone desincronizado respecto a props
- **ID único:** `ELEC-036` *(trazabilidad: `verified_electron:ELEC-037` / `EUI-014`)*
- **Severidad:** Medio
- **Categoría:** Sincronización de estado UI
- **Subsistema:** `electron/src` (`undertone`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/undertone/play/CalibrationModal.tsx:26`
  - `electron/src/features/undertone/modules/HarmonyModule.tsx:42`
- **Evidencia verificada:**
  ```tsx
  // CalibrationModal.tsx:26
  const [draft, setDraft] = useState<PlayCalibrationConfig>(config);
  // HarmonyModule.tsx:42
  const [tuningHz, setTuningHz] = useState<number>(corrections?.tuningHz ?? 440);
  ```
- **Causa raíz:** Falta de `useEffect` que sincronice `draft` cuando se reabre `CalibrationModal` tras cancelar, o `tuningHz` cuando cambia `analysis` o `corrections` en `HarmonyModule`.
- **Pasos de reproducción:**
  1. Editar valores en `CalibrationModal`, cancelar y volver a abrir el modal; o cambiar de pista analizada en `HarmonyModule`.
  2. Los campos conservan los valores previos obsoletos.
- **Recomendación concreta:** Sincronizar `draft` al abrir o cambiar `config`, y sincronizar `tuningHz` al cambiar la clave de pista o `corrections`.

#### `ELEC-037` — Inflado artificial de +70 horas en estadísticas de escucha (`resolveMonotonicListeningMs`)
- **ID único:** `ELEC-037` *(trazabilidad: `verified_electron:ELEC-038` / `EUI-015`)*
- **Severidad:** Medio
- **Categoría:** Integridad de datos / Métricas UI
- **Subsistema:** `electron/src` (`moodm`)
- **Archivo(s) y líneas exactas:** `electron/src/features/moodm/pages.tsx:240-286`
- **Evidencia verificada:**
  ```tsx
  241: const MONOTONIC_BASE_MS = 70 * 3_600_000;
  248: if (rawTotalMs < 10 * 3_600_000) return rawTotalMs;
  274: const computedMs = MONOTONIC_BASE_MS + Math.max(postAnchorMs, rawDeltaMs);
  ```
- **Causa raíz:** Al superar las `10` horas reales de escucha, `resolveMonotonicListeningMs` descarta el acumulado real previo al ancla y añade una base fija sintética de `70 horas`, impidiendo además decrementos al excluir sesiones mediante un high-water mark en `localStorage`.
- **Pasos de reproducción:**
  1. Acumular más de 10 horas en la base de escuchas y abrir `Home` o `Statistics`.
  2. El total mostrado salta artificialmente por encima de 70 horas.
- **Recomendación concreta:** Calcular y mostrar directamente la suma real de `ListenedMs` de las sesiones no excluidas (`rawTotalMs`).

#### `ELEC-038` — Ventanas `#/nova` y `#/overlay` sin `ErrorBoundary` compacto propio ni `I18nProvider`
- **ID único:** `ELEC-038` *(trazabilidad: `verified_electron:ELEC-039` / `EUI-016`)*
- **Severidad:** Medio
- **Categoría:** Resiliencia / Internacionalización
- **Subsistema:** `electron/src` (`app`, `nova`, `overlay`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/app/App.tsx:68-96`
  - `electron/src/main.tsx:25-27`
- **Evidencia verificada:**
  `App.tsx:68-96` envuelve `<NovaWidget />` y `<OverlayPlayer />` únicamente con `<MoodmAppearanceProvider>` y `<ThemeProvider>`, omitiendo `<I18nProvider>` y un `ErrorBoundary` dimensionado para ventanas flotantes (cayendo hasta `RootErrorBoundary` de `main.tsx:25`, diseñado para la ventana principal, como ocurrió en `ELEC-014`).
- **Causa raíz:** Retornos tempranos separados en `App.tsx` sin los proveedores y límites de error de la aplicación principal.
- **Pasos de reproducción:**
  1. Disparar una excepción de render en `#/nova` (ej. `ELEC-014`) o `#/overlay`.
  2. Se renderiza la pantalla completa `RootErrorFallback` recortada en una ventana pequeña.
- **Recomendación concreta:** Envolver ambos widgets en `<I18nProvider>` y un `WidgetErrorBoundary` compacto adaptado al tamaño de overlay/píldora.

#### `ELEC-039` — Estadísticas de artista sintéticas de respaldo y botón "Seguir" sin persistencia
- **ID único:** `ELEC-039` *(trazabilidad: `verified_electron:ELEC-040` / `EUI-017`)*
- **Severidad:** Medio
- **Categoría:** Integridad de datos / Estado efímero
- **Subsistema:** `electron/src` (`moodm`)
- **Archivo(s) y líneas exactas:** `electron/src/features/moodm/ArtistHistory.tsx:344, 1144-1150, 1351-1358`
- **Evidencia verificada:**
  ```tsx
  344:  const [following, setFollowing] = useState<boolean>(true);
  1144: const followersDisplay = curated?.followers || '24.8 M';
  1150: const genresDisplay = curated?.genres || 'A R T I S T A   ·   R A P   ·   H I P - H O P';
  1354: onClick={() => setFollowing((f) => !f)}
  ```
- **Causa raíz:** Cualquier artista fuera del catálogo curado recibe datos falsos fijos (`24.8 M` seguidores, `RAP · HIP-HOP`) y el estado `following` se inicializa siempre en `true` en memoria sin persistencia.
- **Pasos de reproducción:**
  1. Abrir `/artist/Mozart`, pulsar `Siguiendo` para cambiarlo, salir y volver a entrar.
  2. Muestra `24.8 M` y `RAP · HIP-HOP`, y el estado del botón vuelve a `Siguiendo`.
- **Recomendación concreta:** Mostrar `—` o géneros reales inferidos cuando no existan metadatos curados, y persistir el seguimiento de artistas por cuenta.

#### `ELEC-040` — Inconsistencia Tabla vs. Cuadrícula y fuga de ObjectURLs de audio local en `Music.tsx`
- **ID único:** `ELEC-040` *(trazabilidad: `verified_electron:ELEC-041` / `EUI-018`)*
- **Severidad:** Medio
- **Categoría:** UX inconsistente / Gestión de memoria
- **Subsistema:** `electron/src` (`moodm`)
- **Archivo(s) y líneas exactas:** `electron/src/features/moodm/Music.tsx:388, 427-445, 481` *(ref. cruzada `ELEC-023` para `inAppPlayer.ts:255`)*
- **Evidencia verificada:**
  ```tsx
  388: sourceUrl: URL.createObjectURL(file),
  427: onClick={() => { void resolveTrackAudioStream(...).then(... play(trk, [trk]) ...) }} // tabla
  481: onClick={() => setQuery(`${s.Title} ${cleanArtist}`)} // cuadrícula
  ```
- **Causa raíz:** En modo cuadrícula, hacer clic en una tarjeta solo rellena el cuadro de búsqueda en lugar de reproducir la pista; además los `blob:` URLs locales creados en `:388` nunca se revocan.
- **Pasos de reproducción:**
  1. Cambiar a vista cuadrícula en `/music` y pulsar una tarjeta, o cargar múltiples archivos locales.
  2. La tarjeta filtra la búsqueda sin reproducir y los `ObjectURL` se acumulan en memoria.
- **Recomendación concreta:** Reutilizar la función de reproducción de la vista tabla en modo cuadrícula y revocar cada `ObjectURL` al reemplazarlo o desmontar.

#### `ELEC-041` — Demo AlphaTex de `UNDERTONE Play` falla con `Error AT209` (articulación de percusión inválida)
- **ID único:** `ELEC-041` *(trazabilidad: `verified_electron:ELEC-042` / `RT-003`)*
- **Severidad:** Medio
- **Categoría:** Partituras / AlphaTab
- **Subsistema:** `electron/src` (`undertone`)
- **Archivo(s) y líneas exactas:** `electron/src/features/undertone/play/playInstruments.ts:441-453`
- **Evidencia verificada:**
  ```ts
  441: '.',
  442: '\\ts 4 4',
  446: '(0.5 2.4 2.3 1.2 0.1).4 "Am" (0.5 2.4 2.3 1.2 0.1).8 ... |',
  // líneas 446-453 colocan "Am", "F", "C", "G" inline tras la duración
  ```
  Salida verbatim capturada en `#/undertone/play` (`runtime_report.md` §5.1.2):
  ```text
  [AlphaTab][AlphaTex] Error while parsing alphaTex: There are errors in the parsed alphaTex, check the diagnostics for details
    Hint AT400(4,1)->(4,2): The dots separating score metadata, score contents and the sync points can be removed.
    Warning AT301(5,5)->(5,8): Metadata arguments should be wrapped into parenthesis.
    Error AT209(9,25)->(9,28): Unexpected percussion articulation value 'am', expected: oneOf().
    Error AT209(10,29)->(10,31): Unexpected percussion articulation value 'f', expected: oneOf().
    Error AT209(11,25)->(11,27): Unexpected percussion articulation value 'c', expected: oneOf().
    Error AT209(12,29)->(12,31): Unexpected percussion articulation value 'g', expected: oneOf().
    Error AT209(13,25)->(13,28): Unexpected percussion articulation value 'am', expected: oneOf().
    Error AT209(14,29)->(14,31): Unexpected percussion articulation value 'f', expected: oneOf().
    Error AT209(15,25)->(15,27): Unexpected percussion articulation value 'c', expected: oneOf().
    Error AT209(16,29)->(16,31): Unexpected percussion articulation value 'g', expected: oneOf().
  ```
- **Causa raíz:** AlphaTab `1.9.0` requiere sintaxis `{ch "Am"}` para anotaciones de acorde; colocar cadenas entrecomilladas justo después de la duración del grupo de notas hace que el parser las interprete como valores inválidos de articulación de percusión.
- **Pasos de reproducción:**
  1. Abrir `#/undertone/play` con el ejercicio demo de guitarra acústica activo.
  2. La consola registra los 8 errores `AT209` más `AT301` y `AT400`.
- **Recomendación concreta:** Sustituir `"Am"`, `"F"`, `"C"`, `"G"` por `{ch "Am"}`, `{ch "F"}`, `{ch "C"}`, `{ch "G"}`, encerrar `\ts (4 4)` entre paréntesis (`AT301`) y ajustar los separadores `.` (`AT400`).

#### `ELEC-042` — `UndertonePage` lanza `TypeError` no controlado en `.bpm` al cargar análisis cacheados con esquema incompleto
- **ID único:** `ELEC-042` *(trazabilidad: `verified_electron:ELEC-043` / `RT-004`)*
- **Severidad:** Medio
- **Categoría:** Estabilidad / Validación de esquema
- **Subsistema:** `electron/src` (`undertone`)
- **Archivo(s) y líneas exactas:** `electron/src/features/undertone/UndertonePage.tsx:224, 536-542, 939-946, 1293-1297`
- **Evidencia verificada:**
  ```tsx
  224: const effBpm = analysis.overrides?.bpm || analysis.rhythm.bpm;
  ...
  536: if (cached?.analysis) {
  537:   const parsed = cached.analysis as unknown as UndertoneAnalysis;
  538:   setRawAnalysis({ ...parsed, ... });
  ```
  Error capturado en `#/undertone` y `#/undertone/play` (`runtime_report.md` §5.1.3):
  ```text
  TypeError: Cannot read properties of undefined (reading 'bpm')
      at l4 (http://127.0.0.1:58702/assets/index-RBpE7uzE.js:147:42311)
  ```
- **Causa raíz:** `UndertonePage` realiza un cast directo `as unknown as UndertoneAnalysis` sobre `cached.analysis` (en `inspectTrackInfo`, selector local `:944` y comparador `:1295`) sin comprobar que existan los subobjetos v2 (`rhythm`, `theory`, `audio`, `production`), derribando la vista al evaluar `analysis.rhythm.bpm`.
- **Pasos de reproducción:**
  1. Pulsar `Pista actual` en `#/undertone` o cargar una entrada en `undertone_analyses` con `analysis_json` parcial o legado.
  2. Se lanza `TypeError: Cannot read properties of undefined (reading 'bpm')`.
- **Recomendación concreta:** Validar y normalizar `cached.analysis` fusionándolo con `createMetadataPendingAnalysis(...)` antes de invocar `setRawAnalysis` o `setCompareTarget`.

#### `ELEC-043` — Suite `vitest` con 1 fallo determinista (`15.0.3` vs `15.0.4`), test flaky de 25k filas, 3 errores de teardown, alias `next/*` rotos y rutas hardcoded en `repack-asar.cjs`
- **ID único:** `ELEC-043` *(trazabilidad: `verified_electron:ELEC-044` / `EENG-023` + `worker_static_checks`)*
- **Severidad:** Bajo
- **Categoría:** Calidad / Pruebas / Build
- **Subsistema:** `electron/main` + `electron/build`
- **Archivo(s) y líneas exactas:**
  - `electron/electron/moodm-lyrics.test.ts:50-52`
  - `electron/electron/moodm-lyrics.ts:67`
  - `electron/electron/moodm-agent.test.ts:60`
  - `electron/src/features/player/engine/playerStateMachine.test.ts`
  - `electron/vite.config.ts:52-54`
  - `electron/scripts/repack-asar.cjs:11-14`
- **Evidencia verificada:**
  - `npx vitest run --reporter=verbose` → **97 passed, 1 failed (98 files)**; **456 passed, 1 failed (457 tests)**; **3 Unhandled Errors** (`EnvironmentTeardownError: Closing rpc while "onUserConsoleLog" was pending` desde `playerStateMachine.test.ts`) + **224 warnings `act(...)`**.
  - `moodm-lyrics.ts:67`: `const fallback = process.env.npm_package_version || '15.0.3';` resuelve a `15.0.4` desde `package.json`, fallando `expect.stringMatching(/^Moodm\/15\.0\.3/)` en `moodm-lyrics.test.ts:51`.
  - `moodm-agent.test.ts:60`: excedió `5000 ms` bajo ejecución concurrente previa por falta de timeout explícito.
  - `vite.config.ts:52-54`: alias a `./src/lib/navigation.tsx` y `./src/components/ui/AppImage.tsx` inexistentes.
  - `repack-asar.cjs:11-14`: rutas absolutas locales `C:\Users\urite\...` y `moodm-v15.0.2-win-unpacked`.
- **Causa raíz:** Falta de sincronización automática de versión en `moodm-lyrics.test.ts`, logs asíncronos no esperados al desmontar `playerStateMachine.test.ts`, timeout por defecto ajustado en test SQLite de 25k filas y restos de configuración de migración/máquina local.
- **Pasos de reproducción:**
  1. Ejecutar `npx vitest run` dentro de `electron/`.
  2. Falla `moodm-lyrics.test.ts:50-51` y se registran 3 `EnvironmentTeardownError`.
- **Recomendación concreta:** Leer dinámicamente la versión desde `package.json` en `moodm-lyrics.test.ts`, ampliar el timeout de `moodm-agent.test.ts:60`, esperar o silenciar promesas pendientes al cerrar `playerStateMachine.test.ts`, limpiar alias `next/*` y usar `process.env.LOCALAPPDATA` en `repack-asar.cjs`.

#### `ELEC-044` — Canales y listeners IPC muertos expuestos en `preload.ts` sin emisores activos en proceso principal
- **ID único:** `ELEC-044` *(trazabilidad: `verified_electron:ELEC-045` / `EENG-024`)*
- **Severidad:** Bajo
- **Categoría:** IPC / Mantenimiento
- **Subsistema:** `electron/main`
- **Archivo(s) y líneas exactas:**
  - `electron/electron/preload.ts:447-467, 527-532, 585-591`
  - `electron/electron/main.ts:1914-1919`
  - `electron/electron/overlay.ts`
  - `electron/electron/bundle-manager.ts`
- **Evidencia verificada:**
  `bundle:available`, `bundle:download-progress`, `bundle:ready`, `overlay:settings-changed` y `overlay:toggle-mode` están expuestos en `preload.ts`, pero nunca se emiten desde `main.ts` ni `overlay.ts` (`bundle-manager.ts` fue reemplazado por stubs en `main.ts:1915-1919`). *(Los canales `touchbar:*` se documentan en `ELEC-004`.)*
- **Causa raíz:** Superficie IPC de `preload.ts` conservada tras desactivar `bundle-manager` y simplificar eventos de `overlay`.
- **Pasos de reproducción:**
  1. Suscribirse desde renderer a `onBundleAvailable`, `onOverlaySettingsChanged` u `onOverlayToggleMode`.
  2. Los callbacks jamás se invocan.
- **Recomendación concreta:** Emitir `overlay:settings-changed` al guardar ajustes en `overlay.ts` y retirar los listeners muertos de `preload.ts` y sus tipos.

#### `ELEC-045` — `useDisableButtonFocus` destruye navegación por teclado en `#/overlay` y `#/nova`
- **ID único:** `ELEC-045` *(trazabilidad: `verified_electron:ELEC-046` / `EUI-019`)*
- **Severidad:** Bajo
- **Categoría:** Accesibilidad (a11y)
- **Subsistema:** `electron/src` (`navigation`, `overlay`, `nova`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/navigation/hooks/useDisableButtonFocus.ts:9-19`
  - `electron/src/features/overlay/ui/OverlayPlayer.tsx:25`
  - `electron/src/features/nova/NovaWidget.tsx:130`
- **Evidencia verificada:**
  `useDisableButtonFocus` invoca `blur()` en cada evento `focusin` cuyo destino sea `<button>` o `[role="button"]`.
- **Causa raíz:** Para suprimir el contorno visual tras clics de ratón, se bloqueó el foco completo incluso en navegación por teclado.
- **Pasos de reproducción:**
  1. Pulsar `Tab` dentro de `#/overlay` o `#/nova`.
  2. El foco se pierde inmediatamente en cada botón.
- **Recomendación concreta:** Eliminar `useDisableButtonFocus` y estilizar `:focus-visible` en CSS.

#### `ELEC-046` — `WindowControls` con contraste fijo `text-white/70` invisible en tema claro y variables muertas
- **ID único:** `ELEC-046` *(trazabilidad: `verified_electron:ELEC-047` / `EUI-020`)*
- **Severidad:** Bajo
- **Categoría:** Tema visual / Contraste
- **Subsistema:** `electron/src` (`navigation`)
- **Archivo(s) y líneas exactas:** `electron/src/features/navigation/ui/WindowControls.tsx:59-62, 78-115`
- **Evidencia verificada:**
  Calcula `isDarkMode` (`:59`) e `isGlass` (`:62`) sin utilizarlas y fija `text-white/70` en los 3 botones (`:81, 91, 112`).
- **Causa raíz:** Clases Tailwind fijas en lugar de tokens adaptados al tema activo.
- **Pasos de reproducción:**
  1. Renderizar `WindowControls` sobre fondo claro.
  2. Los iconos blancos pierden contraste contra el fondo.
- **Recomendación concreta:** Aplicar tokens semánticos dependientes de `isDarkMode` y eliminar las variables no utilizadas.

#### `ELEC-047` — `StatusDot` en `ConnectivityWall` retorna siempre `null`
- **ID único:** `ELEC-047` *(trazabilidad: `verified_electron:ELEC-048` / `EUI-021`)*
- **Severidad:** Bajo
- **Categoría:** UI incompleta / Diagnóstico visual
- **Subsistema:** `electron/src` (`connectivity`)
- **Archivo(s) y líneas exactas:** `electron/src/features/connectivity/ui/ConnectivityWall.tsx:14-22`
- **Evidencia verificada:**
  `StatusDot` calcula `const color = ...` y retorna `null` en la línea `21`.
- **Causa raíz:** Componente truncado tras calcular el color de estado.
- **Pasos de reproducción:**
  1. Desplegar el detalle de comprobaciones diagnósticas en `ConnectivityWall`.
  2. No aparece ningún indicador visual junto a cada check.
- **Recomendación concreta:** Retornar `<span className={`inline-block h-2 w-2 rounded-full ${color}`} aria-hidden="true" />`.

#### `ELEC-048` — Fuga de temporizador `freeScrollTimeoutRef` y cierre obsoleto en `Lyrics`
- **ID único:** `ELEC-048` *(trazabilidad: `verified_electron:ELEC-049` / `EUI-022`)*
- **Severidad:** Bajo
- **Categoría:** Ciclo de vida / Fuga de timer
- **Subsistema:** `electron/src` (`moodm`)
- **Archivo(s) y líneas exactas:** `electron/src/features/moodm/pages.tsx:1023-1034`
- **Evidencia verificada:**
  El `setTimeout` de `4000 ms` no se limpia en desmontaje ni al cambiar de pista y captura `active[0]` del momento del scroll manual.
- **Causa raíz:** Ausencia de cleanup del timer en `useEffect` y lectura directa de closure en el callback diferido.
- **Pasos de reproducción:**
  1. Hacer scroll manual en `/lyrics` y salir de la vista antes de 4 segundos.
  2. El temporizador se dispara tras desmontar o centra una referencia de pista previa.
- **Recomendación concreta:** Limpiar `freeScrollTimeoutRef` en `useEffect` al desmontar/cambiar de canción y leer el elemento activo vía `useRef`.

#### `ELEC-049` — Popovers sin cierre con `Escape`/clic exterior y tarjetas Moodm DJ sin acción en `/explore`
- **ID único:** `ELEC-049` *(trazabilidad: `verified_electron:ELEC-050` / `EUI-023`)*
- **Severidad:** Bajo
- **Categoría:** Interacción / Controles faltantes
- **Subsistema:** `electron/src` (`moodm`, `nova`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/moodm/pages.tsx:950, 1743, 3752-3771`
  - `electron/src/features/nova/NovaWidget.tsx:652, 665`
  - `electron/src/features/moodm/ArtistHistory.tsx:1361-1382`
- **Evidencia verificada:**
  Las tarjetas `currentDjSession.tracks` en `/explore` (`pages.tsx:3752-3771`) son `<div>` estáticos sin `onClick` ni botón de reproducir; los menús en `pages.tsx:1743` (`playlistMenuOpen`), `NovaWidget.tsx:665` (`lyricsLangMenuOpen`) y `ArtistHistory.tsx:1370` (`menuOpen`) no escuchan `Escape` ni clics fuera del popover.
- **Causa raíz:** Popovers implementados con estado booleano local sin listeners globales de cierre y tarjetas DJ meramente informativas.
- **Pasos de reproducción:**
  1. Hacer clic en una tarjeta generada por Moodm DJ en `#/explore`, o abrir el menú de idioma en Nova y pulsar `Escape`.
  2. La tarjeta no reproduce la canción y el menú no se cierra.
- **Recomendación concreta:** Añadir botones de reproducción/cola a las tarjetas DJ y manejadores de `Escape`/`mousedown` exterior a los popovers citados.

#### `ELEC-050` — Código UI heredado extenso desconectado del árbol activo generando deriva de funcionalidad
- **ID único:** `ELEC-050` *(trazabilidad: `verified_electron:ELEC-051` / `EUI-024`; ref. cruzada `ACC-003`)*
- **Severidad:** Bajo
- **Categoría:** Arquitectura / Código muerto
- **Subsistema:** `electron/src` (`navigation`, `settings`, `updater`, `player`, `profile`, `moodm`, `themes`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/features/navigation/ui/AppFrame.tsx` (`1,224` líneas)
  - `electron/src/features/navigation/ui/RightDrawer.tsx` (`1,157` líneas)
  - `electron/src/features/navigation/ui/Sidebar.tsx` (`238` líneas)
  - `electron/src/features/navigation/ui/PageTransition.tsx` (`36` líneas)
  - `electron/src/app/AppShell.tsx` (`40` líneas)
  - `electron/src/features/settings/ui/SettingsModal.tsx` (`399` líneas; tabs `AppearanceTab`, `CustomizationTab`, `AudioTab`, `PlaybackTab`, `StorageTab` no montados en `/settings`)
  - `electron/src/features/player/ui/MiniPlayer.tsx` (`941` líneas) y `FullscreenPlayer.tsx` (`562` líneas)
  - `electron/src/features/lyrics/ui/LyricsProviderIsland.tsx` (`448` líneas)
  - `electron/src/features/profile/ui/PersonProfilePage.tsx` (`1,217` líneas)
  - `electron/src/features/moodm/PlayableMusicSection.tsx` (`502` líneas) y `MoodmWidget.tsx` (`275` líneas)
  - `electron/src/themes/pixel/PixelPlayer.tsx` (`516` líneas; solo test en `pixelTheme.test.tsx`)
- **Evidencia verificada:** Ninguno de estos 13 archivos se monta en el árbol activo (`App.tsx` → `AuthLock.tsx` → `MoodmFrame.tsx` → `routes.tsx`). En particular, `PersonProfilePage.tsx` y `AppFrame.tsx` conservan contratos obsoletos de `moodmAccount` ya corregidos en la UI activa (`Social.tsx`, `authStore.ts`).
- **Causa raíz:** Convivencia de la antigua arquitectura Ocean UI junto al nuevo shell Moodm sin depuración tras la migración.
- **Pasos de reproducción:** Trazar el grafo de importaciones desde `electron/src/app/App.tsx`.
- **Recomendación concreta:** Migrar al árbol activo las capacidades aún útiles (`UpdateModal`, `AudioTab`, `StorageTab`) y archivar o eliminar el código heredado desconectado.

#### `ELEC-051` — `EnvironmentWarning` inalcanzable en modo navegador porque `main.tsx` instala `browserBridge` antes del montaje
- **ID único:** `ELEC-051` *(trazabilidad: `verified_electron:ELEC-052` / `RT-005`)*
- **Severidad:** Bajo
- **Categoría:** Entorno / UI muerta
- **Subsistema:** `electron/src` (`app`, `shared/api`)
- **Archivo(s) y líneas exactas:**
  - `electron/src/main.tsx:14`
  - `electron/src/shared/api/browserBridge.ts:171`
  - `electron/src/app/EnvironmentWarning.tsx:19`
- **Evidencia verificada:**
  ```tsx
  // main.tsx:14
  installBrowserBridge();
  // browserBridge.ts:171
  (window as any).oceanElectron = new Proxy(baseBridge, { ... });
  // EnvironmentWarning.tsx:19
  if (typeof window !== "undefined" && window.oceanElectron) return null;
  ```
  Verificado en runtime (`runtime_report.md` §3.1): `hasOceanElectron: true, isElectronFlag: false, envWarningVisible: false`.
- **Causa raíz:** `browserBridge` asigna `window.oceanElectron` (con `isElectron: false`) antes del render de React, haciendo que `if (window.oceanElectron) return null` oculte el aviso siempre en navegador web.
- **Pasos de reproducción:**
  1. Abrir `electron/dist/index.html` en un navegador estándar sin Electron.
  2. El banner `EnvironmentWarning` no aparece nunca.
- **Recomendación concreta:** Cambiar la guarda en `EnvironmentWarning.tsx:19` a `if (typeof window !== "undefined" && window.oceanElectron?.isElectron) return null;`.

#### `ELEC-052` — Botones duplicados para editar perfil y navegación a medallas bloqueada por el editor abierto en `Profile`
- **ID único:** `ELEC-052` *(trazabilidad: `verified_electron:ELEC-053` / `RT-006`)*
- **Severidad:** Bajo
- **Categoría:** UX / Estado local UI
- **Subsistema:** `electron/src` (`moodm`)
- **Archivo(s) y líneas exactas:** `electron/src/features/moodm/pages.tsx:3199-3209, 3280-3288, 3503-3509`
- **Evidencia verificada:**
  ```tsx
  // :3202-3205 ("Personalizar Banner e Identidad") y :3282-3285 ("Editar perfil")
  onClick={() => {
    setDraft(customization);
    setEditingProfile(true);
  }}
  // :3506 ("Ver las 16 medallas →")
  onClick={() => setTab('Medallas')} // no cierra editingProfile
  ```
- **Causa raíz:** Ambos botones invocan el mismo setter `setEditingProfile(true)` sin alternar ni desplazar el scroll, por lo que pulsar `Editar perfil` con el editor abierto es un no-op que además reinicia `draft`; y `Ver las 16 medallas →` cambia de pestaña sin cerrar el panel de edición superpuesto.
- **Pasos de reproducción:**
  1. En `#/profile`, pulsar `Personalizar Banner e Identidad`, luego `Editar perfil`, y finalmente `Ver las 16 medallas →`.
  2. `Editar perfil` no produce cambios y el editor permanece abierto sobre la vista de medallas.
- **Recomendación concreta:** Convertir `Editar perfil` en toggle (`setEditingProfile(v => !v)`) con desplazamiento al editor y cerrar `editingProfile` al cambiar de pestaña o pulsar `Ver las X medallas →`.

#### `ELEC-053` — Envío de prompt vacío en Moodm DJ (`/explore`) es no-op silencioso sin validación
- **ID único:** `ELEC-053` *(trazabilidad: `verified_electron:ELEC-054` / `RT-007`)*
- **Severidad:** Bajo
- **Categoría:** Validación UI / Interacción
- **Subsistema:** `electron/src` (`moodm`)
- **Archivo(s) y líneas exactas:** `electron/src/features/moodm/pages.tsx:3714-3743`
- **Evidencia verificada:**
  ```tsx
  3714: <form onSubmit={(e) => { e.preventDefault(); setSubmittedDjPrompt(djPrompt); }} ...>
  ```
- **Causa raíz:** El formulario no comprueba `!djPrompt.trim()` ni muestra retroalimentación cuando el campo está vacío; si se borra el texto y se pulsa `Generar sesión con Moodm DJ`, la interfaz no cambia ni informa error.
- **Pasos de reproducción:**
  1. Abrir `#/explore`, vaciar el input de Moodm DJ y pulsar `Generar sesión con Moodm DJ`.
  2. No ocurre ningún cambio visible ni mensaje de validación.
- **Recomendación concreta:** Validar `djPrompt.trim()` antes de enviar, deshabilitar el botón cuando esté vacío o mostrar un aviso inline.

#### `ELEC-054` — `electron/electron/nova.test.ts` escribe `electron/nova-settings.json` en el CWD del repositorio durante `vitest`
- **ID único:** `ELEC-054` *(trazabilidad: `verified_electron:ELEC-055` / `RT-008`)*
- **Severidad:** Bajo
- **Categoría:** Higiene de Pruebas / Aislamiento
- **Subsistema:** `electron/main` (`tests`)
- **Archivo(s) y líneas exactas:**
  - `electron/electron/nova.test.ts:50, 84, 88, 93`
  - `electron/electron/nova.ts:115-117, 146-152`
- **Evidencia verificada:**
  ```ts
  // nova.test.ts:50
  app: { getPath: () => "", getAppPath: () => "" },
  // nova.ts:116
  return path.join(app.getPath("userData"), "nova-settings.json");
  ```
- **Causa raíz:** Al devolver `""` desde el mock `app.getPath("userData")`, `NovaManager.savePersistedSettings()` escribe `nova-settings.json` directamente en la raíz del proyecto `electron/` cada vez que se ejecuta `vitest`, alterando su marca de tiempo dentro del repositorio.
- **Pasos de reproducción:**
  1. Ejecutar `npx vitest run electron/nova.test.ts` dentro de `electron/`.
  2. Se sobrescribe `electron/nova-settings.json` en el árbol de trabajo.
- **Recomendación concreta:** Usar un directorio temporal con `fs.mkdtempSync(path.join(os.tmpdir(), ...))` en el mock `app.getPath` de `nova.test.ts` y limpiarlo en `afterEach`.

---

### 6.2 Subsistema `windows/` (`WIN-001` .. `WIN-025` — 25 únicos: 3 Crítico, 13 Alto, 7 Medio, 2 Bajo)

#### `WIN-001` — Respuestas `"ok"` / `"unavailable"` de `Moodm.Agent` rompen el parseo JSON en Electron por salto de línea CRLF
- **ID único:** `WIN-001`
- **Severidad:** Crítico
- **Categoría:** Integración / Contrato IPC
- **Subsistema:** `windows` *(cruce con `electron/main`)*
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.Agent/Program.cs:54, 59, 90-91`
  - `electron/electron/moodm-agent.ts:400-401, 611-613`
- **Evidencia verificada:**
  ```csharp
  // windows/Moodm.Agent/Program.cs:54, 59, 90-91
  using var reader = new StreamReader(pipe, leaveOpen: true); using var writer = new StreamWriter(pipe, leaveOpen: true) { AutoFlush = true };
  ...
  await writer.WriteLineAsync((await response.Task.WaitAsync(timeout.Token)).AsMemory(), timeout.Token);
  ...
  else if (request.Command.StartsWith("media:", StringComparison.Ordinal))
  { request.Response?.TrySetResult(await watcher.ControlAsync(request.Command[6..]) ? "ok" : "unavailable"); Signal(); continue; }
  ```
  ```ts
  // electron/electron/moodm-agent.ts:400-401, 611-613
  const end = data.indexOf("\n");
  if (end >= 0) { socket.end(); resolve(data.slice(0, end)); }
  ...
  const response = await query(command);
  if (["ok", "unavailable"].includes(response)) return response;
  const parsed = JSON.parse(response);
  ```
- **Causa raíz:** En Windows, `StreamWriter` utiliza `Environment.NewLine` (`"\r\n"`). `Moodm.Agent` responde texto plano `"ok"` o `"unavailable"` terminado en `"\r\n"`. El cliente de Electron corta exclusivamente en `"\n"`, dejando `"ok\r"` o `"unavailable\r"`, lo que falla la comparación `["ok", "unavailable"].includes(response)` y provoca `SyntaxError` en `JSON.parse("ok\r")`.
- **Pasos de reproducción:**
  1. Iniciar `Moodm.Agent.exe` y conectar desde Electron.
  2. Ejecutar `moodmAgent("media:toggle")`, `media:next` o `media:previous`.
  3. El pipe devuelve `"ok\r\n"`; `queryPipe` resuelve `"ok\r"` y `JSON.parse` lanza `Unexpected token 'o', "ok\r" is not valid JSON`.
- **Recomendación concreta:** Unificar el protocolo IPC del pipe a JSON en todas las respuestas (`{"ok":true}` / `{"ok":false}`), configurar `writer.NewLine = "\n"` en `Moodm.Agent/Program.cs` y aplicar `.trim()` en el lector del cliente.

#### `WIN-002` — Controles de reproducción y `seek:` en `LyricsViews.cs` (y `seek:` en Electron) envían comandos rotos o inexistentes en `Moodm.Agent`
- **ID único:** `WIN-002`
- **Severidad:** Crítico
- **Categoría:** UI / Contrato IPC / GSMTC
- **Subsistema:** `windows` *(cruce con `electron/`)*
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.App/LyricsViews.cs:319-322, 388-390`
  - `windows/Moodm.Agent/Program.cs:90-100`
  - `windows/Moodm.Agent/MediaWatcher.cs:21-30`
  - `electron/src/features/moodm/pages.tsx:999`
  - `electron/electron/moodm-agent.ts:583-589`
- **Evidencia verificada:**
  ```csharp
  // windows/Moodm.App/LyricsViews.cs:319-322, 388-390
  linePanel.Tapped += (_, _) => {
      _ = Command("seek:" + line.StartMs);
      ShowNotice("Saltando a " + TimeSpan.FromMilliseconds(line.StartMs).ToString(@"mm\:ss"));
  };
  ...
  Btn(new FontIcon { Glyph = "\uE892", FontSize = 12 }, () => _ = Command("prev")),
  Btn(new FontIcon { Glyph = snapshot?.Playback == "Playing" ? "\uE769" : "\uE768", FontSize = 13 }, () => _ = Command("toggle")),
  Btn(new FontIcon { Glyph = "\uE893", FontSize = 12 }, () => _ = Command("next")),
  ```
  ```csharp
  // windows/Moodm.Agent/MediaWatcher.cs:24-29
  return action switch {
      "toggle" => await selected.TryTogglePlayPauseAsync(),
      "next" => await selected.TrySkipNextAsync(),
      "previous" => await selected.TrySkipPreviousAsync(),
      _ => false
  };
  ```
- **Causa raíz:** `LyricsViews.cs` invoca `Command("prev")`, `Command("toggle")` y `Command("next")` sin el prefijo `"media:"` (y usando `"prev"` en lugar de `"previous"`), además de `"seek:" + line.StartMs`. En `Moodm.Agent/Program.cs:90-100`, ninguno coincide con comandos soportados y caen en `{"error":"Unknown command"}`. Además, `MediaWatcher.ControlAsync` no implementa `TryChangePlaybackPositionAsync` para `seek:<ms>`, y en Electron `pages.tsx:999` también envía `seek:${startMs}` que es rechazado por la whitelist de `moodm-agent.ts:583-589`.
- **Pasos de reproducción:**
  1. Abrir la vista `Letras` en `Moodm.App` durante una reproducción activa.
  2. Pulsar Anterior, Reproducir/Pausar o Siguiente, o tocar una línea de letra para hacer seek (o tocar una línea en `pages.tsx:999` con fuente SMTC).
  3. El agente devuelve `{"error":"Unknown command"}` o Electron rechaza el comando; en `LyricsViews` solo aparece el aviso engañoso `"Saltando a mm:ss"`.
- **Recomendación concreta:** Corregir en `LyricsViews.cs` a `media:previous`, `media:toggle`, `media:next`; implementar `seek:<ms>` en `Program.cs` y `MediaWatcher.ControlAsync` vía `selected.TryChangePlaybackPositionAsync(ms * 10_000)` (unidades de 100 ns en WinRT GSMTC) y habilitar `seek:` en `moodm-agent.ts`.

#### `WIN-003` — Doble inversión de favoritos entre Electron y `Moodm.Agent` por diseño de toggle no idempotente y falta de transacción en SQLite
- **ID único:** `WIN-003`
- **Severidad:** Crítico
- **Categoría:** Persistencia / Sincronización
- **Subsistema:** `windows` *(cruce con `electron/main`)*
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.Data/ListeningRepository.cs:111-116`
  - `windows/Moodm.Agent/Program.cs:89`
  - `electron/electron/moodm-agent.ts:170-191, 354-389, 601-608`
- **Evidencia verificada:**
  ```csharp
  // windows/Moodm.Data/ListeningRepository.cs:111-116
  public void ToggleFavorite(string trackId)
  {
      var favorites = (JsonSerializer.Deserialize<string[]>(GetSetting("favorites") ?? "[]") ?? []).ToHashSet(StringComparer.Ordinal);
      if (!favorites.Remove(trackId)) favorites.Add(trackId);
      SetSetting("favorites", JsonSerializer.Serialize(favorites));
  }
  ```
  ```ts
  // electron/electron/moodm-agent.ts:601-608
  if (command.startsWith("favorite:")) {
    const trackId = command.slice(9).trim();
    updateLocalFavorite(trackId);
    try {
      await query(command);
    } catch {}
    return { status: "ok", Tracking: true };
  }
  ```
- **Causa raíz:** `Moodm.Agent` solo expone `favorite:<trackId>` como toggle ciego y `ToggleFavorite` lee y escribe en dos conexiones SQLite separadas sin transacción `BEGIN IMMEDIATE`. Electron ejecuta `updateLocalFavorite(trackId)` directamente en `moodm.db` y `favorites.json`, y acto seguido envía `favorite:<trackId>` al agente, que invierte el estado por segunda vez en `moodm.db`. Como `readFavorites` (`moodm-agent.ts:185`) hace unión `Set` entre `moodm.db` y `favorites.json`, eliminar un favorito desde Electron lo reinserta al instante en `moodm.db` y reaparece en la biblioteca. En perfiles no propietarios, además, `query` muta `WindowsMvp\moodm.db` en lugar del SQLite del perfil.
- **Pasos de reproducción:**
  1. Tener una canción marcada como favorita con `Moodm.Agent` activo.
  2. Quitar el favorito desde Electron (`favorite:<trackId>`).
  3. Electron lo borra de `moodm.db` y `favorites.json`; `query("favorite:<trackId>")` invoca `ToggleFavorite` y lo vuelve a añadir en `moodm.db`.
- **Recomendación concreta:** Implementar comandos idempotentes `favorite:add:<trackId>` y `favorite:remove:<trackId>`, envolver `ToggleFavorite` en una única conexión con transacción `BEGIN IMMEDIATE`, y evitar mutaciones concurrentes de `moodm.db` fuera del agente.

#### `WIN-004` — Desreferencias nulas y `COMException` sin capturar en `MediaWatcher` rompen la detección de sesiones GSMTC
- **ID único:** `WIN-004`
- **Severidad:** Alto
- **Categoría:** Interop / GSMTC
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:** `windows/Moodm.Agent/MediaWatcher.cs:31-35, 45-53, 60-76, 116, 120-126`
- **Evidencia verificada:**
  ```csharp
  manager = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
  manager.SessionsChanged += SessionsChanged; manager.CurrentSessionChanged += CurrentChanged;
  ...
  var playing = available.Where(s => s.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing).ToArray();
  ...
  var media = await selected.TryGetMediaPropertiesAsync();
  var info = selected.GetPlaybackInfo(); var timeline = selected.GetTimelineProperties();
  ...
  var sample = new MediaSample(selected.SourceAppUserModelId, logicalSessionKey, media.Title, media.Artist, media.AlbumTitle, state, ...);
  ```
- **Causa raíz:** `RequestAsync()`, `TryGetMediaPropertiesAsync()`, `GetPlaybackInfo()` y `GetTimelineProperties()` pueden retornar `null` o lanzar `COMException` (`RPC_E_DISCONNECTED` / `E_FAIL`) cuando la app multimedia se cierra entre `GetSessions()` y la lectura. `media.Title`, `media.Artist`, `media.AlbumTitle` y `selected.SourceAppUserModelId` carecen de guardas ante `null`, causando `NullReferenceException` aguas abajo; asimismo, `Unsubscribe()` (`:46, 125`) lanza `COMException` al desuscribirse de un objeto COM muerto e interrumpe la limpieza del resto de sesiones.
- **Pasos de reproducción:**
  1. Reproducir audio en Chrome/Edge o Spotify y cerrar abruptamente el reproductor mientras `ReadAsync()` está en curso.
  2. `Program.cs:103-107` captura la excepción como `OBSERVATION_ERROR` y cierra la sesión activa con `ReadError`.
- **Recomendación concreta:** Validar `null` tras cada llamada WinRT, proteger las consultas por sesión y `Unsubscribe` con `try/catch (COMException)`, y normalizar cadenas con `?? ""`.

#### `WIN-005` — Timeout de 3 s en `ReadAsync()` deja la llamada WinRT colgada y viola la serialización de `MediaWatcher`
- **ID único:** `WIN-005`
- **Severidad:** Alto
- **Categoría:** Lógica de seguimiento / Concurrencia
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.Agent/Program.cs:75-77, 103-108`
  - `windows/Moodm.Agent/MediaWatcher.cs:41-117`
- **Evidencia verificada:**
  ```csharp
  // Program.cs:75-77, 103-108
  var sample = await watcher.ReadAsync().WaitAsync(TimeSpan.FromSeconds(3));
  observed = sample;
  repository.Save(tracker.Observe(sample, DateTimeOffset.UtcNow, MediaWatcher.ClockMs));
  ...
  catch (Exception ex)
  {
      Log("OBSERVATION_ERROR", ex); status = "Error de lectura; revisa el registro de diagnóstico";
      repository.Save(tracker.Observe(null, DateTimeOffset.UtcNow, MediaWatcher.ClockMs, "ReadError"));
  }
  ```
- **Causa raíz:** `.WaitAsync(TimeSpan.FromSeconds(3))` abandona la `Task` de `ReadAsync()` sin cancelarla (`IAsyncOperation` ni siquiera recibe `CancellationToken`). Si una lectura WinRT o de thumbnail tarda más de `3 s`, `Program.cs` cierra la sesión como `"ReadError"` y, un segundo después en el siguiente tick `"observe"`, lanza una segunda `ReadAsync()` en paralelo mutando `sessions`, `selected`, `artworkKey`, `artworkPath` y `nextArtworkRead` sin sincronización.
- **Pasos de reproducción:**
  1. Reproducir desde una fuente o thumbnail lento (> 3 s).
  2. La sesión se parte en `"ReadError"` y la siguiente iteración ejecuta `ReadAsync()` concurrentemente sobre diccionarios no thread-safe.
- **Recomendación concreta:** Pasar `CancellationToken` (`AsTask(ct)`) a las operaciones WinRT, serializar `ReadAsync` mediante `SemaphoreSlim(1, 1)` y evitar cerrar la sesión por un único retraso en `Thumbnail`.

#### `WIN-006` — Desfase en el cálculo de `ClockMs` al leer carátulas sobreestima el tiempo de escucha en `PlaybackTracker`
- **ID único:** `WIN-006`
- **Severidad:** Alto
- **Categoría:** Lógica de seguimiento
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.Agent/MediaWatcher.cs:77-115`
  - `windows/Moodm.Agent/Program.cs:75-77`
  - `windows/Moodm.Core/PlaybackTracker.cs:17-19, 76`
- **Evidencia verificada:**
  ```csharp
  // MediaWatcher.cs:77, 95-106
  var sample = new MediaSample(..., DateTimeOffset.UtcNow, ClockMs);
  ...
  using var stream = await media.Thumbnail.OpenReadAsync();
  ...
  if (!File.Exists(path)) await File.WriteAllBytesAsync(path, bytes);
  // Program.cs:77
  repository.Save(tracker.Observe(sample, DateTimeOffset.UtcNow, MediaWatcher.ClockMs));
  ```
- **Causa raíz:** `sample.ClockMs` (guardado como `previous.ClockMs`) se captura en `MediaWatcher.cs:77` antes de leer y escribir la carátula en disco, mientras que `Program.cs:77` pasa un `MediaWatcher.ClockMs` posterior al retorno de `ReadAsync()`. En el siguiente tick, `clockMs - previous.ClockMs` suma la latencia completa de E/S de la carátula por duplicado (o provoca falsos `OBSERVATION_GAP` si supera `5000 ms`).
- **Pasos de reproducción:**
  1. Iniciar una canción cuya descarga y escritura de carátula tarde `800 ms`.
  2. En el tick siguiente (`+1000 ms`), `PlaybackTracker` calcula `1800 ms` de escucha en lugar de `1000 ms`.
- **Recomendación concreta:** Capturar y reutilizar el mismo `ClockMs` tras finalizar las lecturas WinRT/E/S tanto para `sample` como para `tracker.Observe(...)`.

#### `WIN-007` — `NamedPipeServerStream` de instancia única y llamadas sin lock en `MainWindow` provocan contención y reinicios espurios del agente
- **ID único:** `WIN-007`
- **Severidad:** Alto
- **Categoría:** IPC / Named Pipe / Concurrencia
- **Subsistema:** `windows` *(cruce con `electron/main`)*
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.Agent/Program.cs:51-59`
  - `windows/Moodm.App/MainWindow.xaml.cs:118-120, 202-206, 243-247`
  - `windows/Moodm.App/SettingsV2.cs:80`
  - `electron/electron/moodm-agent.ts:636-649`
- **Evidencia verificada:**
  ```csharp
  // Moodm.Agent/Program.cs:51-52
  await using var pipe = new NamedPipeServerStream(pipeName, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
  // MainWindow.xaml.cs:118-120, 202-206
  private async Task Refresh() { if (!await gate.WaitAsync(0)) return; ... }
  private async Task Command(string command)
  {
      try { await Query(command); signature = ""; await Refresh(); ... }
      catch { ShowNotice("No se pudo completar la acción. Comprueba el detector."); }
  }
  ```
- **Causa raíz:** El servidor pipe se instancia con `maxNumberOfServerInstances = 1` y procesa un cliente a la vez; mientras serializa `library` o atiende a un cliente, cualquier conexión simultánea recibe `ENOENT`. En `Moodm.App`, `Refresh()` usa `gate` pero `Command()`, `Export()` y `Query("stop")` no lo adquieren, compitiendo con el tick de 1 s; en Electron (`moodm-agent.ts:636-649`), un `ENOENT` marca `started = false` e intenta relanzar otro `Moodm.Agent.exe`.
- **Pasos de reproducción:**
  1. Mantener `Moodm.App` y Electron activos, o pulsar un comando en `Moodm.App` mientras `Refresh()` consulta `library`.
  2. La llamada simultánea falla con error de conexión en `Moodm.App` o pasa Electron a `"Standby"`.
- **Recomendación concreta:** Usar múltiples instancias concurrentes en `NamedPipeServerStream` (por ejemplo, `4` o `NamedPipeServerStream.MaxAllowedServerInstances`) atendiendo en paralelo hacia el `Channel`, y serializar todas las llamadas `Query()` en `MainWindow.xaml.cs`.

#### `WIN-008` — Lectura sin límite de bytes en pipe (`ReadLineAsync`) y captura incompleta de excepciones en el servidor IPC
- **ID único:** `WIN-008`
- **Severidad:** Alto
- **Categoría:** IPC / Named Pipe / Seguridad
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:** `windows/Moodm.Agent/Program.cs:46-64`
- **Evidencia verificada:**
  ```csharp
  var command = await reader.ReadLineAsync(timeout.Token);
  if (command is null || command.Length > 256) continue;
  ...
  catch (OperationCanceledException) { }
  catch (IOException ex) { Log("IPC_DISCONNECTED", ex); }
  ```
- **Causa raíz:** `ReadLineAsync` acumula caracteres en RAM sin límite antes de validar `command.Length > 256`, permitiendo agotamiento de memoria o bloqueo del único slot del pipe durante `25 s` enviando bytes sin `\n`. Además, el `try/catch` del bucle `ipc` solo captura `OperationCanceledException` e `IOException`: cualquier otra excepción (como `UnauthorizedAccessException` o `ObjectDisposedException`) mata silenciosamente la tarea `ipc` dejando el agente sin servidor IPC.
- **Pasos de reproducción:**
  1. Enviar un flujo continuo sin `\n` al named pipe o provocar una excepción distinta de `IOException` al abrir el stream.
  2. El agente crece en memoria o pierde permanentemente la escucha IPC.
- **Recomendación concreta:** Leer con un buffer acotado (por ejemplo, máximo `512` bytes buscando `\n`) y capturar `Exception ex` en el bucle `ipc` con registro en log y backoff antes de reiniciar la escucha.

#### `WIN-009` — `Moodm.SystemBridge` sin `.csproj`, fuera de `Moodm.sln`/`build.ps1` y deshabilitado en código en Electron
- **ID único:** `WIN-009` *(fusión consolidada `windows + electron/main`; absorbe el antiguo `EENG-004` de `system-bridge.ts:53`)*
- **Severidad:** Alto
- **Categoría:** Build / Arquitectura / Contrato
- **Subsistema:** `windows` + `electron/main`
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.SystemBridge/Program.cs:1-787`
  - `windows/Moodm.sln:1-91`
  - `windows/build.ps1:1-24`
  - `electron/electron/system-bridge.ts:50-63`
- **Evidencia verificada:**
  ```ts
  // electron/electron/system-bridge.ts:50-54
  export function resolveSystemBridgeExe(): string | null {
    if (process.platform !== "win32") return null;
    const appPath = typeof app?.getAppPath === "function" ? app.getAppPath() : "";
    return null;
  ```
  `windows/Moodm.SystemBridge/` contiene únicamente `Program.cs` (con referencias .NET Framework como `System.Web.Script.Serialization` y `System.Windows.Automation`) sin `.csproj`, y no figura en `windows/Moodm.sln` ni en `windows/build.ps1:17-20`.
- **Causa raíz:** Aunque existe un binario precompilado `windows/release/agent/Moodm.SystemBridge.exe`, su fuente quedó fuera de la solución y del pipeline de compilación. Al mismo tiempo, un `return null;` temprano en `electron/electron/system-bridge.ts:53` vuelve inalcanzables los candidatos de búsqueda de `Moodm.SystemBridge.exe`, haciendo que `volume:get`, `volume:set` y `nova:inspect-taskbar` fallen con `"SystemBridge unavailable"`.
- **Pasos de reproducción:**
  1. Ejecutar `dotnet build windows/Moodm.sln` o `windows/build.ps1`: `Moodm.SystemBridge.exe` nunca se compila desde código fuente.
  2. Desde Electron, invocar `nova:inspect-taskbar` o `resolveSystemBridgeExe()`: retorna siempre `null` (`"SystemBridge unavailable"`).
- **Recomendación concreta:** Crear un `.csproj` reproducible para `Moodm.SystemBridge` (migrando `JavaScriptSerializer` a `System.Text.Json`), integrarlo en `Moodm.sln` y `build.ps1`, y retirar `return null;` en `system-bridge.ts:53` (o retirar el puente si ya no se desea usar).

#### `WIN-010` — Fugas de objetos COM CoreAudio (sin `Marshal.ReleaseComObject`) y de handles de `Process` en `WasapiVolume`
- **ID único:** `WIN-010`
- **Severidad:** Alto
- **Categoría:** Audio / COM WASAPI / Fugas de memoria
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:** `windows/Moodm.SystemBridge/Program.cs:618-784` (líneas clave `624, 627, 638, 656, 687-694, 721-727, 768-770`)
- **Evidencia verificada:**
  ```csharp
  if (device.Activate(ref iidMgr, 23, IntPtr.Zero, out mgrObj) != 0 || mgrObj == null) return all;
  var mgr = (IAudioSessionManager2)mgrObj;
  IAudioSessionEnumerator enumerator;
  if (mgr.GetSessionEnumerator(out enumerator) != 0 || enumerator == null) return all;
  ...
  try { procName = Process.GetProcessById((int)pid).ProcessName; } catch { }
  ```
- **Causa raíz:** Ninguna interfaz COM de CoreAudio (`IMMDeviceEnumerator`, `IMMDevice`, `IAudioSessionManager2`, `IAudioSessionEnumerator`, `IAudioSessionControl`, `IAudioEndpointVolume`) se libera con `Marshal.ReleaseComObject`, y `Process.GetProcessById((int)pid)` abre handles nativos de proceso sin `using`.
- **Pasos de reproducción:**
  1. Invocar `volume_get` / `volume_set` de forma repetida contra `Moodm.SystemBridge.exe`.
  2. Se acumulan RCWs de sesiones de audio y handles de `Process` hasta la recolección de basura.
- **Recomendación concreta:** Envolver `Process.GetProcessById` en `using` y liberar determinísticamente todas las interfaces COM en bloques `try/finally`.

#### `WIN-011` — `WasapiVolume` altera el volumen de aplicaciones ajenas por fallback genérico e informa `"muted": true` sin mutear
- **ID único:** `WIN-011`
- **Severidad:** Alto
- **Categoría:** Audio / COM WASAPI
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:** `windows/Moodm.SystemBridge/Program.cs:588, 660-675, 749-764, 771-780`
- **Evidencia verificada:**
  ```csharp
  // Program.cs:660-664, 751-760
  if (score <= 0 && wanted.Count > 0 && state == AudioSessionState.Active)
  {
      score = 10; // Fallback active audio stream if AUMID didn't match directly
  }
  ...
  s.Volume.SetMasterVolume(level, ref ctx);
  if (level > 0.001f) s.Volume.SetMute(false, ref ctx);
  ...
  { "muted", level <= 0.001f },
  ```
- **Causa raíz:** (1) Si la aplicación solicitada (`appId`) no coincide, `FindTargetSessions` asigna `score = 10` a cualquier otra sesión `Active` (navegador, juego o videollamada) y altera su volumen. (2) El alias `ytmusic -> msedge/chrome` (`:588`) afecta todas las sesiones de navegadores. (3) `SetVolume` nunca invoca `SetMute(true, ...)` cuando `level <= 0.001f`, pero reporta `"muted": true`.
- **Pasos de reproducción:**
  1. Tener audio activo en Chrome y enviar `{"cmd":"volume_set","level":0.0,"appId":"Spotify"}`.
  2. Se baja el volumen de Chrome al `0%` y responde `"muted": true` sin mutear realmente la sesión en Windows.
- **Recomendación concreta:** Eliminar el fallback ciego `score = 10` y ejecutar `SetMute(level <= 0.001f, ref ctx)` consultando luego `GetMute` para devolver el estado real.

#### `WIN-012` — `ArtistProfileShell` sobrescribe el detalle real de artistas con un stub vacío (`Todavía no hay canciones`)
- **ID único:** `WIN-012`
- **Severidad:** Alto
- **Categoría:** UI / Funcionalidad
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.App/InsightViews.cs:157-180`
  - `windows/Moodm.App/ArtistProfileViews.cs:7-16`
- **Evidencia verificada:**
  ```csharp
  // InsightViews.cs:158
  if (detailKind == "Artistas") { ArtistProfileShell(g.Name); return; }
  // ArtistProfileViews.cs:13-15
  Page.Children.Add(Card(V(16, Txt("Canciones", 24, serif: true), Empty("Todavía no hay canciones.", "Esta sección está preparada para añadirlas."))));
  Page.Children.Add(Card(V(16, Txt("Álbumes", 24, serif: true), Empty("Todavía no hay álbumes.", "Esta sección está preparada para añadirlos."))));
  ```
- **Causa raíz:** El retorno temprano de la línea `158` intercepta el flujo de `Details()` para artistas y renderiza el stub estático de `ArtistProfileViews.cs`, convirtiendo las líneas `159-180` de `InsightViews.cs` (métricas, pestañas, álbumes y canciones del artista) en código inalcanzable.
- **Pasos de reproducción:**
  1. Ir a `Biblioteca → Artistas` en `Moodm.App` y hacer clic en cualquier artista con historial.
  2. Solo muestra `"Todavía no hay canciones"` y `"Todavía no hay álbumes"`.
- **Recomendación concreta:** Eliminar la delegación prematura a `ArtistProfileShell` y el archivo `ArtistProfileViews.cs` para restaurar la vista real en `InsightViews.cs`.

#### `WIN-013` — Vista de detalle de género (`Genre()`) ignora los géneros inferidos y muestra 0 canciones/artistas
- **ID único:** `WIN-013`
- **Severidad:** Alto
- **Categoría:** UI / Lógica analítica
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.App/InsightViews.cs:186-197`
  - `windows/Moodm.Core/LibraryAnalytics.cs:34-46`
- **Evidencia verificada:**
  ```csharp
  // InsightViews.cs:190-191
  var rows = AllRows.Where(s => selectedGenre == "Sin clasificar" ? s.Genres.Length == 0 : s.Genres.Contains(selectedGenre, StringComparer.OrdinalIgnoreCase)).ToArray();
  var allocated = LibraryAnalytics.Genres(AllRows).FirstOrDefault(g => g.Name == selectedGenre)?.ListenedMs ?? 0;
  ```
- **Causa raíz:** `LibraryAnalytics.Genres()` (usado en la línea `191` para `allocated` y en los rankings) infiere géneros con `GenreClassifier.Infer(...)` cuando `s.Genres` está vacío, mientras que `rows` en la línea `190` solo filtra por `s.Genres` explícitos. Como GSMTC rara vez entrega etiquetas de género, el detalle muestra tiempo asignado `> 0` pero `0` canciones y `0` artistas.
- **Pasos de reproducción:**
  1. Escuchar un artista clasificado por `GenreClassifier.Infer` (sin tags GSMTC) y hacer clic en su género en `Moodm.App`.
  2. El encabezado muestra tiempo acumulado, pero canciones = `0`, artistas = `0` y tablas vacías.
- **Recomendación concreta:** Extraer a `LibraryAnalytics` un método compartido `SessionsForGenre(...)` que aplique la misma regla que `Genres()` y usarlo en `InsightViews.Genre()`.

#### `WIN-014` — `ListeningRepository` carece de tolerancia a JSON corrupto, realiza commits cada segundo sin cambios, no tiene migraciones y acumula `sync_queue` sin límite
- **ID único:** `WIN-014`
- **Severidad:** Alto
- **Categoría:** Persistencia / SQLite / Rendimiento
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.Data/ListeningRepository.cs:16-39, 40-84, 102-110`
  - `windows/Moodm.Agent/Program.cs:29, 42-45, 77`
- **Evidencia verificada:**
  ```csharp
  // ListeningRepository.cs:31, 42, 71
  PRAGMA user_version=1;
  ...
  public void Save(TrackerUpdate update) { using var db = Open(); using var tx = db.BeginTransaction(); ... tx.Commit(); }
  ...
  var s = JsonSerializer.Deserialize<ListeningSession>(reader.GetString(0))!;
  // Program.cs:43, 77
  using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
  repository.Save(tracker.Observe(sample, DateTimeOffset.UtcNow, MediaWatcher.ClockMs));
  ```
- **Causa raíz:** (1) `JsonSerializer.Deserialize(...)!` sin `try/catch` bloquea el arranque del agente (`AGENT_FATAL`) ante una sola fila con JSON dañado. (2) `Program.cs:77` llama `Save()` cada segundo abriendo conexión y comiteando transacción incluso cuando no hay sesión ni eventos. (3) `PRAGMA user_version=1;` se sobrescribe sin sistema de migraciones e `INSERT INTO listening_sessions VALUES (...)` es posicional. (4) `sync_queue` recibe filas sin ningún consumidor ni política de purga.
- **Pasos de reproducción:**
  1. Dejar `Moodm.Agent` activo en reposo y observar transacciones SQLite cada segundo, o insertar un `payload` truncado con `ended_at IS NULL`.
  2. El agente hace commits vacíos cada `1 s` o falla al arrancar con código de salida `1`.
- **Recomendación concreta:** Cortocircuitar `Save()` sin cambios, reducir escrituras de sesión activa, proteger deserialización con `try/catch (JsonException)`, leer `PRAGMA user_version` para migraciones y definir consumidor/purga de `sync_queue`.

#### `WIN-015` — Condiciones de carrera en `VisualizerAudio` (`OnData` vs `Dispose`) y suposición insegura de formato PCM 32-bit float
- **ID único:** `WIN-015`
- **Severidad:** Alto
- **Categoría:** Audio / Concurrencia / Estabilidad
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:** `windows/Moodm.App/VisualizerAudio.cs:14, 16-55`
- **Evidencia verificada:**
  ```csharp
  private void OnData(object? sender, WaveInEventArgs e)
  {
      var format = capture!.WaveFormat;
      for (int offset = 0; offset + format.BlockAlign <= e.BytesRecorded; offset += format.BlockAlign) {
          for (int channel = 0; channel < format.Channels; channel++) {
              samples[channel][count] = BitConverter.ToSingle(e.Buffer, offset + channel * 4);
          }
  ...
  public void Dispose()
  {
      if (capture is { } c) { c.StopRecording(); c.DataAvailable -= OnData; c.Dispose(); capture = null; }
      foreach (var channel in samples) Array.Clear(channel); latest = SpectrumFrame.Silence;
  }
  ```
- **Causa raíz:** `Dispose()` anula `capture = null` y limpia `samples` mientras el hilo de captura NAudio puede seguir dentro de `OnData` (`NullReferenceException` o carrera de datos). Además, `OnData` asume siempre floats de 32 bits (`channel * 4`) sin validar `WaveFormat`, `Error` se comparte entre hilos sin sincronización, y `RecordingStopped` nunca se desuscribe.
- **Pasos de reproducción:**
  1. Abrir y cerrar rápidamente `VisualizerWindow` durante reproducción, o cambiar el dispositivo de audio predeterminado a formato no float 32-bit.
  2. El hilo de captura falla al acceder a `capture!` o lee muestras corruptas.
- **Recomendación concreta:** Usar `sender as IWaveIn` con bandera `volatile` / lock ligero en `OnData`, validar `BitsPerSample == 32` y encoding IEEE float, desuscribir `RecordingStopped` y sincronizar `Error`.

#### `WIN-016` — `MoodmInstaller.cs` omite verificación SHA-256 por placeholder, habilita TLS 1.0/1.1, incluye rutas locales hardcodeadas y mata procesos sin validar ruta
- **ID único:** `WIN-016`
- **Severidad:** Alto
- **Categoría:** Seguridad / Instalador
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:** `windows/installer/MoodmInstaller.cs:46-48, 698, 709-713, 838, 907-922, 955-991`
- **Evidencia verificada:**
  ```csharp
  private const string PackageSha256 = "PACKAGE_SHA256"; // Filled by package-release.ps1
  ...
  ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)12288 | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls;
  ...
  if (PackageSha256 == null || PackageSha256.Length < 32) return true;
  ...
  @"c:\Users\urite\Documents\Codex\2026-09-23\s-yo-lo-construir-a-como\outputs\moodm\windows\Moodm-v" + Version + "-Windows.zip"
  ```
- **Causa raíz:** `CheckPackageIntegrity` retorna `true` cuando `PackageSha256.Length < 32`, permitiendo instalar cualquier ZIP sin validar hash; habilita explícitamente TLS 1.0 y 1.1; conserva rutas absolutas de desarrollo (`c:\Users\urite\...`); y `StopAllProcesses` usa `taskkill /IM` sin filtrar ruta y omite `Moodm.SystemBridge.exe`.
- **Pasos de reproducción:**
  1. Compilar `MoodmInstaller.cs` sin rellenar `PackageSha256` y colocar un archivo `Moodm-Package.zip` local.
  2. El instalador lo acepta como válido sin verificar hash ni tamaño.
- **Recomendación concreta:** Exigir un SHA-256 hexadecimal válido de 64 caracteres en `CheckPackageIntegrity`, restringir `SecurityProtocol` a TLS 1.2 y 1.3, eliminar rutas locales hardcodeadas, incluir `Moodm.SystemBridge.exe` y filtrar procesos por ruta antes de terminarlos.

#### `WIN-017` — Casos límite en `PlaybackTracker`: reinicios en pausa o pistas cortas, `OBSERVATION_GAP` en pausa y `Skipped = false` en saltos con título vacío
- **ID único:** `WIN-017`
- **Severidad:** Medio
- **Categoría:** Lógica de seguimiento
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:** `windows/Moodm.Core/PlaybackTracker.cs:18-30, 39-45, 74, 86-94`
- **Evidencia verificada:**
  ```csharp
  if (previous.State == PlaybackState.Playing && elapsed >= 0 && elapsed <= 5000)
      Current.ListenedMs += elapsed;
  else if (elapsed > 5000) Emit("OBSERVATION_GAP", utc, previous.PositionMs, "Unobserved interval excluded");
  ...
  var restart = Current is not null && previous is not null && !changed &&
      sample.PositionMs < 3000 && previous.PositionMs - sample.PositionMs > 10000 &&
      sample.State == PlaybackState.Playing;
  ```
- **Causa raíz:** (1) Rebobinar a `0:00` en estado `Paused` actualiza `previous.PositionMs = 0` antes de reanudar, impidiendo activar `restart` (al igual que pistas `< 13 s` donde el delta nunca supera `10000 ms`). (2) `OBSERVATION_GAP` se emite incluso si `previous.State == PlaybackState.Paused`. (3) Cuando GSMTC limpia momentáneamente el `Title` al saltar de pista, `Close(utc, stopReason, false)` deja `Skipped = false`.
- **Pasos de reproducción:**
  1. Escuchar una canción `60 s`, pausar, buscar a `0:00` y reanudar; o reproducir una pista de `10 s` dos veces seguidas.
  2. Se fusionan en una sola sesión en lugar de crear una nueva sesión/repetición.
- **Recomendación concreta:** Seguir el máximo `PositionEndMs` alcanzado en `Current` para detectar reinicios tras pausa y escalar el umbral en pistas `< 15 s`; emitir `OBSERVATION_GAP` solo cuando `previous.State == PlaybackState.Playing`.

#### `WIN-018` — `MediaWatcher` retrasa 1.5 s la lectura de carátula cuando llega después del título, omite portadas > 2 MB y no depura la caché en disco
- **ID único:** `WIN-018`
- **Severidad:** Medio
- **Categoría:** Interop / GSMTC / Almacenamiento
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:** `windows/Moodm.Agent/MediaWatcher.cs:87-113`
- **Evidencia verificada:**
  ```csharp
  if (ClockMs >= nextArtworkRead)
  {
      nextArtworkRead = ClockMs + 1500;
      if (media.Thumbnail is not null) { ... if (stream.Size > 0 && stream.Size <= 2_000_000) ... }
  ```
- **Causa raíz:** `nextArtworkRead = ClockMs + 1500` se actualiza antes de comprobar `media.Thumbnail is not null`, bloqueando `1.5 s` la lectura aunque el reproductor publique el thumbnail `150 ms` después del título. Además descarta imágenes `> 2 MB` y el directorio `artwork/` nunca se depura.
- **Pasos de reproducción:**
  1. Cambiar de canción en un reproductor que publique título y carátula en dos eventos `MediaPropertiesChanged` separados por `150 ms`.
  2. La UI queda sin portada hasta `1.5 s` después.
- **Recomendación concreta:** Avanzar `nextArtworkRead` únicamente tras procesar una miniatura no nula, reescalar o ampliar el límite `2 MB` y aplicar limpieza LRU en `artwork/`.

#### `WIN-019` — `GenreClassifier.Infer` clasifica erróneamente artistas con nombres cortos por subcadena bidireccional
- **ID único:** `WIN-019`
- **Severidad:** Medio
- **Categoría:** Lógica analítica / Datos
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:** `windows/Moodm.Core/LibraryAnalytics.cs:64-72`
- **Evidencia verificada:**
  ```csharp
  foreach (var (genre, artists) in ArtistTaxonomy) {
      if (artists.Any(a => art.Contains(a, StringComparison.OrdinalIgnoreCase) || a.Contains(art, StringComparison.OrdinalIgnoreCase)))
          return genre;
  }
  ```
- **Causa raíz:** La comprobación inversa `a.Contains(art)` y la falta de límites de palabra hacen que artistas cortos o parciales como `"Ice"` coincidan con `"TWICE"` (`"K-Pop"`) o `"Asia"` con `"Sia"` (`"Pop"`).
- **Pasos de reproducción:**
  1. Invocar `GenreClassifier.Infer("Ice", "Track", "Album")` o `GenreClassifier.Infer("Asia", "Heat of the Moment", "Asia")`.
  2. Devuelve géneros incorrectos (`"K-Pop"` y `"Pop"`).
- **Recomendación concreta:** Eliminar `a.Contains(art)` y usar igualdad exacta o coincidencia con límites de palabra (`\b`) para colaboraciones.

#### `WIN-020` — Fallos en letras y traducciones: pérdida de traducción al saltar de pista, LRC multi-timestamp ignorado, cachés sin límite y `Null` en campo `instrumental`
- **ID único:** `WIN-020`
- **Severidad:** Medio
- **Categoría:** Letras / Red / Memoria
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.App/LyricsViews.cs:74-77, 109-143`
  - `windows/Moodm.Core/Lyrics.cs:122, 247, 267-288, 343, 411`
- **Evidencia verificada:**
  ```csharp
  // LyricsViews.cs:111
  if (isTranslating || activeLyricsDoc.Lines.Count == 0) return;
  // Lyrics.cs:122, 343
  var lineRegex = new Regex(@"^\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\](.*)$");
  ...
  bool instrumental = el.TryGetProperty("instrumental", out var instProp) && instProp.GetBoolean();
  ```
- **Causa raíz:** (1) El flag booleano global `isTranslating` bloquea la traducción de una nueva pista si se salta mientras la anterior sigue traduciéndose. (2) `ParseLrc` solo reconoce un timestamp `[mm:ss]` por línea. (3) `instProp.GetBoolean()` lanza `InvalidOperationException` si `"instrumental": null`. (4) `memoryCache` y `translationCache` crecen sin límite ni TTL e ignoran `durationMs` en su clave.
- **Pasos de reproducción:**
  1. Activar traducción en `Letras` y saltar rápido de canción, o pasar un LRC con `[00:10.00][00:45.00]Coro`.
  2. La nueva canción queda sin traducción o el LRC conserva el segundo timestamp como texto literal.
- **Recomendación concreta:** Sustituir `isTranslating` por `CancellationTokenSource` por canción, soportar múltiples timestamps por línea en `ParseLrc`, validar `instProp.ValueKind == JsonValueKind.True` y acotar ambas cachés.

#### `WIN-021` — Bugs de flujo UI en `AccountViews.cs`, `SocialViews.cs`, estado inicial de letras y desfase en `AccountClient.cs`
- **ID único:** `WIN-021` *(actualizado con verificación de `AccountClient.cs` en `reviewer_win_acc`)*
- **Severidad:** Medio
- **Categoría:** UI / Contrato API / Funcionalidad
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.App/AccountViews.cs:123-127, 320-325`
  - `windows/Moodm.App/AccountClient.cs:24, 87-95, 117-125`
  - `windows/Moodm.App/SocialViews.cs:857`
  - `windows/Moodm.App/LyricsViews.cs:20`
  - `windows/Moodm.App/MoodmWidgetWindow.cs:345-384`
- **Evidencia verificada:**
  ```csharp
  // AccountViews.cs:125-126, 320, 325
  ShowAuth("reset_code");
  if (!string.IsNullOrEmpty(code)) message.Text = "Código generado: " + code;
  ...
  }) : AuthButton("Crear cuenta", () => ShowAuth("register")),
  account.SignedIn ? AuthButton("Cerrar sesión", async () => { ... }) : AuthButton("Crear cuenta", () => ShowAuth("register")),
  // SocialViews.cs:857
  Link((liked ? "Favorito (" : "Favorito (") + likes + ")", async () => { ... })
  // AccountClient.cs:24, 87-95, 117-125
  private const string DefaultAuthUrl = "https://auth.moodm.app";
  ```
- **Causa raíz:** (1) `ShowAuth("reset_code")` destruye el overlay actual antes de escribir sobre el antiguo `message.Text`. (2) `AccountSettings()` muestra dos botones `"Crear cuenta"` seguidos cuando `!account.SignedIn`. (3) `SocialViews.cs:857` tiene ambas ramas del ternario idénticas (`"Favorito ("`). (4) `LyricsViews.cs:20` inicializa `activeLyricsDoc` con `SampleNightsLyrics` fuera de `--preview`. (5) Verificado adicionalmente en `AccountClient.cs:24,87-95,117-125`: apunta por defecto a `https://auth.moodm.app` (sin DNS), `RequestResetAsync` aún lee `resetCode` ya eliminado en `accounts/src/recovery.ts`, y `GetRecoveryKeyAsync` lanza excepción cuando el servidor devuelve `recoveryKey: null` tras la primera consulta cifrada (`recovery.ts:130`).
- **Pasos de reproducción:**
  1. Abrir `Configuración → Cuenta` sin sesión iniciada (doble botón `"Crear cuenta"`), o invocar recuperación/clave de emergencia en `AccountClient`.
  2. La UI duplica botones y `AccountClient` apunta a un dominio sin DNS o falla ante `recoveryKey: null`.
- **Recomendación concreta:** Pasar mensajes iniciales al reconstruir vistas en `AccountViews`, eliminar el botón duplicado, distinguir visualmente `liked`, inicializar `activeLyricsDoc` vacío fuera de `--preview`, y alinear `AccountClient.cs` con `moodm-accounts` y el contrato vigente de `accounts/src/recovery.ts`.

#### `WIN-022` — Fuga de `HttpClient` en `SocialClient`, alta asignación por frame en `VisualizerWindow`/`Medal3DView` y lecturas completas de biblioteca por pipe
- **ID único:** `WIN-022`
- **Severidad:** Medio
- **Categoría:** Rendimiento / Fugas de memoria
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.App/SocialClient.cs:8-15`
  - `windows/Moodm.App/VisualizerWindow.cs:97-142`
  - `windows/Moodm.App/SocialViews.cs:224, 929-945, 987-1160`
  - `windows/Moodm.App/SettingsV2.cs:316`
  - `windows/Moodm.App/MainWindow.xaml.cs:173-177`
  - `windows/Moodm.Data/ListeningRepository.cs:102-110`
  - `windows/Moodm.Core/SocialProfile.cs:79-96`
- **Evidencia verificada:**
  `new SocialClient(account)` instancia un `new HttpClient()` nuevo en 11 llamadas (`10` en `SocialViews.cs` + `SettingsV2.cs:316`) sin `Dispose`; `VisualizerWindow.Draw()` reconstruye `RadialGradientBrush`, `PathGeometry` y ~384 `QuadraticBezierSegment` por frame a 60 FPS; `AchievementView` lanza hasta 16 `Medal3DView` simultáneos con `DispatcherTimer` cada 33 ms regenerando polígonos y brushes; y `MainWindow.xaml.cs:175` solicita `Query("library")` completo por pipe ante cada cambio de firma o navegación en `Letras`.
- **Causa raíz:** Ausencia de pooling de `HttpClient`, recreación de objetos gráficos WinUI en bucles de animación y protocolo de biblioteca sin paginación ni consultas incrementales.
- **Pasos de reproducción:**
  1. Abrir `Perfil → Medallas` junto con `VisualizerWindow` o mantener historiales grandes (`>10,000` sesiones).
  2. Se observa fuga de sockets/handlers y alta presión de GC/CPU en el hilo UI.
- **Recomendación concreta:** Compartir un `HttpClient` estático en `SocialClient`, reutilizar geometrías/brushes y pausar `Medal3DView` fuera de pantalla, e implementar consulta incremental/paginada de biblioteca por pipe.

#### `WIN-023` — Exclusión de sesión activa no actualiza totales en vivo y comando `"stop"` nunca responde al cliente
- **ID único:** `WIN-023`
- **Severidad:** Medio
- **Categoría:** Persistencia / IPC
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.Data/ListeningRepository.cs:95, 122-127`
  - `windows/Moodm.Agent/Program.cs:53, 59, 94`
  - `windows/Moodm.App/SettingsV2.cs:80`
- **Evidencia verificada:**
  ```csharp
  // ListeningRepository.cs:95, 122-126
  return new(tracking, status, playback, current, rows, time + (long)(current?.ListenedMs ?? 0), count + (current?.Qualified == true ? 1 : 0), pending, Path);
  ...
  cmd.CommandText = "UPDATE listening_sessions SET excluded=1 WHERE id=$id; DELETE FROM sync_queue WHERE id=$id AND synced_at IS NULL;";
  // Program.cs:94
  else if (request.Command == "stop") { lifetime.Cancel(); }
  ```
- **Causa raíz:** `Exclude` actualiza SQLite sin reflejar `Excluded = true` en `tracker.Current` en memoria, por lo que `Snapshot()` sigue sumando la sesión activa hasta que finalice; y `"stop"` ejecuta `lifetime.Cancel()` antes de responder por el pipe, cancelando el `timeout` enlazado a `lifetime.Token` e impidiendo enviar la respuesta al cliente (`SettingsV2.cs:80`).
- **Pasos de reproducción:**
  1. Excluir la sesión activa o pulsar `"Detener detector y cerrar Moodm"` en `Configuración → Seguimiento`.
  2. `TotalListenedMs` no descuenta la sesión activa y `"stop"` provoca excepción de socket cancelado.
- **Recomendación concreta:** Actualizar `tracker.Current.Excluded = true` al excluir la sesión activa y responder la confirmación por el pipe antes de ejecutar `lifetime.Cancel()`.

#### `WIN-024` — `TaskbarInspector.ShiftTaskbarApps` deja la barra de tareas desplazada si `SystemBridge` termina inesperadamente y puede colgar el hilo STA
- **ID único:** `WIN-024`
- **Severidad:** Bajo
- **Categoría:** Sistema / Win32 / Estabilidad
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:** `windows/Moodm.SystemBridge/Program.cs:160-237, 359-442`
- **Evidencia verificada:**
  ```csharp
  bool swpOk = SetWindowPos(taskList, IntPtr.Zero, newX, _origClientY, newW, _origHeight, 0x0004 | SWP_NOACTIVATE);
  ...
  CollectTaskbarButtons(child, walker, depth + 1, ...);
  ```
- **Causa raíz:** Las coordenadas originales (`_origClientX`, `_origWidth`) solo existen en variables estáticas en memoria; si el proceso `Moodm.SystemBridge.exe` muere forzadamente (como con `bridgeProc?.kill()` en `electron/electron/system-bridge.ts:150`), `MSTaskListWClass` queda desplazada. Además, `CollectTaskbarButtons` recorre UI Automation de forma síncrona en el mismo hilo STA que atiende comandos de volumen.
- **Pasos de reproducción:**
  1. Invocar `shift_taskbar_apps` en Windows 10 y terminar `Moodm.SystemBridge.exe` antes de `restore_taskbar_apps`.
  2. La barra de iconos de Windows permanece desplazada.
- **Recomendación concreta:** Restaurar coordenadas en `AppDomain.ProcessExit` / cierre controlado y aislar el recorrido UIA en una tarea dedicada con timeout.

#### `WIN-025` — Metadatos de versión desincronizados, capacidad `systemAIModels` innecesaria, plantilla `MainPage` muerta y brecha de pruebas
- **ID único:** `WIN-025` *(actualizado tras compilación `Debug` en `worker_static_checks` y `reviewer_win_acc`)*
- **Severidad:** Bajo
- **Categoría:** Deuda técnica / Cobertura de pruebas
- **Subsistema:** `windows`
- **Archivo(s) y líneas exactas:**
  - `windows/Moodm.App/SettingsV2.cs:57`
  - `windows/Moodm.App/Moodm.App.csproj:7`
  - `windows/installer/MoodmInstaller.cs:44`
  - `windows/Moodm.App/Package.appxmanifest:55`
  - `windows/Moodm.App/MainPage.xaml` / `MainPage.xaml.cs`
  - `windows/Moodm.Tests/LyricsTests.cs:64-67`
  - `windows/Moodm.Tests/Moodm.Tests.csproj`
- **Evidencia verificada:**
  - `SettingsV2.cs:57`: `Txt("moodm. v6.0.4", 25, serif: true)` vs `Moodm.App.csproj:7` (`<Version>7.4.0</Version>`) vs `MoodmInstaller.cs:44` (`Version = "10.5.9"`).
  - `Package.appxmanifest:55`: `<systemai:Capability Name="systemAIModels"/>` sin uso en código; `MainPage.xaml*` sin uso.
  - Pruebas actualizadas: tras la compilación `Debug` ejecutada por `worker_static_checks`, tanto `Release` (`486 ms`) como `Debug` (`494 ms`) ejecutan **`42/42` pruebas aprobadas** (reemplazando el binario previo desactualizado de `10/10` en `Debug`), manteniéndose `4` advertencias `CS8602` en `Moodm.Tests/LyricsTests.cs:64-67` y **0 pruebas** para `Moodm.Agent`, `Moodm.SystemBridge`, `Moodm.App` e `installer/`.
- **Causa raíz:** Versiones hardcoded sin fuente única, restos de plantilla WinUI y cobertura de pruebas limitada a `Moodm.Core` y `Moodm.Data`.
- **Pasos de reproducción:**
  1. Abrir `Configuración → Acerca de` en `Moodm.App` (muestra `v6.0.4`) o compilar `Moodm.sln` (4 warnings `CS8602` en `LyricsTests.cs:64-67`).
- **Recomendación concreta:** Centralizar `<Version>` en `Directory.Build.props`, leer `AssemblyInformationalVersion` en `SettingsV2.cs`, retirar `systemAIModels` y `MainPage.*`, corregir los `CS8602` con `!` en `LyricsTests.cs:64-67` y agregar pruebas de protocolo pipe para `Moodm.Agent`.

---

### 6.3 Subsistema `accounts/` (`ACC-001` .. `ACC-018` — 18 únicos: 2 Crítico, 4 Alto, 9 Medio, 3 Bajo)

#### `ACC-001` — `browserBridge.ts` ignora la cabecera `set-auth-token` exigida por `bearer({ requireSignature: true })` y rompe sesiones en modo navegador
- **ID único:** `ACC-001`
- **Severidad:** Crítico
- **Categoría:** Contrato / Autenticación
- **Subsistema:** `accounts` *(interoperabilidad con `electron/`)*
- **Archivo(s) y líneas exactas:**
  - `accounts/src/auth.ts:110`
  - `accounts/node_modules/better-auth/dist/plugins/bearer/index.mjs:33-40, 54-67`
  - `electron/src/shared/api/browserBridge.ts:74-87, 90-111, 134-147`
- **Evidencia verificada:**
  ```ts
  // accounts/src/auth.ts:110
  plugins: [bearer({ requireSignature: true })],
  ```
  ```js
  // better-auth/dist/plugins/bearer/index.mjs:34-36, 61-65
  if (token.includes(".")) decodedToken = token.includes("%") ? tryDecode(token) : token;
  else {
    if (options?.requireSignature) return;
  ...
  const token = sessionCookie.value;
  ctx.setHeader("set-auth-token", token);
  ```
  ```ts
  // electron/src/shared/api/browserBridge.ts:74-79
  const data: any = await res.json().catch(() => ({}));
  if (res.ok && data?.token) {
    try {
      localStorage.setItem("moodm_token", data.token);
    } catch {}
  }
  ```
- **Causa raíz:** Con `bearer({ requireSignature: true })`, Better Auth emite el token firmado (`<rawToken>.<hmac>`) únicamente en la cabecera `set-auth-token`, mientras que `data.token` en el JSON de `/api/auth/sign-in/email` y `/api/auth/sign-up/email` contiene el token crudo sin firma. A diferencia de `electron/electron/main.ts:895`, `browserBridge.ts` lee solo `data?.token` en `login` y ni siquiera guarda el token en `register` (`:90-111`), provocando que `/api/auth/get-session` rechace el token en modo navegador.
- **Pasos de reproducción:**
  1. Ejecutar la app en modo navegador (`installBrowserBridge()`).
  2. Iniciar sesión con correo y contraseña contra `POST /api/auth/sign-in/email`.
  3. `localStorage.getItem("moodm_token")` carece de `.` (firma HMAC) y `GET /api/auth/get-session` devuelve `null`.
- **Recomendación concreta:** En `browserBridge.ts`, leer `res.headers.get("set-auth-token") || data?.token` (igual que `electron/main.ts:895`) tanto en `login` como en `register`, manteniendo `Access-Control-Expose-Headers: set-auth-token` en `accounts/src/index.ts:35`.

#### `ACC-002` — `browserBridge.ts` llama a `/v1/auth/reset-password` en lugar de `/v1/auth/recover-with-key` en recuperación por clave de emergencia
- **ID único:** `ACC-002` *(reconciliado con `ELEC-028` / `EENG-022`)*
- **Severidad:** Crítico
- **Categoría:** Contrato / Recuperación de cuenta
- **Subsistema:** `accounts` *(interoperabilidad con `electron/`)*
- **Archivo(s) y líneas exactas:**
  - `accounts/src/recovery.ts:268-286, 351-366`
  - `electron/src/shared/api/browserBridge.ts:113-132`
- **Evidencia verificada:**
  ```ts
  // electron/src/shared/api/browserBridge.ts:113-122
  if (action === "recover") {
    const res = await fetch(`${origin}/v1/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: input.email,
        recoveryKey: input.recoveryKey,
        newPassword: input.newPassword,
      }),
  ```
  ```ts
  // accounts/src/recovery.ts:269-284
  if (
    (path === '/v1/auth/complete-email-reset' || path === '/v1/auth/reset-password') &&
    request.method === 'POST'
  ) {
    ...
    const rawCode = (body.code || body.resetCode || '').trim().toUpperCase();
    ...
    if (!/^[A-Z0-9]{6}$/.test(rawCode)) return fail('Código temporal inválido.', 400);
  ```
- **Causa raíz:** `browserBridge.ts:114` envía `recoveryKey` al endpoint `/v1/auth/reset-password` (alias en `accounts/src/recovery.ts:270` de `complete-email-reset`, que exige código temporal por correo de 6 caracteres), en lugar de llamar a `POST /v1/auth/recover-with-key` (`recovery.ts:352`).
- **Pasos de reproducción:**
  1. En modo navegador (`browserBridge.ts`), abrir recuperación por clave de emergencia (`MOODM-XXXX-XXXX-XXXX`) y enviar el formulario (`action: "recover"`).
  2. El Worker devuelve `400 Bad Request` con `{ message: "Código temporal inválido.", status: false }`.
- **Recomendación concreta:** Cambiar la URL en `electron/src/shared/api/browserBridge.ts:114` de `/v1/auth/reset-password` a `/v1/auth/recover-with-key`.

#### `ACC-004` — Inyección sintética de `Origin` confiable en `index.ts` anula defensa CSRF y divergencia de `AUTH_URL`
- **ID único:** `ACC-004`
- **Severidad:** Alto
- **Categoría:** Seguridad / CSRF y Validación de Origen
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:**
  - `accounts/src/index.ts:56-61, 197`
  - `accounts/src/auth.ts:106-114`
  - `accounts/src/recovery.ts:100`
  - `accounts/src/social.ts:70`
- **Evidencia verificada:**
  ```ts
  // accounts/src/index.ts:56-61
  const reqHeaders = new Headers(request.headers);
  const fallbackOrigin = url.hostname.includes('workers.dev') ? url.origin : env.AUTH_URL;
  if (!reqHeaders.get('Origin')) {
    reqHeaders.set('Origin', fallbackOrigin);
  }
  const safeRequest = new Request(request, { headers: reqHeaders });
  ```
- **Causa raíz:** Cuando falta la cabecera `Origin`, `index.ts:58-60` inyecta sintéticamente `Origin: fallbackOrigin`, desactivando la verificación `trustedOrigins` de Better Auth frente a peticiones cross-site sin `Origin`. Adicionalmente, los endpoints mutantes propios en `recovery.ts` y `social.ts` autentican mediante `auth.api.getSession` (aceptando cookies `sameSite: 'lax'`) sin exigir `Authorization: Bearer` ni token CSRF, `url.hostname.includes('workers.dev')` usa subcadena en lugar de `.endsWith('.workers.dev')`, y `recovery.ts:100` / `social.ts:70` pasan `env.AUTH_URL` en vez de `effectiveBaseUrl`.
- **Pasos de reproducción:**
  1. Enviar un `POST` sin cabecera `Origin` con cookie de sesión y `Referer: https://untrusted.example` hacia `/api/auth/*` o `/v1/social/*`.
  2. `index.ts` inyecta `fallbackOrigin` como `Origin` confiable y supera `trustedOrigins`.
- **Recomendación concreta:** No fabricar una cabecera `Origin` cuando falte en la petición original; exigir `Authorization: Bearer` o validación CSRF explícita en rutas mutantes propias; usar `url.hostname.endsWith('.workers.dev')` y centralizar `effectiveBaseUrl`.

#### `ACC-005` — Pre-account hijacking en vinculación automática de Google OAuth con cuentas previas sin verificar correo
- **ID único:** `ACC-005`
- **Severidad:** Alto
- **Categoría:** Seguridad / Autenticación y Pre-Hijacking
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:**
  - `accounts/src/auth.ts:74-78, 88-103`
  - `accounts/src/recovery.ts:542-580`
  - `accounts/wrangler.jsonc:8-13`
- **Evidencia verificada:**
  ```ts
  // accounts/src/auth.ts:78
  ...(oauth.REQUIRE_EMAIL_VERIFICATION === 'true' ? { requireEmailVerification: true } : {}),
  // accounts/src/recovery.ts:567-579
  await env.DB.prepare(
    'INSERT INTO "account"(id, accountId, providerId, userId, createdAt, updatedAt) VALUES(?,?,?,?,?,?)',
  ).bind(randomHexId(16), sub, 'google', user.id, now, now).run();
  if (!user.emailVerified) {
    await env.DB.prepare('UPDATE "user" SET emailVerified = 1, updatedAt = ? WHERE id = ?').bind(now, user.id).run();
  }
  ```
- **Causa raíz:** `REQUIRE_EMAIL_VERIFICATION` no está habilitado en `wrangler.jsonc`, por lo que cualquiera puede registrar una cuenta por correo/contraseña usando un correo ajeno (`emailVerified = 0`). Si la víctima inicia sesión después con Google OAuth, `recovery.ts:567-579` vincula el proveedor `google` al mismo `user.id`, marca `emailVerified = 1` y deja intactas la contraseña y sesiones previas del atacante.
- **Pasos de reproducción:**
  1. Registrar una cuenta en `/api/auth/sign-up/email` con el correo de otra persona (`emailVerified = 0`).
  2. La víctima completa Google OAuth en `/v1/auth/oauth/google/callback`: ambos métodos quedan vinculados al mismo `user.id` sin revocar contraseña ni sesiones anteriores.
- **Recomendación concreta:** Exigir verificación de correo previa o, al vincular Google sobre una cuenta con `emailVerified === 0`, invalidar credenciales `providerId = 'credential'` no verificadas y revocar todas las sesiones anteriores del `user.id`.

#### `ACC-006` — Condición de carrera TOCTOU (`SELECT` + `DELETE` separado) en los 4 flujos de consumo de un solo uso en `recovery.ts`
- **ID único:** `ACC-006`
- **Severidad:** Alto
- **Categoría:** Concurrencia / Race Condition (TOCTOU)
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:** `accounts/src/recovery.ts:311-325, 386-428, 487-494, 670-677`
- **Evidencia verificada:**
  ```ts
  // accounts/src/recovery.ts:386-423 (/v1/auth/recover-with-key) y 670-677 (/v1/auth/exchange)
  const row = await env.DB.prepare('SELECT id, value, expiresAt FROM verification WHERE identifier = ?')
    .bind(`oauth-code:${codeHash}`).first<{ id: string; value: string; expiresAt: string }>();
  if (!row) { return fail('Código de sesión inválido o ya utilizado.', 401); }
  await env.DB.prepare('DELETE FROM verification WHERE id = ?').bind(row.id).run();
  ```
- **Causa raíz:** Los cuatro flujos de un solo uso (`complete-email-reset`, `recover-with-key`, `oauth/google/callback`, `exchange`) ejecutan `SELECT` seguido de un `DELETE` separado (con operaciones costosas de hashing entre medias en `recover-with-key`), permitiendo que peticiones concurrentes lean y consuman el mismo token o clave de emergencia antes del `DELETE`.
- **Pasos de reproducción:**
  1. Enviar dos peticiones simultáneas con el mismo `code` válido a `POST /v1/auth/exchange` o la misma `recoveryKey` a `POST /v1/auth/recover-with-key`.
  2. Ambas superan el `SELECT` antes de que se ejecute el primer `DELETE`.
- **Recomendación concreta:** Consumir filas de un solo uso de forma atómica con `DELETE FROM verification WHERE ... RETURNING id, value, expiresAt` (verificando `id` y `value` antes de `resetPassword`).

#### `ACC-007` — Denegación de servicio (lockout remoto) en recuperación por correo mediante quema del código activo por terceros
- **ID único:** `ACC-007`
- **Severidad:** Alto
- **Categoría:** Seguridad / Disponibilidad (DoS)
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:** `accounts/src/recovery.ts:198-206, 288-302`
- **Evidencia verificada:**
  ```ts
  const emailLimit = await checkRateLimit(env.DB, `complete-email-reset:email:${emailHash}`, 5, 15 * 60_000);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    if (!emailLimit.allowed) {
      const lockedUser = await env.DB.prepare('SELECT id FROM user WHERE lower(email) = ?').bind(email).first<{ id: string }>();
      if (lockedUser) {
        await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(`email-reset:${lockedUser.id}`).run();
      }
    }
    return fail('Demasiados intentos fallidos. Solicita un nuevo código en unos minutos.', 429);
  }
  ```
- **Causa raíz:** Al superarse 5 intentos por `emailHash` en 15 minutos, el endpoint borra `email-reset:${lockedUser.id}` sin distinguir IP ni código activo. Un atacante no autenticado que conozca el correo de una víctima puede enviar 6 intentos fallidos desde otra IP y destruir el código válido de la víctima, además de agotar su cuota en `resend-recovery-email` (`:200`).
- **Pasos de reproducción:**
  1. La víctima solicita código en `POST /v1/auth/resend-recovery-email`.
  2. Un tercero envía 6 peticiones `POST /v1/auth/complete-email-reset` con códigos erróneos para ese correo.
  3. El código legítimo de la víctima se elimina en la 6ª petición.
- **Recomendación concreta:** Contabilizar intentos fallidos directamente sobre el `row.id` del código emitido tras confirmar que existe una solicitud activa, y aislar los límites de tasa por `(ip, emailHash)`.

#### `ACC-008` — Sincronización ficticia (`action: "sync"`), `MOODM_API_ORIGIN` provocando 404s en `api.ts` y proxy incompleto en `vite.config.ts`
- **ID único:** `ACC-008`
- **Severidad:** Medio
- **Categoría:** Contrato / Sincronización y Endpoints Faltantes
- **Subsistema:** `accounts` *(interoperabilidad con `electron/`)*
- **Archivo(s) y líneas exactas:**
  - `accounts/src/index.ts:125-127`
  - `electron/electron/main.ts:855-861`
  - `electron/src/shared/api/endpoints.ts:25-28`
  - `electron/src/shared/api/baseUrl.ts:4-5`
  - `electron/src/shared/api/api.ts:603-750`
  - `electron/src/shared/api/auth-session.ts:94-95`
  - `electron/vite.config.ts:60-97`
- **Evidencia verificada:**
  ```ts
  // electron/electron/main.ts:857-858
  const response = await fetch(accountOrigin + "/v1/social/me", ...);
  return { ok: response.ok, status: response.status, synced: response.ok };
  // electron/src/shared/api/endpoints.ts:25-28
  export const MOODM_API_ORIGIN = normalizeOrigin(import.meta.env.VITE_API_URL, DEFAULT_ACCOUNTS);
  ```
- **Causa raíz:** (1) `accounts/` no implementa endpoints de sincronización de biblioteca/favoritos/historial, por lo que `action: "sync"` en `main.ts:858` únicamente ejecuta `GET /v1/social/me` descartando el cuerpo. (2) `MOODM_API_ORIGIN` apunta por defecto al Worker de cuentas, haciendo que `/v1/me`, `/v1/users/*`, `/v1/tracks/*` (`api.ts`) y `/v1/auth/refresh` (`auth-session.ts:94`) devuelvan `404`. (3) `electron/vite.config.ts:60-97` solo proxea `/health`, `/v1/auth` y `/api/auth`, omitiendo `/v1/social`, `/v1/meta`, `/v1/releases` y `/v1/official`.
- **Pasos de reproducción:**
  1. Invocar `moodmAccount({ action: "sync" })`, `api.getMe()` o `refreshAuthSession()` contra la configuración por defecto.
  2. `sync` no sincroniza datos locales y `api.ts`/`auth-session.ts` reciben `404`.
- **Recomendación concreta:** Implementar rutas reales de sincronización o renombrar `sync` a verificación de perfil, separar `VITE_API_URL` del origen de cuentas cuando correspondan a servicios distintos, y añadir las rutas faltantes al proxy de `vite.config.ts`.

#### `ACC-009` — Fuga de privacidad en `GET /v1/social/users/:u/followers` y `following` para perfiles con `visibility = 'followers'`
- **ID único:** `ACC-009`
- **Severidad:** Medio
- **Categoría:** Privacidad / Autorización
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:** `accounts/src/social.ts:158-168`
- **Evidencia verificada:**
  ```ts
  "SELECT p.username,p.display_name AS displayName FROM social_follows f JOIN social_profiles p ON p.user_id=f.follower_id WHERE f.following_id=? AND p.visibility<>'private' AND NOT EXISTS(...) ORDER BY f.created_at DESC LIMIT 50"
  ```
- **Causa raíz:** Las consultas SQL filtran únicamente `p.visibility <> 'private'`, omitiendo la restricción de `visibility = 'followers'`. Un usuario con perfil restringido a sus seguidores queda visible ante visitantes anónimos o terceros si sigue a un perfil público o es seguido por él.
- **Pasos de reproducción:**
  1. Configurar Usuario A con `visibility = 'followers'` siguiendo a Usuario B (`visibility = 'public'`).
  2. Consultar `GET /v1/social/users/B/followers` sin autenticación: devuelve el `username` y `displayName` de A.
- **Recomendación concreta:** Sustituir `p.visibility <> 'private'` por `(p.visibility = 'public' OR p.user_id = ? OR (p.visibility = 'followers' AND EXISTS(SELECT 1 FROM social_follows vf WHERE vf.follower_id = ? AND vf.following_id = p.user_id)))` en `followers` y `following`, y añadir paginación por cursor.

#### `ACC-010` — `GET /v1/auth/recovery-key` omite comprobar `expiresAt` e informa `configured: true` sobre claves caducadas (> 365 días)
- **ID único:** `ACC-010`
- **Severidad:** Medio
- **Categoría:** Funcional / Gestión de Claves
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:** `accounts/src/recovery.ts:121-158, 172, 386-392`
- **Evidencia verificada:**
  ```ts
  // recovery.ts:121-130 (no consulta expiresAt)
  const existing = await env.DB.prepare('SELECT id, value FROM verification WHERE identifier = ?').bind(`recovery-key:${userId}`).first<{ id: string; value: string }>();
  // recovery.ts:386-401 (sí rechaza expiresAt <= Date.now())
  if (!keyRow || Date.parse(keyRow.expiresAt) <= Date.now()) { return uniformError; }
  ```
- **Causa raíz:** Las claves de recuperación se guardan con `expiresAt = +365 días`, pero el endpoint de consulta no verifica si expiraron y devuelve `{ status: true, configured: true }`, mientras `recover-with-key` las rechaza con `401`.
- **Pasos de reproducción:**
  1. Consultar `GET /v1/auth/recovery-key` con una clave cuyo `expiresAt` ya venció.
  2. Informa `configured: true`, pero falla al intentar recuperar en `POST /v1/auth/recover-with-key`.
- **Recomendación concreta:** Comprobar `expiresAt` en `GET /v1/auth/recovery-key` para indicar `expired: true` / `configured: false` o eliminar la caducidad anual en claves offline de emergencia.

#### `ACC-011` — `/v1/auth/providers` consulta Resend sin caché ni rate limit, `resend-recovery-email` tiene canal lateral y `LoginPage.tsx:80` ignora `emailResetAvailable`
- **ID único:** `ACC-011`
- **Severidad:** Medio
- **Categoría:** Seguridad / Enumeración y Contrato UI
- **Subsistema:** `accounts` *(y `electron/LoginPage.tsx`)*
- **Archivo(s) y líneas exactas:**
  - `accounts/src/recovery.ts:79-95, 104-110, 208-265`
  - `electron/src/features/auth/ui/LoginPage.tsx:76-82`
- **Evidencia verificada:**
  ```ts
  // accounts/src/recovery.ts:104-109, 221-263
  emailResetAvailable: await emailRecoveryReady(env),
  ...
  if (!user) return uniformReply;
  // envía a api.resend.com/emails y retorna 503 si falla solo cuando el usuario existe
  // electron/src/features/auth/ui/LoginPage.tsx:78-81
  setAccountMethods({
    google: Array.isArray(result.providers) && result.providers.includes("google"),
    emailReset: true,
  });
  ```
- **Causa raíz:** (1) `GET /v1/auth/providers` llama a `https://api.resend.com/domains` en cada petición sin caché ni rate limit. (2) `POST /v1/auth/resend-recovery-email` responde inmediatamente cuando el correo no existe, pero ejecuta escrituras D1 y `fetch` síncrono a Resend (devolviendo `503` si falla) cuando sí existe. (3) `LoginPage.tsx:80` fija `emailReset: true` ignorando `result.emailResetAvailable`.
- **Pasos de reproducción:**
  1. Realizar peticiones repetidas a `GET /v1/auth/providers` o comparar respuesta/latencia de `POST /v1/auth/resend-recovery-email` entre correo existente e inexistente.
- **Recomendación concreta:** Cachear `emailRecoveryReady` con TTL corto y rate-limitar `/v1/auth/providers`; retornar siempre `uniformReply` en `resend-recovery-email` despachando el envío mediante `ctx.waitUntil(...)`; y usar `Boolean(result.emailResetAvailable)` en `LoginPage.tsx:80`.

#### `ACC-012` — Endpoints `/v1/meta/*` públicos sin `AbortSignal.timeout`, `fingerprint` largo por GET y `Cache-Control: no-store` forzado
- **ID único:** `ACC-012`
- **Severidad:** Medio
- **Categoría:** Seguridad / Abuso de API y Estabilidad
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:**
  - `accounts/src/meta.ts:17-113`
  - `accounts/src/index.ts:63-75`
- **Evidencia verificada:**
  `meta.ts:41` (`fetch` a Last.fm) y `meta.ts:95` (`fetch` `GET https://api.acoustid.org/v2/lookup?...fingerprint=...` con `fingerprint` hasta `32,768` bytes) carecen de autenticación y de `AbortSignal.timeout`; además `index.ts:67` fuerza `Cache-Control: no-store` en todas las respuestas de `/v1/meta/*`.
- **Causa raíz:** Exposición anónima de claves privadas `LASTFM_API_KEY` y `ACOUSTID_API_KEY`, envío de payload grande en query string `GET` sujeto a `414 URI Too Long`, falta de timeouts salientes y política de no caché heredada de rutas de autenticación.
- **Pasos de reproducción:**
  1. Consultar `GET /v1/meta/track?title=Nights&artist=Frank%20Ocean` sin sesión, o enviar un `fingerprint` > 8 KB a `POST /v1/meta/acoustid`.
  2. Consume cuota sin sesión o falla con `414`/`502` hacia AcoustID.
- **Recomendación concreta:** Añadir `signal: AbortSignal.timeout(6000)`, enviar consultas a AcoustID mediante `POST application/x-www-form-urlencoded`, exigir sesión o límites estrictos, y permitir caché corto en `/v1/meta/*`.

#### `ACC-013` — `dev.log` expone PII/OTP/token de recuperación, crash de Wrangler y dominio `moodm.app` en estado `not_started` en Resend
- **ID único:** `ACC-013`
- **Severidad:** Medio
- **Categoría:** Seguridad / Exposición de Información y Postura Operativa
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:**
  - `accounts/dev.log:91, 111`
  - `accounts/resend-domain-setup.json:1-40`
  - `accounts/.dev.vars` (verificado solo nombres de clave/longitudes)
- **Evidencia verificada:**
  - `accounts/dev.log:91`: `[Moodm Recovery] Código para <correo_en_log>: <código_6_chars> (Token: <token_tok_...>)` (contiene literalmente un correo personal real, código OTP de 6 caracteres y token `tok_...`).
  - `accounts/dev.log:111`: `[wrangler:warn] The Workers runtime crashed unexpectedly and is being restarted (crash #1).`
  - `accounts/resend-domain-setup.json:4`: `"name": "moodm.app", "status": "not_started"`.
  - `accounts/.dev.vars`: contiene `BETTER_AUTH_SECRET` (49 chars) y `MOODM_FROM_EMAIL`, mientras `RESEND_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `LASTFM_API_KEY` y `ACOUSTID_API_KEY` están vacíos.
- **Causa raíz:** Persistencia de logs locales de desarrollo dentro del árbol de código junto con la falta de verificación DNS del dominio de envío en Resend.
- **Pasos de reproducción:**
  1. Inspeccionar `accounts/dev.log:91` y `accounts/resend-domain-setup.json:4`.
- **Recomendación concreta:** Eliminar `dev.log` y `dev-error.log`, añadir `*.log` a `.gitignore`, y completar la verificación DNS de `moodm.app` en Resend.

#### `ACC-014` — `INSERT OR REPLACE` destructivo en seeds SQL, formatos de fecha mixtos e índices faltantes en D1
- **ID único:** `ACC-014`
- **Severidad:** Medio
- **Categoría:** Base de Datos / Migraciones y Esquema D1
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:**
  - `accounts/migrations/seed_real_official_user.sql:2-24`
  - `accounts/migrations/seed_official.sql:1-54`
  - `accounts/release_10_0_0.sql:1-37`
  - `accounts/migrations/0001_accounts.sql:1-15`
  - `accounts/migrations/0002_social.sql:1-67`
- **Evidencia verificada:**
  `seed_real_official_user.sql:2` ejecuta `INSERT OR REPLACE INTO "user"`, `release_10_0_0.sql:1` ejecuta `INSERT OR REPLACE INTO app_releases`, y `0002_social.sql:65` declara `release_version TEXT REFERENCES app_releases(version)` sin `ON DELETE CASCADE`. Asimismo, coexisten fechas ISO-8601 (`T...Z`) con `CURRENT_TIMESTAMP` (`YYYY-MM-DD HH:MM:SS`), faltan índices en `verification(expiresAt)` y `social_reports(reported_id)`, y `seed_real_official_user.sql` incluye claves filtradas por `cleanSnapshot` y correo `official@moodm.com`.
- **Causa raíz:** Uso de `INSERT OR REPLACE` (que en SQLite ejecuta `DELETE` + `INSERT`) sobre tablas con claves foráneas y cascadas, provocando borrados en cascada sobre `user_moodm_official` o fallos `FOREIGN KEY constraint failed` al re-ejecutar `release_10_0_0.sql`.
- **Pasos de reproducción:**
  1. Ejecutar `release_10_0_0.sql` dos veces sobre D1 con `PRAGMA foreign_keys = ON`.
  2. La segunda ejecución falla con `FOREIGN KEY constraint failed`.
- **Recomendación concreta:** Sustituir `INSERT OR REPLACE` por `INSERT INTO ... ON CONFLICT(...) DO UPDATE SET ...`, unificar marcas de tiempo a ISO-8601 UTC y crear índices en `verification(expiresAt)` y `social_reports`.

#### `ACC-015` — `oauth/google/callback` crea sesiones huérfanas antes del intercambio PKCE, `DELETE /v1/auth/account` no es atómico y script SQL de revocación obsoleto
- **ID único:** `ACC-015`
- **Severidad:** Medio
- **Categoría:** Seguridad / Gestión de Sesiones y Limpieza
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:**
  - `accounts/src/recovery.ts:582-626, 686-701, 789-796`
  - `accounts/security/revoke-pre-rc-sessions.sql:4-5`
- **Evidencia verificada:**
  ```ts
  // recovery.ts:585-598 (oauth/google/callback inserta "session" antes de exchange)
  await env.DB.prepare('INSERT INTO "session"(...) VALUES(...)').bind(...).run();
  // recovery.ts:790-795 (tres DELETE secuenciales sin env.DB.batch)
  await env.DB.prepare('DELETE FROM verification WHERE identifier = ? OR identifier = ?').bind(...).run();
  await env.DB.prepare('DELETE FROM session WHERE userId = ?').bind(userId).run();
  await env.DB.prepare('DELETE FROM user WHERE id = ?').bind(userId).run();
  ```
  Y `security/revoke-pre-rc-sessions.sql:5` borra `reset-code:%` obsoleto en lugar de `email-reset:%`, `oauth-code:%` y `oauth-tx:%`.
- **Causa raíz:** Creación prematura de sesiones OAuth antes de validar `codeVerifier` en `/exchange`, falta de atomicidad `batch()` y limpieza incompleta de `verification` al eliminar cuentas, y script de emergencia desactualizado respecto a los prefijos vigentes.
- **Pasos de reproducción:**
  1. Completar login en Google y cancelar la apertura de `moodm://auth` (deja sesión viva 7 días en D1), o ejecutar `revoke-pre-rc-sessions.sql` habiendo códigos `email-reset:*` activos.
- **Recomendación concreta:** Crear la fila en `"session"` solo dentro de `POST /v1/auth/exchange`, envolver `DELETE /v1/auth/account` en `env.DB.batch([...])` limpiando toda la tabla `verification` asociada, y actualizar `revoke-pre-rc-sessions.sql`.

#### `ACC-016` — `JSON.parse` sin protección, validación laxa `String(...)`, `LIKE` sin escape de comodines y ausencia de rate limit en `social.ts`
- **ID único:** `ACC-016`
- **Severidad:** Medio
- **Categoría:** Validación de Entrada y Estabilidad
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:** `accounts/src/social.ts:44, 96, 108, 111-119, 154, 183-220`
- **Evidencia verificada:**
  ```ts
  // social.ts:44, 108, 115-117, 154, 210
  snapshot: JSON.parse(row.public_snapshot), own };
  ...
  } catch { return fail(`@${username} ya está ocupado por otra cuenta. Elige otro nombre.`, 409); }
  ...
  WHERE p.visibility='public' AND (p.username LIKE ? OR p.display_name LIKE ?) ... .bind('%'+term+'%','%'+term+'%', ...)
  ...
  if (!['impersonation','offensive','spam','other'].includes(String(input.reason))) return fail('Motivo inválido.', 400);
  ```
- **Causa raíz:** `JSON.parse` sin `try/catch` en `publicProfile()` y `feed` produce `500` ante JSON inválido; `String(...)` sin comprobar `typeof === 'string'` permite que errores D1 caigan en el `catch` de la línea `108` devolviendo falsamente `409`; `/v1/social/people` no escapa `%` ni `_` (permitiendo enumerar con `?q=%%`); y ninguna ruta de `social.ts` tiene `checkRateLimit`.
- **Pasos de reproducción:**
  1. Consultar `GET /v1/social/people?q=%%` (enumera hasta 20 perfiles públicos) o enviar `{ visibility: { toString: () => "public" } }` a `PUT /v1/social/me` (devuelve engañosamente `409`).
- **Recomendación concreta:** Envolver `JSON.parse` en helper seguro, validar `typeof x === 'string'`, escapar `%`, `_` y `\` con `LIKE ? ESCAPE '\'`, discriminar errores `UNIQUE constraint`, y aplicar `checkRateLimit` en las rutas sociales.

#### `ACC-003` — Columna huérfana `avatar_key`, falta de rutas sociales en `browserBridge.ts` y deriva contractual en código UI heredado no montado
- **ID único:** `ACC-003` *(reclasificado de `Alto` a `Bajo` tras verificación de `reviewer_win_acc`; ref. cruzada `ELEC-050`)*
- **Severidad:** Bajo
- **Categoría:** Deuda Técnica / Contrato Social
- **Subsistema:** `accounts` *(cruce con `electron/`)*
- **Archivo(s) y líneas exactas:**
  - `accounts/migrations/0002_social.sql:7`
  - `accounts/src/social.ts:5, 42-45, 104-107, 114-118`
  - `electron/src/shared/api/browserBridge.ts:157`
  - `electron/src/features/moodm/Social.tsx:4-17` y `electron/src/features/auth/store/authStore.ts:147-188` *(contrato activo correcto)*
  - `electron/src/features/profile/ui/PersonProfilePage.tsx:190-210, 261-280, 384-390, 413-417` y `electron/src/features/navigation/ui/AppFrame.tsx:267-284` *(código heredado no montado)*
- **Evidencia verificada:**
  `accounts/migrations/0002_social.sql:7` define `avatar_key TEXT`, pero `accounts/src/social.ts` nunca lo selecciona ni actualiza, `authStore.ts:181-186` tampoco lo envía, y `browserBridge.ts:157` omite acciones sociales (`profile-save`, `people-search`, `person-get`, `person-follow`) en modo navegador. Por su parte, la verificación directa de `electron/src/app/routes.tsx:21-48`, `Social.tsx:4-17` y `authStore.ts:147-188` confirma que **la UI activa de Electron sí utiliza el contrato correcto** (`username`, `{ profile: { username, displayName, bio, visibility } }`, `result.people`, `result.profile`, `result.following`); las incompatibilidades de `targetUserId`, `profile-save` plano y `res.person` residen únicamente en `PersonProfilePage.tsx` y `AppFrame.tsx`, que son código muerto heredado no montado (`ELEC-050`).
- **Causa raíz:** Columna `avatar_key` declarada en migración sin implementación en API/cliente, omisión de soporte social en `browserBridge.ts`, y código heredado no retirado tras cambiar el contrato social.
- **Pasos de reproducción:**
  1. Inspeccionar `0002_social.sql:7` frente a `social.ts:42-45,114-118`, o invocar `people-search` en modo navegador (`browserBridge.ts:157`).
- **Recomendación concreta:** Implementar soporte completo de `avatar_key` en `social.ts` y `authStore.ts` (o retirarlo), añadir las acciones sociales al `browserBridge.ts`, y retirar `PersonProfilePage.tsx` y `AppFrame.tsx` (`ELEC-050`).

#### `ACC-017` — Endurecimiento menor: `x-forwarded-for`, `validatePasswordStrength` incompleto, `rateLimit`/`verification` sin purga y hashes legados
- **ID único:** `ACC-017`
- **Severidad:** Bajo
- **Categoría:** Seguridad / Endurecimiento
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:**
  - `accounts/src/security-helpers.ts:122-160, 188-216`
  - `accounts/src/index.ts:166-192`
  - `accounts/src/recovery.ts:58-61, 65-77`
- **Evidencia verificada:**
  `clientIp` (`security-helpers.ts:122-128`) cae en `x-forwarded-for` falsificable o `'unknown'` si falta `cf-connecting-ip`; `validatePasswordStrength` (`:188-215`) no comprueba `context?.name` y `index.ts:186` lo llama en `/api/auth/change-password` sin pasar `email`; las tablas `rateLimit` y `verification` expiradas carecen de limpieza automática; `recovery.ts:58-61` acepta hashes sin secreto `sha256:`; e `isAllowedOAuthRedirectUri` (`:65-77`) permite cualquier puerto en `http://127.0.0.1/callback`.
- **Causa raíz:** Mecanismos de compatibilidad y ausencia de tareas programadas de mantenimiento en D1.
- **Pasos de reproducción:**
  1. Enviar `POST /api/auth/change-password` con `newPassword` igual al correo del usuario: supera `validatePasswordStrength` en `index.ts:186`.
- **Recomendación concreta:** Confiar solo en `cf-connecting-ip` en producción, pasar `email`/`name` a `validatePasswordStrength` en `change-password`, configurar un Cron Trigger en `wrangler.jsonc` para purgar `rateLimit` y `verification` expiradas, y retirar `sha256:` legado.

#### `ACC-018` — Deuda técnica, scripts obsoletos/sin DNS, doble lockfile y vacíos de pruebas en `accounts/`
- **ID único:** `ACC-018` *(con referencia cruzada actualizada a `WIN-021` y `electron/electron/endpoints.ts:27-28`)*
- **Severidad:** Bajo
- **Categoría:** Deuda Técnica / Scripts, Config y Cobertura de Pruebas
- **Subsistema:** `accounts`
- **Archivo(s) y líneas exactas:**
  - `accounts/src/auth.ts:79-86`
  - `accounts/src/index.ts:45-47, 109-123`
  - `accounts/scripts/setup-prod-user.mjs:1-18`
  - `accounts/scripts/do-reset.mjs:1-6`
  - `accounts/scripts/schema.mjs:9-10`
  - `accounts/scripts/test-auth.mjs:1-318`
  - `accounts/package.json:5-17`
  - `accounts/package-lock.json` / `accounts/pnpm-lock.yaml`
  - Referencia informativa: `electron/electron/endpoints.ts:27-28` y `windows/Moodm.App/AccountClient.cs:24`
- **Evidencia verificada:**
  - `auth.ts:79-86` declara `sendResetPassword`, pero `index.ts:109-123` intercepta esas rutas antes de Better Auth dejándolo muerto.
  - `setup-prod-user.mjs:1,12` apunta a `https://auth.moodm.app` (sin DNS, al igual que `AccountClient.cs:24` y notas en `endpoints.ts:27-28`) y lee `health.version` que `/health` (`index.ts:46`) no devuelve.
  - `test-auth.mjs` no prueba `social.ts`, `meta.ts`, `oauth/google/start`, `oauth/google/callback`, `recovery-key/regenerate` ni activa `PRAGMA foreign_keys = ON`.
  - `package.json` carece de script `"test"` y coexisten `package-lock.json` y `pnpm-lock.yaml`.
- **Causa raíz:** Restos de refactorizaciones y falta de estandarización de scripts, gestor de paquetes y cobertura de pruebas.
- **Pasos de reproducción:**
  1. Ejecutar `node scripts/setup-prod-user.mjs`: falla en resolución DNS por defecto o imprime `version unknown`.
- **Recomendación concreta:** Añadir pruebas para `social.ts`, `meta.ts` y `oauth/google/*` activando `PRAGMA foreign_keys = ON` en `test-auth.mjs`, registrar `"test"` en `package.json`, retirar `do-reset.mjs`, actualizar `setup-prod-user.mjs` y unificar un único lockfile.

---

## 7. Verificación de Integridad, Solo Lectura (R5) y Plan de Remediación Priorizado

### 7.1 Evidencia de Integridad y Cumplimiento de Solo Lectura (R5)
1. **Repositorio y código fuente:**
   - `electron/`: `git status --short` mantuvo exactamente los mismos `15` archivos con modificaciones previas a la auditoría (`0` archivos fuente modificados por la auditoría). `electron/tsconfig.tsbuildinfo` conservó tamaño `18,501 B` y fecha `2026-11-18T14:04:11.6509264Z`. *(Nota única de efecto colateral documentado: la ejecución estándar de `vitest` hizo que `electron/electron/nova.test.ts:50` escribiera `electron/nova-settings.json` en CWD manteniendo `git diff` vacío, reportado como `ELEC-054`).*
   - `accounts/`: `0` archivos fuente, configuraciones, migraciones o scripts modificados.
   - `windows/`: `0` archivos fuente modificados; únicamente se ejecutó `dotnet build Moodm.sln --no-restore -c Debug` en verificación estática (`0` errores), actualizando los binarios de salida `Debug` para que ejecuten las mismas `42/42` pruebas que `Release`.
2. **Bases de datos `moodm.db*` e instalación local `%LOCALAPPDATA%\Moodm`:**
   - `%LOCALAPPDATA%\Moodm\moodm.db` (`72,990,720 B`, `2026-10-21T20:40:19.875Z`), `%LOCALAPPDATA%\Moodm\favorites.json` (`1,402 B`, `2026-11-19T20:35:10.489Z`), `%LOCALAPPDATA%\Moodm\App\Moodm.exe` (`246,428,672 B`) y las `24` copias/snapshots en `backup-2026-10-30/`, `backup-ui-2026-11-02/` y `recovery/` permanecieron **100% intactos**.
   - `%LOCALAPPDATA%\Moodm\WindowsMvp\moodm.db` (`588,771,328 B`, `2026-11-22T07:38:53.961Z`) permaneció intacto en contenido y tamaño; únicamente los archivos `-shm`/`-wal` registraron un toque de timestamp a `2026-11-22T19:00:40Z` ocasionado externamente por el proceso `Moodm.Agent.exe` (PID `36820`) perteneciente a la sesión de usuario del host, ya que el arnés aislado de auditoría nunca accedió a `%LOCALAPPDATA%\Moodm` ni al named pipe real.
3. **Infraestructura remota:** `0` despliegues (`wrangler deploy` no ejecutado) y `0` mutaciones contra Workers o servicios externos; en pruebas de runtime UI se bloqueó el 100% del tráfico saliente vía CDP `Fetch.enable`.
4. **Limpieza:** Todos los directorios temporales de Chromium en `%TEMP%` (`moodm-runtime-audit-*`, `moodm-deep-audit-*`) fueron eliminados y `0` procesos `chrome-headless-shell` quedaron activos.

### 7.2 Plan de Remediación Priorizado

**Fase 1 — Crítico Inmediato (Seguridad IPC, Contratos Rotos y Pérdida/Corrupción de Datos)**
1. **Cerrar brechas IPC en `electron/electron/` (`ELEC-001`, `ELEC-002`, `ELEC-007`):**
   - Pasar getter `() => mainWindow` a `registerVaultIpc`, exigir `isTrustedMainSender(event)` en todos los handlers privilegiados (`storage:*`, `signer:*`, `window:*`, `app:set-icon`, `nova:*`, `overlay:*`), crear preload mínimo aislado para `#/overlay` y `#/nova`, activar `sandbox: true` y restringir `devTools: !app.isPackaged`.
2. **Reparar protocolo pipe y favoritos entre `windows/` y `electron/` (`WIN-001`, `WIN-002`, `WIN-003`):**
   - Configurar `writer.NewLine = "\n"` y respuestas JSON en `Moodm.Agent/Program.cs`; corregir `LyricsViews.cs` (`media:previous`, `media:toggle`, `media:next`) e implementar `seek:<ms>` con `TryChangePlaybackPositionAsync` tanto en `MediaWatcher.cs` como en `moodm-agent.ts`; reemplazar toggle ciego por `favorite:add:` / `favorite:remove:` con transacción SQLite `BEGIN IMMEDIATE`.
3. **Corregir `browserBridge.ts` frente a `accounts/` (`ACC-001`, `ACC-002`):**
   - Persistir `res.headers.get("set-auth-token") || data?.token` en `login` y `register`, y apuntar recuperación por clave de emergencia a `/v1/auth/recover-with-key`.

**Fase 2 — Alta Prioridad (Estabilidad, Seguridad Backend, Concurrencia y Flujos Bloqueados)**
1. **Hardening de `accounts/` (`ACC-004`, `ACC-005`, `ACC-006`, `ACC-007`):**
   - Eliminar inyección sintética de `Origin`, exigir Bearer/CSRF en rutas propias, proteger vinculación Google OAuth contra pre-account hijacking, convertir consumos de un solo uso a `DELETE ... RETURNING` atómico y ligar intentos de `complete-email-reset` al `row.id` del código activo.
2. **Estabilidad y contratos en `electron/` (`ELEC-003`..`ELEC-015`):**
   - Retirar `<OverlaySync />` duplicado de `App.tsx`; condicionar `TouchBarSync` a macOS; empaquetar `cmudict.dict`; corregir selección de cuenta offline por `activeAccountId`/`lastActive`; conectar `SET_REVERB_*` en `PlayerEngine`; alinear `DeeplinkHandler`; mover hooks antes de `return` en `App.tsx` y `MusicAlbumsSection.tsx`; desbloquear añadir cuenta y `#/login` en `AuthLock`; montar `UpdateModal` y `UpdateToastBridge`; reparar reproducción en `ArtistHistory`; normalizar `state.track.album` en `NovaWidget` (React Error #31); validar `content-type` en `api.ts` y resolver streams locales antes de llamar a `/v1/tracks/*`.
3. **Estabilidad WinRT, SQLite, Audio e Instalador en `windows/` (`WIN-004`..`WIN-016`):**
   - Proteger `MediaWatcher` contra `null`/`COMException` y usar `CancellationToken` + `SemaphoreSlim`; unificar captura de `ClockMs`; permitir múltiples instancias en `NamedPipeServerStream` con lectura acotada y captura global de excepciones; crear `.csproj` para `Moodm.SystemBridge`, liberar objetos COM WASAPI, eliminar fallback ciego de volumen y retirar `return null;` en `system-bridge.ts:53`; reactivar detalle de artista y `SessionsForGenre` en `InsightViews`; optimizar `ListeningRepository` y proteger deserialización JSON; corregir carreras/formato en `VisualizerAudio`; exigir SHA-256 válido y TLS 1.2/1.3 en `MoodmInstaller.cs`.

**Fase 3 — Prioridad Media y Baja (Rendimiento, UX, Deuda Técnica y Pruebas)**
1. **Motores, almacenamiento y UX en `electron/` (`ELEC-016`..`ELEC-054`):**
   - Corregir `cancelFade` en `playerRuntime`, aplicar `audioCache.enforceCacheLimit()`, unificar claves de traducción y `localStorage`, ajustar `useLyricsAnimator`/`tryParseRichsync`, revocar `ObjectURL`s en `InAppPlayer`/`Music`/`Settings`, corregir `moodm-covers-v2` en `cacheManager`, eliminar loops RAF/keydown de 60x/s en `UndertonePage`/`OverlayPlayer`, corregir `AlphaTex` `AT209` y esquema parcial en `UndertonePage`, retirar `+70 h` en `resolveMonotonicListeningMs`, actualizar `moodm-lyrics.test.ts` a `15.0.4`, aislar `nova.test.ts` en `os.tmpdir()` y limpiar los 13 archivos heredados de Ocean UI.
2. **Cobertura, privacidad y mantenimiento en `windows/` y `accounts/` (`WIN-017`..`WIN-025`, `ACC-003`, `ACC-008`..`ACC-018`):**
   - Corregir casos límite de `PlaybackTracker`, caché de carátulas en `MediaWatcher`, `GenreClassifier`, `Lyrics.cs` (`ParseLrc`, `instrumental: null`, `CancellationTokenSource`), flujos de `AccountViews`/`AccountClient` (`https://moodm-accounts...`), pool `HttpClient` en `SocialClient` y `exclude`/`stop` en agente/repositorio.
   - Resolver privacidad `visibility = 'followers'` en `social.ts`, caché en `/v1/auth/providers`, `POST` + timeout en `/v1/meta/acoustid`, limpieza de `dev.log` y seeds SQL con `ON CONFLICT DO UPDATE`, ampliación de `scripts/test-auth.mjs` hacia `social.ts`, `meta.ts` y OAuth con `PRAGMA foreign_keys = ON`, y unificación de versiones en `windows/`.
