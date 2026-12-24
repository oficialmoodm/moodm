-- Create real official user
INSERT OR REPLACE INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
VALUES (
  'user_moodm_official',
  'moodm.',
  'official@moodm.com',
  1,
  '2026-09-24 00:00:00',
  CURRENT_TIMESTAMP
);

-- Create real official social profile
INSERT OR REPLACE INTO social_profiles (user_id, username, display_name, bio, country, visibility, public_snapshot, created_at, updated_at)
VALUES (
  'user_moodm_official',
  'moodm',
  'moodm. ✓',
  'Cuenta oficial de Moodm. Novedades, actualizaciones, nuevas funciones y cambios importantes de la aplicación.',
  'Global',
  'public',
  '{"isOfficial":true,"version":"0.5.0","channel":"Estable","status":"Operativo","lastUpdate":"25 sep 2026","website":"moodm.com","upcoming":[{"title":"Comparación entre perfiles","status":"En desarrollo","description":"Compara tu historial musical y compatibilidad con amigos sin exponer datos privados."},{"title":"Importador de historial CSV","status":"Pruebas internas","description":"Importa escuchas históricas desde Spotify o Last.fm hacia tu base de datos local."},{"title":"Notificaciones nativas configurables","status":"Planificado","description":"Alertas selectivas de hitos, nuevas versiones y avisos críticos del sistema."},{"title":"Control remoto de Spotify","status":"En investigación","description":"Conector ampliado para pausar y reanudar sesiones directamente desde Moodm."}]}',
  '2026-09-24 00:00:00',
  CURRENT_TIMESTAMP
);

-- Insert full catalog of official posts (Releases, Features, Upcoming, Maintenance, Tips)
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
  'Perfiles musicales: tu música sin publicar de más',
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
  'post-050-upcoming',
  'announcement',
  'Próximamente en Moodm: Lo que estamos construyendo',
  'Adelanto de características confirmadas en desarrollo: Comparación entre perfiles sociales e importador de historial desde archivos CSV.',
  '0.5.0',
  '2026-09-25T13:12:00Z'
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
