# Moodm 0.6 — Atmósfera (9 octubre 2026)

La aplicación Windows sigue usando WinUI 3 y C#. El visualizador se abre desde Inicio → Ahora escuchando → Abrir visualizador, con Ctrl+Shift+V o ejecutando `Moodm.App.exe --visualizer`.

## Funcionamiento

- Ventana independiente; F11 alterna pantalla completa. Esc sale de pantalla completa o cierra la ventana. Opciones permite moverla al siguiente monitor y reducir el movimiento.
- WASAPI loopback mediante NAudio 2.2.1 captura la salida predeterminada únicamente mientras está abierto el visualizador. Incluye todo el audio de esa salida, no solo la aplicación cuyos metadatos muestra Moodm.
- FFT de 2048 muestras con ventana Hann, 96 bandas logarítmicas entre 20 Hz y 16 kHz (limitadas por Nyquist), ataque y caída diferentes. Se analiza cada canal por separado para evitar cancelaciones estéreo. En 44.1/48 kHz produce aproximadamente 30 análisis por segundo.
- Las muestras se procesan en memoria, se sobrescriben y se descartan al cerrar. No se guardan ni se envían a Cloudflare. Solo las intensidades llegan al renderizador.
- Cuatro curvas suavizadas con estelas temporales. Sin audio las intensidades se disipan y queda una respiración mínima explícitamente indicada como espera. Movimiento reducido elimina rotación y respiración.
- Metadatos reales desde el agente existente. Portada local reducida, desenfocada y enmascarada; extracción de hasta seis grupos de color, fondo oscuro, onda mezclada con blanco y transición de dos segundos. Caché de paletas en memoria limitada a 128 portadas; no se ha añadido caché SQLite.
- Si cambia o desaparece el dispositivo de audio, se informa al usuario para cerrar y reabrir el visualizador. No usa micrófono ni se integra con WorkerW.

## Validación

21 pruebas .NET superadas (incluye tonos graves/medios/agudos a 44.1 y 48 kHz, RMS, silencio y valores no finitos). Captura real comprobada durante tres segundos: 89 consultas con audio y sin error de WASAPI. Compilación WinUI Release sin errores.

La inspección visual automatizada quedó bloqueada por un error de identidad de ventana en la herramienta de control de Windows. La comprobación visual final y el cambio físico entre monitores requieren prueba manual. Esta versión es una distribución portable local; no supone una publicación nueva en la web ni una versión firmada.

Implementación basada en la [documentación oficial de NAudio](https://github.com/naudio/NAudio/blob/main/Docs/WasapiLoopbackCapture.md) y los [pinceles radiales de WinUI](https://learn.microsoft.com/windows/windows-app-sdk/api/winrt/microsoft.ui.xaml.media.radialgradientbrush).
