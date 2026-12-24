# Moodm 0.6.1 — Inicio atmosférico

10 de octubre de 2026.

La pantalla Inicio sustituye el fondo plano por cuatro campos de gradientes radiales animados y una textura difusa extraída de la portada real. Las tarjetas principales son translúcidas y sus bordes y la barra de reproducción adoptan la paleta del álbum. Conserva los datos reales y la navegación.

La transición entre portadas dura 2,2 segundos. Sin portada utiliza la paleta neutra. Compatible con temas claro y oscuro. El movimiento se detiene en pausa, respeta la opción de animaciones de Windows y el temporizador se detiene fuera de Inicio, al minimizar y al cerrar. No inicia captura de audio: es movimiento ambiental, no un espectro ni una reacción a frecuencias. El visualizador independiente conserva su captura WASAPI.

Implementado con gradientes, texturas y transformaciones WinUI; efecto visual tipo shader, sin un shader HLSL personalizado. No añade paquetes ni conexiones de red.

Distribución local: `windows/release-0.6.1/Moodm.App.exe`, con su carpeta completa y `agent/`. No modifica la instalación existente ni publica automáticamente la web. Compilación Release validada; revisión visual manual pendiente.
