# Moodm 0.3 · acceso y cliente iPhone

## Windows

Ejecutar `windows/release/Moodm.App.exe`. Nueva bienvenida, inicio de sesión, registro, onboarding, cambio de contraseña y sección Cuenta. Icono suministrado integrado en la ventana y ejecutable. Navegación lateral más compacta; historial y detector existentes conservados. El botón «Continuar sin cuenta» mantiene el funcionamiento local.

El servidor de desarrollo se inicia en `accounts` con `npm run dev`. Las cuentas de desarrollo permanecen en D1 local. El instalador firmado y la publicación del servicio siguen pendientes.

## iPhone

Proyecto en `mobile`; instrucciones en `mobile/README.md`. Pantallas nativas adaptadas a móvil, importación del historial y código para desbloquear el token de cuenta con Face ID. No hay archivo IPA firmado: requiere macOS/Xcode o EAS con firma Apple. La vista de navegador sirve únicamente para revisar el diseño.

## Verificaciones

- 14 pruebas del motor Windows y publicación de WinUI completadas.
- 12 comprobaciones del servicio de cuentas con SQLite en memoria.
- 7 comprobaciones del importador CSV y agrupación musical.
- TypeScript y generación del bundle iOS completados.
- Bienvenida Windows y acceso móvil revisados visualmente.

## Pendiente de configuración externa

Spotify/Google/Microsoft requieren aplicaciones OAuth registradas. Backend preparado con variables opcionales y botones con estado pendiente; falta finalizar y probar el canje seguro de retorno nativo al disponer de esos registros. Recuperación de contraseña por correo necesita un proveedor de envío.

La creación remota de D1 fue rechazada por Cloudflare con error 10000. Renovar el acceso antes de publicar. La web promocional previamente publicada no se modificó en esta actualización.
