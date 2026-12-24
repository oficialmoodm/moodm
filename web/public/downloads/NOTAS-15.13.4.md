# Moodm v15.13.4

- **NVIDIA Nemotron 3.5 Lightning conectado a Letras, MESH y Monolith:** auto-calibración continua de sincronización, limpieza/prosodia de letras y modo profesor Monolith × Nemotron.
- **Centro de Auditorías IA (cuenta personal):** monitoreo en vivo de MESH, `Moodm.Agent`, SQLite y excepciones internas con reportes listos para enviar a Antigravity.
- **Corrección crítica de arranque ESM (`meshBridge.ts`) y carga de historial:** eliminado `ReferenceError: __dirname is not defined`, fallback robusto en `readLocalLibrary` y lectura `Buffer[]` optimizada en `queryPipe`.
