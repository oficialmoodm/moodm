# moodm.

**Tu música, con contexto.**

- **Actualizaciones, capturas reales, preguntas frecuentes y comentarios:** https://oficialmoodm.github.io/moodm/
- **Soporte y Manifiesto (qué es Moodm, finalidad, público, qué pretende y qué no):** https://oficialmoodm.github.io/moodm/soporte.html
- **Descargas oficiales (Windows / Linux):** https://moodm-winui-preview-20260924.societext.workers.dev/descargar

---

Versión Windows 0.2.0: **interfaz de producto sobre el MVP técnico** y **web oficial multipágina**. No es todavía una versión pública estable.

## Abrir la aplicación

Ejecuta `windows/release/Moodm.App.exe`. Conserva toda la carpeta `release`, incluido `agent`; el ejecutable no es un archivo autónomo.

- Detector local de sesiones multimedia de Windows.
- Tiempo observado en reproducción, sin sumar pausas ni distancia de los saltos.
- SQLite, eventos y recuperación tras un cierre inesperado.
- Inicio, Actividad, Biblioteca, perfiles de canción/artista/álbum, Estadísticas, Explorar, Historias y Configuración.
- Historial real, búsqueda, favoritos persistentes, exportación CSV y exclusión de estadísticas.
- La ventana y el agente son procesos separados. Cerrar la ventana deja el detector activo.
- En **Preferencias → Detener detector y cerrar Moodm** se termina el agente.
- Los datos del MVP están en `%LOCALAPPDATA%\Moodm\WindowsMvp`.
- No se utiliza micrófono, geolocalización, cuentas ni servicios de nube.

El seguimiento puede quedar pausado entre aperturas: se respeta la preferencia guardada. Pulsa **Reanudar seguimiento** para activarlo.

## Compilar Windows

.NET SDK 10 y Windows SDK. En este workspace se preparó un SDK 10.0.401 dentro de `work/tooling/dotnet`; el script lo encuentra automáticamente.

```powershell
cd windows
./build.ps1
```

En otro equipo instala .NET 10 y ejecuta el mismo script, o especifica `-DotnetPath C:\ruta\dotnet.exe`.
La solución es `windows/Moodm.sln`. El primer build restaura NuGet. El resultado incluye los runtimes .NET y Windows App SDK.

## La web

Vista previa publicada: https://moodm-winui-preview-20260924.societext.workers.dev/

Next.js App Router, React, TypeScript, Framer Motion y CSS propio. Cada apartado tiene una URL real.

```powershell
cd web
npm ci
npm run dev
# http://127.0.0.1:3000
npm run build
```

La compilación exporta HTML y recursos a `web/out`. El buscador de soporte, los periodos de la demostración y las pestañas de biblioteca funcionan en el navegador. Las cifras ilustrativas de la web están etiquetadas; nunca se insertan en el historial de Windows.

Rutas: inicio, funciones, cómo funciona, biblioteca, estadísticas, historias, privacidad, descargar, requisitos, soporte con nueve artículos, novedades con notas 0.1.0, estado y páginas legales.

## Cloudflare

`web/wrangler.jsonc` configura el despliegue estático. No contiene secretos. La vista previa usa un nombre independiente del Worker `moodm-web` que ya existía en la cuenta.

```powershell
cd web
npm run build
npm run deploy
```

La sincronización de la app no está conectada. La cola SQLite prepara datos locales para una fase posterior; no hay un Worker de ingestión ni cuentas creadas por este MVP.

## Validación y límites

Ver [FRONTEND.md](docs/FRONTEND.md), [VALIDACION.md](docs/VALIDACION.md) y [ARQUITECTURA.md](docs/ARQUITECTURA.md).

El origen y el prompt de la imagen generada están en [IMAGEN.md](docs/IMAGEN.md).

Se validaron catorce pruebas automáticas del motor/datos, una prueba real GSMTC controlada, el arranque WinUI y la compilación de la web. Falta la prueba prolongada con cada reproductor real. MSIX firmado, bandeja, inicio automático, biblioteca enriquecida, historias, IA y sincronización son fases siguientes.

La página de descarga no anuncia un instalador firmado inexistente. El ejecutable local es portable, de desarrollo y sin firma.


## Actualización 0.3
Acceso por cuenta, icono de Moodm y cliente nativo de iPhone: consulta [las notas](docs/ACTUALIZACION-0.3.md), [cuentas](accounts/README.md) y [iPhone](mobile/README.md).

## Actualización 0.4
Biblioteca, géneros, estadísticas, temas, idiomas y foto local de perfil en Windows: [notas de la versión](docs/ACTUALIZACION-0.4.md).
