# Moodm 11.2.2 — 5 de noviembre de 2026

- Favoritos: respuesta visual inmediata, bloqueo de solicitudes duplicadas, restauración del estado si falla el guardado y protección frente a lecturas antiguas de biblioteca.
- Fondo: colores de la portada con movimiento lento; controles con paleta suave; respeto a la preferencia del sistema de reducir movimiento.
- Letras: retirada la etiqueta de modo inmersivo; pronunciación escrita de inglés; transiciones de deslizamiento, fundido, enfoque y modo sin animación. Controles adaptados a ventanas de poca altura.
- Perfil: banner extendido detrás de la cabecera y degradado hacia la información.
- Artistas: acceso desde Biblioteca → Artistas y desde Letras; canciones del historial, búsqueda, álbumes, tiempo, sesiones y distribución horaria. Utiliza las portadas disponibles en el historial, no fotografías oficiales de artistas.
- Widget: presentación visual renovada conservando controles e integraciones.
- Fluidez: eliminado el desenfoque animado por verso y la recarga completa de biblioteca tras marcar favoritos; las líneas activas no se actualizan si no han cambiado.

## Validación

- Compilación TypeScript y Vite correcta.
- 12 pruebas correctas en favoritos, perfiles de artistas, widget, pronunciación y avance de reproducción.
- Revisión visual de la interfaz en navegador local, incluyendo controles de Letras a 1280 × 720.
- No se ha validado una instalación limpia ni medido el rendimiento con reproducción real en esta entrega.
- La pronunciación actual cubre inglés; aparece en los versos sincronizados próximos al verso activo.
- No se reemplazó ni migró la base de datos del usuario. No se modificó su cuenta.
- Instalador Windows x64 con el sistema NSIS existente. No publicado en la web.
