# Moodm 0.5 — Perfil y base social

Ejecutable Windows: `windows/release-0.5/Moodm.App.exe`. Incluye el agente en `agent/` y usa la misma carpeta local `%LOCALAPPDATA%/Moodm/WindowsMvp` de la versión 0.4. No modifica la base anterior `%LOCALAPPDATA%/Moodm/moodm.db`.

## Disponible en Windows

- Perfil musical con foto local, nombre, usuario, biografía, país opcional y métricas reales del historial.
- Pestañas para resumen, música, estadísticas, favoritos manuales, medallas y estado de la actividad social.
- 16 medallas calculadas desde sesiones finalizadas y no excluidas; la colección incorpora la imagen de referencia entregada por el usuario.
- Configuración con navegación secundaria y búsqueda. Apariencia, idioma, seguimiento, exportación CSV, foto, perfil y controles de privacidad se guardan o ejecutan realmente.
- Vista previa del resumen público. Todo queda privado por defecto y las opciones sociales se guardan en `social-privacy.json`.
- Publicación explícita de un resumen filtrado al Worker local si el usuario inicia sesión y pulsa «Guardar perfil en Moodm Social». No se suben sesiones individuales.
- En modo conectado: búsqueda de perfiles públicos, seguir/dejar de seguir, bloqueo, reporte, feed y «Me gusta». Compartir una medalla exige pulsar «Compartir hito» y confirmar.

## Servicio social

La migración `accounts/migrations/0002_social.sql` crea perfiles, seguidores, bloqueos, reportes, eventos, reacciones, publicaciones oficiales y versiones. El Worker comprueba la sesión firmada y la visibilidad del perfil. La ruta `GET /v1/releases/latest` lee la tabla de versiones publicadas; aún no hay publicador ni updater conectado.

## Pendiente

El D1 remoto y las aplicaciones OAuth siguen sin configurar. Por tanto, los perfiles y el feed solo funcionan contra el Worker local. Foto social en R2, medallas destacadas, notificaciones, updater, ubicación, controles remotos de Spotify y feed oficial no están activados. La pantalla indica este estado en vez de simularlo.

## Verificación

`dotnet test`: 17 pruebas correctas, incluidas privacidad y medallas. `npm run check` del Worker correcto. Migración D1 aplicada localmente. Prueba HTTP: perfil privado devuelve 403 a un visitante; seguir muestra un evento en el feed y bloquear lo oculta. La versión publicada abre correctamente con el agente incluido.
