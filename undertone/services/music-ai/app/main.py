from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.api.routes import router as ai_router
from app.config import ROOT_DIR

app = FastAPI(
    title="Undertone — Motor de Inteligencia Artificial Musical (Open-Source)",
    description=(
        "Backend de IA musical 100% código abierto para Undertone: análisis de canciones "
        "(BPM, tonalidad, acordes, instrumentos y secciones), afinador/pitch, "
        "evaluación de práctica con micrófono y Tutor Musical IA open-source (Ollama / HuggingFace)."
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ai_router)

DEMO_INDEX = ROOT_DIR / "apps" / "demo-web" / "index.html"


@app.get("/", include_in_schema=False)
async def serve_demo_web():
    if DEMO_INDEX.exists():
        return FileResponse(DEMO_INDEX)
    return {
        "message": "Undertone Music AI está activo. Abre /docs para ver los endpoints de la API.",
        "docs": "/docs",
    }
