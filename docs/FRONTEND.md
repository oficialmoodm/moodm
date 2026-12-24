# Frontend Windows · 0.2.0

Interfaz nativa WinUI 3 basada en las referencias visuales del usuario: fondo negro verdoso, superficies sutiles, títulos Georgia, navegación lateral persistente, tablas compactas, acento azul grisáceo y portadas reales cuando Windows las proporciona.

## Pantallas implementadas

- Inicio: sesión actual, estado en pausa/reproducción, portada, posición, tiempo escuchado, resumen semanal, últimas escuchas y géneros.
- Actividad: historial completo paginado, filtros por periodo, búsqueda, menú de canción, favoritos, exclusión y exportación CSV.
- Biblioteca: canciones, álbumes, artistas, géneros y favoritos; búsqueda y orden por nombre, tiempo o reproducciones.
- Detalle de canción: tiempo, reproducciones válidas, finalización, posibles repeticiones, omisiones e historial.
- Artista y álbum: resumen personal, canciones, álbumes registrados y actividad. No se inventa una discografía completa.
- Estadísticas: periodos, métricas reales, días, hora de inicio, aplicaciones, artistas, álbumes y géneros.
- Explorar: artistas y álbumes presentes en la biblioteca local.
- Historias: primera escucha y artista con mayor tiempo; hitos deterministas del historial.
- Configuración: seguimiento, privacidad, exportación y carpeta de datos. Perfil local con nombre persistente.

## Conexión con datos

Se mantiene el motor C# existente. El documento adjunto describe Tauri/Rust como alternativa; no se ha migrado de tecnología. El agente conserva SQLite y la interfaz consume IPC local. La consulta `library` obtiene todo el historial terminado, no únicamente las últimas 100 filas del resumen. La interfaz pagina tablas de 50 en 50.

Los favoritos se guardan mediante el agente en SQLite. El nombre del perfil vive en `profile.json` bajo la misma carpeta local del MVP. No hay contraseñas ni cuentas remotas.

Las portadas se copian desde la miniatura de la sesión multimedia a una caché local, con límite de 2 MB por imagen. Las sesiones anteriores a esta versión pueden no tener portada. Una portada de álbum puede representar al artista, pero no se presenta como fotografía biográfica.

Los géneros se usan solo si el reproductor los informa. Las etiquetas repetidas se deduplican; una escucha con varios géneros reparte el tiempo entre ellos. Lo desconocido se muestra como «Sin clasificar».

Las estadísticas excluyen escuchas marcadas como excluidas. Actividad y CSV las conservan. Los gráficos por día/hora asignan el tiempo total de una sesión al momento local en que empezó; no representan segmentos precisos repartidos entre horas.

## Validación

- Compilación Release de WinUI y Agent.
- 14 pruebas automáticas correctas: 10 del motor/persistencia y 4 nuevas sobre agrupación de álbumes, conservación del tiempo por género, límites semanales y biblioteca de 135 escuchas con favoritos persistentes.
- Inspección visual nativa de Inicio, Actividad, detalle de canción, perfil de artista y Estadísticas.
- Búsqueda real de actividad y navegación de canción a artista comprobadas.

## Integraciones pendientes

Autenticación/Spotify OAuth, biografías, fotografías de artistas, catálogo editorial, ubicaciones, recomendaciones externas y sincronización no están conectados. No hay botones que prometan iniciar sesión o conectarse a servicios inexistentes. La edición actual es una vista previa de desarrollo, no un MSIX firmado.

## Referencias técnicas

- [Miniaturas de sesiones multimedia](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessionmediaproperties.thumbnail)
- [Barra de título WinUI](https://learn.microsoft.com/en-us/windows/apps/develop/title-bar?tabs=winui3)

Se verificó además la sesión real de Spotify en pausa: título, portada y posición visibles, sin crear una escucha activa ni acumular tiempo. Captura local: [Inicio](capturas/inicio.png).
