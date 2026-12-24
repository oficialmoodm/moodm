# Undertone — Motor de Inteligencia Artificial Musical (100% Open-Source)

Backend de IA musical de código abierto + demo web interactiva para **Undertone** (*"Aprende. Toca. Entiende. Crea."*).

## Qué incluye este módulo

1. **Analizador de Canciones (`POST /api/v1/analyze` y `POST /api/v1/analyze/demo`)**
   - Decodificación universal de audio (`WAV`, `MP3`, `OGG`, `WebM`, `M4A`, `FLAC`) vía `ffmpeg` + ruta rápida nativa para `WAV`.
   - Estimación de **BPM** y compás (flujo espectral + autocorrelación ponderada).
   - Detección de **tonalidad** (Krumhansl-Schmuckler sobre cromagrama).
   - **Detección de acordes** con línea de tiempo y extracción de progresión principal (96 plantillas de acordes: mayores, menores, `7`, `m7`, `maj7`, `sus2`, `sus4`, `dim`).
   - **Detección de instrumentos** (perfil espectral HPSS CPU-ready + adaptador opcional open-source HuggingFace `Bhaveen/Musical-Instrument-Classification`).
   - **Segmentación automática** por secciones (Intro, Verso, Coro, Outro) y picos de waveform.

2. **Práctica Interactiva y Afinador (`POST /api/v1/detect-pitch`, `POST /api/v1/detect-chord`, `POST /api/v1/practice/evaluate`)**
   - Afinador monofónico con algoritmo **YIN** (frecuencia exacta, nota en inglés/español y desviación en cents) + adaptador opcional open-source **CREPE**.
   - Evaluación de práctica: compara el audio grabado por el usuario contra un acorde objetivo (`Am7`, `C`, `G`, `F`, etc.), detecta notas faltantes o cuerdas rozadas y genera coaching técnico.

3. **Tutor Musical IA 100% Código Abierto (`POST /api/v1/tutor/chat`)**
   - **Ollama local (recomendado):** detecta automáticamente modelos open-source como `qwen2.5:3b` o `llama3.2:3b` en `http://127.0.0.1:11434` sin API keys ni costos.
   - **HuggingFace Transformers local:** ejecuta modelos open-source como `Qwen/Qwen2.5-0.5B-Instruct` directamente con PyTorch (`TUTOR_PROVIDER=huggingface`).
   - **Servidores Open-Source compatibles:** soporta **LM Studio**, **vLLM** o **llama.cpp** (`OPEN_LLM_BASE_URL`).
   - **Motor de teoría musical integrado:** fallback inmediato sin internet cuando Ollama aún no está iniciado.

4. **Biblioteca Inteligente de Acordes (`GET /api/v1/theory/chord/{symbol}`)**
   - Notas, intervalos, inversiones, digitaciones para guitarra y piano, carácter emocional y progresiones sugeridas.

5. **Demo Web Interactiva (`GET /`)**
   - Interfaz oscura premium de **Undertone** para probar el analizador, micrófono, afinador, tutor IA open-source y explorador de acordes desde el navegador.

---

## Cómo ejecutarlo ahora mismo

```powershell
cd undertone/services/music-ai
uvicorn app.main:app --reload --port 8000
```

Luego abre en tu navegador:
- **Demo Web Interactiva:** http://127.0.0.1:8000
- **Documentación OpenAPI / Swagger:** http://127.0.0.1:8000/docs

### Activar el LLM Open-Source completo con Ollama (ya instalado en tu equipo)

```powershell
ollama serve
ollama pull qwen2.5:3b
```

Undertone detectará automáticamente Ollama en `http://127.0.0.1:11434` sin necesidad de reiniciar ni configurar claves privadas.

### Ejecutar pruebas automatizadas

```powershell
cd undertone/services/music-ai
python -m pytest -v
```

### Stack completo con Docker (FastAPI + Ollama + Redis)

```powershell
cd undertone
docker compose up --build
```
