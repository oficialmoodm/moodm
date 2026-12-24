# Moodm para iPhone · 0.3.0

Aplicación nativa React Native/Expo, con componentes nativos y navegación inferior. Incluye bienvenida, registro, acceso, cambio de contraseña, Inicio, Actividad, Biblioteca, Estadísticas y Perfil. Usa el icono proporcionado por el propietario del proyecto.

## Ejecutar en un iPhone

En un Mac con Xcode, Node y herramientas de desarrollo de iOS:

```sh
npm ci
cp .env.example .env
# Configurar EXPO_PUBLIC_AUTH_URL con el servicio HTTPS de cuentas publicado.
npx expo prebuild --platform ios
npx expo run:ios --device
```

Seleccionar el equipo de firma Apple en Xcode cuando lo solicite. El identificador actual es `com.moodm.app`; comprobar su disponibilidad antes de distribuir. Alternativamente, `eas.json` prepara perfiles para compilaciones de desarrollo y producción; requiere una cuenta y firma Apple configuradas.

Face ID funciona en una compilación nativa, no en Expo Go ni en el navegador. Primero se inicia sesión con correo/contraseña; desde Perfil se activa el desbloqueo biométrico. El token se guarda en el Llavero con autenticación del dispositivo y acceso `WHEN_UNLOCKED_THIS_DEVICE_ONLY`. No se almacena la contraseña ni se obtiene una imagen del rostro. Al pasar a segundo plano se bloquea la sesión y al cerrar sesión se elimina el token guardado.

## Datos reales y límites actuales

- Importación local del CSV exportado desde Configuración → Datos en Windows. Las importaciones se deduplican por ID y permanecen en el dispositivo.
- El historial todavía no se sincroniza con Cloudflare. Las portadas y los géneros no están incluidos en ese CSV; se muestran estados vacíos, sin inventar estadísticas.
- Spotify, Google y Microsoft aparecen como integraciones pendientes. Falta registrar las aplicaciones OAuth y completar el retorno seguro del navegador al cliente nativo antes de habilitar sus botones.
- La recuperación por correo necesita configurar un proveedor de correo; cambiar una contraseña conocida sí está implementado.
- El servicio de cuentas funciona localmente en Windows. Su publicación está pendiente por rechazo de las credenciales Cloudflare (código 10000). Un iPhone físico requiere una URL HTTPS accesible, no `localhost` del PC.

## Verificación realizada

TypeScript y exportación del bundle iOS completados en Windows. Revisión visual a 390 × 844 del mismo frontend mediante React Native Web. Esto no equivale a una compilación de Xcode: todavía hay que probar firma, instalación, teclado, Face ID, cancelación biométrica y regreso desde segundo plano en un iPhone real.

```sh
npx tsc --noEmit
node --experimental-strip-types scripts/test-history.mjs
npx expo export --platform ios
```

Dependencias: npm audit informa 10 avisos moderados transitivos en las herramientas Expo/Xcode/uuid. No se aplicó la sugerencia de retroceder a Expo 46. Revisarlos al preparar la distribución de producción.
