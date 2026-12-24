# Moodm v15.13.3

- Corrección definitiva de `SQLite Error 10: 'disk I/O error'` en `Moodm.Agent`: migración automática de `journal_mode=WAL` a `journal_mode=TRUNCATE` (elimina conflictos con el archivo `-shm` en Windows) y auto-recuperación al arrancar sin perder datos.
- Prevención de bloqueos concurrentes entre Electron (`node:sqlite`) y `Moodm.Agent` añadiendo `busy_timeout=5000` y desactivando el pooling persistente de conexiones SQLite.
