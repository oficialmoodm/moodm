# Arquitectura implementada

## Windows

`Moodm.App` (WinUI 3 / XAML) → canal con nombre restringido al usuario actual → `Moodm.Agent` (proceso de sesión de usuario) → `Moodm.Core` + `Moodm.Data` → SQLite.

Se priorizó el C# y WinUI de la solicitud principal. Los textos adjuntos sobre Tauri se usaron como antecedentes, no como instrucciones que sustituyeran ese stack.

El agente se suscribe a cambios de sesiones, metadatos, playback y timeline. Una cola serializa el trabajo. Un pulso de un segundo actúa como observación y checkpoint: no suma una constante, sino la diferencia del reloj monotónico. Un intervalo superior a cinco segundos queda registrado como hueco no observado y no suma escucha. Los errores de lectura cierran la escucha; no se sigue acumulando un estado Playing obsoleto.

Las instancias GSMTC se identifican con su puntero nativo y un ID local por incorporación, porque la identidad de los objetos administrados puede cambiar entre consultas.

## Política de fuentes simultáneas

Se registra una fuente a la vez. Orden: sesión actual de Windows si reproduce, fuente seleccionada si sigue reproduciendo, primera fuente en reproducción, fuente previa pausada u otra sesión disponible. Evita inflar tiempo cuando dos aplicaciones reproducen simultáneamente. No es una detección acústica ni una garantía de que la sesión sea música.

## Medición

- Inicio: metadatos disponibles y estado Playing.
- Válida: ≥30 segundos observados.
- Completa: ≥80 % de una duración conocida.
- Omitida: cambio de pista con menos del 30 % de duración escuchada.
- Reinicio: misma pista, posición inferior a tres segundos y retroceso mayor a diez segundos.
- Posible repetición: reinicio después de una escucha válida y una posición previa ≥80 %. No se afirma intención.
- Cambiar de fuente o pista finaliza la sesión anterior.
- El tiempo es independiente de la posición. La posición visible es la reportada por Windows; no se promete refresco de milisegundos si el proveedor no lo entrega.
- Los metadatos incompletos o corregidos pueden fragmentar escuchas: no existe aún un resolvedor canónico.
- La duración desconocida no se usa para inferir completion/skip.

Los timestamps se conservan como UTC con offset. Las fechas en pantalla se convierten a la zona local. La clave de pista local es SHA-256 de título/artista/álbum normalizados, no un ID canónico de catálogo.

## Persistencia

Tablas: listening_sessions, listening_events, sync_queue y settings. WAL y timeout de bloqueo. Sesión, eventos y cola se escriben en una misma transacción. Las IDs evitan duplicados. Un checkpoint activo se actualiza cada observación; al reiniciar, una sesión incompleta termina en el último punto observado con motivo Interrupted. No se contabiliza el tiempo fuera de ejecución.

La exportación incluye todo el historial, neutraliza prefijos que una hoja de cálculo podría interpretar como fórmulas y escapa las celdas. Las exclusiones preservan el registro pero lo retiran de los totales y de la cola pendiente.

## IPC

Canal `Moodm-WinUI-MVP-{usuario}-v1` con PipeOptions.CurrentUserOnly. Comandos: status, pause-tracking, resume-tracking, exclude:{id}, export y stop. La UI consulta una instantánea cada segundo. El agente posee la base; la UI no accede directamente a ella. El endpoint acepta clientes locales del mismo usuario; no pretende aislar aplicaciones maliciosas con esos mismos privilegios.

## Distribución y fases posteriores

La entrega ejecutable es **unpackaged y self-contained**, para probar localmente sin registrar certificados. La firma, identidad MSIX final, tareas de inicio, bandeja y canal de actualizaciones deben integrarse después de validar el detector. El manifiesto de plantilla no se usa en la distribución portable.

Siguiente fase: pruebas de varias horas, casos de suspensión, metadatos tardíos, cambios rápidos, múltiples sesiones y proveedores concretos. Después, resolvedor musical, estadísticas por periodos, favoritos manuales, enriquecimiento cacheado y sync opcional.

Para Cloudflare: HTTPS autenticado → Worker validador → Queue → consumidor idempotente → D1. Las credenciales del dispositivo deben permanecer en Credential Manager/DPAPI. No deben usarse tokens administrativos de Cloudflare en el cliente.

## Referencias

- [GSMTC de Microsoft](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessionmanager)
- [Plantillas oficiales WinUI](https://github.com/microsoft/WindowsAppSDK/tree/main/dev/Templates/Dotnet)
- [Despliegue Windows App SDK](https://learn.microsoft.com/en-us/windows/apps/windows-app-sdk/deploy-unpackaged-apps)
- [Exportación estática Next.js](https://nextjs.org/docs/app/getting-started/deploying)
