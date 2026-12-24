INSERT OR REPLACE INTO app_releases (version, title, description, changes_json, published_at, download_url, is_published)
VALUES (
  '0.5.0',
  'Moodm 0.5 — Perfil y base social',
  'Perfil musical con métricas reales, 16 medallas, controles de privacidad y base social.',
  '["Perfiles sociales y búsqueda","16 medallas desde sesiones reales","Configuración y social-privacy.json","Feed social con Me gusta"]',
  '2026-09-25T13:00:00Z',
  'https://moodm-winui-preview-20260924.societext.workers.dev/downloads/Moodm-v0.5.0-Windows.exe',
  1
);

INSERT OR REPLACE INTO official_posts (id, type, title, body, release_version, published_at)
VALUES
(
  'post-050-release',
  'release',
  'Moodm 0.5 ya está disponible',
  'Esta actualización amplía la forma en que puedes explorar tu actividad musical con perfiles sociales, 16 medallas y controles de privacidad.',
  '0.5.0',
  '2026-09-25T13:00:00Z'
),
(
  'post-050-profiles',
  'feature',
  'Perfiles musicales: tu música sin compartir de más',
  'Tu perfil ahora puede mostrar tu relación con la música sin publicar información que no quieras compartir. Todo queda privado por defecto.',
  '0.5.0',
  '2026-09-25T13:05:00Z'
),
(
  'post-050-medals',
  'feature',
  '16 nuevas medallas disponibles',
  'Hemos añadido 16 logros relacionados con tu actividad musical real: Explorador, Coleccionista, Mapa sonoro y más. Solo usan escuchas verificadas.',
  '0.5.0',
  '2026-09-25T13:10:00Z'
),
(
  'post-050-incident',
  'maintenance',
  'Incidencia de sincronización: Resuelto',
  'El seguimiento local de música continúa funcionando normalmente. La sincronización en la nube ha sido restablecida.',
  '0.5.0',
  '2026-09-25T13:15:00Z'
),
(
  'post-050-tip',
  'tip',
  '¿Sabías que puedes excluir una escucha?',
  'Si Moodm identifica incorrectamente un vídeo o contenido como música, entra a Actividad → ··· → Excluir de estadísticas.',
  '0.5.0',
  '2026-09-25T13:20:00Z'
);
