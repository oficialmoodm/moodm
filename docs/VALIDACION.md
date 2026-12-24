# Validación de la entrega

## Windows

10 pruebas automáticas, todas correctas:

1. 45 s de reproducción + pausa de 30 s + 20 s + salto de 90 s + 30 s → **95.000 ms escuchados**.
2. Una escucha menor a 30 s no cualifica como escucha válida (y al cambiar por debajo del 30 % de la duración se marca como omitida; >= 80 % cuenta como completada).
3. Adelantar al final no implica escucha completa.
4. Una suspensión/hueco de una hora no suma tiempo.
5. A → A → A genera tres sesiones y dos posibles repeticiones.
6. A → B → A no se considera repetición directa.
7. Cambiar de fuente finaliza la escucha anterior.
8. Completion requiere tiempo efectivo.
9. Metadatos en pausa no crean una reproducción.
10. El almacenamiento local recupera sesiones interrumpidas, evita duplicar la cola y conserva exclusiones.

Prueba real de integración con Windows MediaPlayer/GSMTC en una base de datos aislada:

- Fuente de audio local silenciosa, sin micrófono.
- ~3,5 segundos de reproducción.
- ~2,5 segundos de pausa.
- ~3,5 segundos de reproducción.
- Cambio de título A → B.
- Resultado: **6.949,5 ms** para A, en vez de contar también la pausa.
- Se comprobó el checkpoint persistido y la entrada en la cola local.
- Este proveedor de prueba no expuso timeline/duración: la corrección de saltos y completion se verifica en las pruebas deterministas.
- Los datos de prueba no se escribieron en el historial normal del usuario.

La ventana WinUI se abrió y se inspeccionó visualmente. Se comprobó la conexión por IPC y la lectura de una sesión pausada de Spotify. No se afirma haber validado Spotify, YouTube, Apple Music o VLC durante horas.

## Web

- Compilación de producción de Next.js y comprobación TypeScript.
- Rutas independientes exportadas a HTML.
- Selector de periodos de la demostración: cambia cifras visibles.
- Buscador de soporte: «spotify» devuelve el artículo correspondiente.
- Navegación al artículo de soporte cambia la URL.
- Menú móvil abre/cierra.
- Vista móvil de 390 px sin desbordamiento horizontal en Inicio y Descargar.
- Carga de imágenes locales y revisión visual de Inicio.
- Se corrigió una diferencia de hidratación del enlace de correo en Descargar.
- Auditoría ejecutada con scripts/check-export.mjs: 28 archivos HTML, 969 referencias locales y ningún destino ausente.
- Dominios oficiales de producción configurados para el cliente: `https://moodm.app`, `https://auth.moodm.app`, `https://api.moodm.app` y `https://updates.moodm.app` (se retiró la URL temporal de vista previa).

## Lo que todavía exige validación

Sesiones prolongadas por proveedor, agotamiento de disco, cambios de idioma/escala de Windows, cierre de sesión y suspensión real, instalación limpia Windows 10, tareas de arranque MSIX, firma y actualizaciones. Ninguna de estas comprobaciones se presenta como completada.
