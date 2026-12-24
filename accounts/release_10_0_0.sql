INSERT OR REPLACE INTO app_releases (
  version,
  title,
  description,
  changes_json,
  published_at,
  download_url,
  minimum_version,
  mandatory,
  is_published
) VALUES (
  '10.0.0',
  'Moodm 10.0.0 — Migración Electron/React, Letras Sincronizadas, Personalización de Audio y Perfiles de Personas',
  'Actualización mayor a Electron/React con sección de letras inmersiva, shader de color de álbum, DSP SoundTouchJS 432Hz/EQ, perfiles de artistas y personas, buscador unificado con filtros e importación de canciones por link o archivo.',
  '["Migración a arquitectura Electron y React","Sección de letras interactiva y sincronizada palabra por palabra con shader WebGL Kawarp","Widget flotante sin bordes con modos mood y moodom","Configuración avanzada de audio: afinación 440Hz/432Hz, DSP SoundTouchJS, EQ de 5 bandas","Personalización de interfaz, HUD separado y 13 opciones de branding","Nueva pantalla de autenticación con dither circular sobre Frank Ocean","Perfiles de artistas y perfiles de personas con 16 medallas y directorio de comunidad","Buscador unificado con filtros por canciones, artistas, álbumes, playlists y personas","Importador de canciones por URL/link o archivo local con detección automática de letra y portada"]',
  '2026-10-18T17:15:00Z',
  'https://moodm-winui-preview-20260924.societext.workers.dev/downloads/Moodm-v10.0.0-Windows.exe',
  '7.4.0',
  0,
  1
);

INSERT OR REPLACE INTO official_posts (
  id,
  type,
  title,
  body,
  release_version,
  published_at
) VALUES (
  'post-1000-release',
  'release',
  'Moodm 10.0.0 ya está disponible',
  'Moodm da el salto definitivo a Electron y React manteniendo tu misma cuenta y base de datos en Cloudflare. Incluye la sección de letras inmersiva, personalización sonora con DSP 432Hz y EQ, widget flotante perfeccionado, perfiles de personas y la posibilidad de importar música usando enlaces o archivos con detección automática de portada y letra.',
  '10.0.0',
  '2026-10-18T17:15:00Z'
);
