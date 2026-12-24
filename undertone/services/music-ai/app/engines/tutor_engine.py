from __future__ import annotations

import asyncio
import json
import re
from typing import Any

import httpx

from app.config import settings
from app.core.music_theory import get_chord_info

SYSTEM_PROMPT = """Eres el Tutor Musical IA oficial de Undertone ("Aprende. Toca. Entiende. Crea.").
Tu misión es enseñar música de forma clara, cercana, motivadora y técnicamente precisa en español.
Reglas:
1. Adapta tus explicaciones al instrumento y nivel del estudiante.
2. Cuando hables de acordes, indica siempre sus notas (cifrado americano y español) y cómo suena emocionalmente.
3. Si recibes contexto de un análisis de canción o una evaluación de práctica, úsalo para dar feedback concreto y accionable.
4. Incluye siempre 1 o 2 ejercicios prácticos cortos (con BPM o repeticiones sugeridas).
5. Sé conciso, bien estructurado y fácil de leer."""

_HF_PIPELINE = None


async def chat_with_tutor(
    message: str,
    instrument: str = "guitarra",
    level: str = "principiante",
    context: dict[str, Any] | None = None,
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Route tutoring request to open-source LLMs (Ollama, HuggingFace, vLLM/LM Studio) or built-in music theory fallback."""
    pref = settings.tutor_provider.lower().strip()
    context_block = ""
    if context:
        context_block = f"\n\n[Contexto musical actual de la app Undertone]:\n{json.dumps(context, ensure_ascii=False)}"

    user_prompt = (
        f"Instrumento del estudiante: {instrument} | Nivel: {level}.{context_block}\n\n"
        f"Pregunta del estudiante: {message}"
    )

    # 1. Try local Ollama (100% open-source)
    if pref in ("auto", "ollama"):
        ollama_reply, model_used = await _call_ollama(user_prompt, history or [])
        if ollama_reply:
            return _format_response(ollama_reply, f"ollama:{model_used}", message, instrument)

    # 2. Try Open-Source OpenAI-compatible server (LM Studio, vLLM, llama.cpp)
    if pref in ("auto", "openai_compat") and settings.open_llm_base_url:
        compat_reply = await _call_openai_compat(user_prompt, history or [])
        if compat_reply:
            return _format_response(
                compat_reply, f"open-llm:{settings.open_llm_model}", message, instrument
            )

    # 3. Local HuggingFace Transformers (only when explicitly selected to avoid unexpected multi-GB downloads)
    if pref == "huggingface":
        hf_reply = await asyncio.to_thread(_call_hf_local, user_prompt, history or [])
        if hf_reply:
            return _format_response(hf_reply, f"huggingface:{settings.hf_local_model}", message, instrument)

    # 4. Built-in open-source music theory coach fallback (instant, offline, zero dependencies)
    reply, exercises, chords = _fallback_music_tutor(message, instrument, level, context)
    return {
        "reply": reply,
        "provider": "undertone-theory-fallback",
        "suggested_exercises": exercises,
        "related_chords": chords,
    }


async def get_tutor_status() -> dict[str, Any]:
    """Check which open-source tutor backend is currently reachable."""
    pref = settings.tutor_provider.lower().strip()
    if pref == "huggingface":
        return {"provider": f"huggingface:{settings.hf_local_model}", "open_source": True}

    if pref in ("auto", "ollama"):
        models = await _list_ollama_models()
        if models:
            selected = settings.ollama_model if settings.ollama_model in models else models[0]
            return {
                "provider": f"ollama:{selected}",
                "open_source": True,
                "ollama_models": models,
            }

    if pref in ("auto", "openai_compat") and settings.open_llm_base_url:
        return {"provider": f"open-llm:{settings.open_llm_model}", "open_source": True}

    return {
        "provider": "undertone-theory-fallback",
        "open_source": True,
        "hint": f"Inicia Ollama y ejecuta `ollama pull {settings.ollama_model}` para activar el LLM open-source completo.",
    }


async def _list_ollama_models() -> list[str]:
    url = f"{settings.ollama_base_url.rstrip('/')}/api/tags"
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                return []
            data = resp.json()
            return [m.get("name", "") for m in data.get("models", []) if m.get("name")]
    except Exception:
        return []


async def _call_ollama(user_prompt: str, history: list[dict[str, str]]) -> tuple[str | None, str]:
    models = await _list_ollama_models()
    if not models:
        return None, settings.ollama_model

    model_name = settings.ollama_model if settings.ollama_model in models else models[0]
    url = f"{settings.ollama_base_url.rstrip('/')}/api/chat"
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for item in history[-6:]:
        messages.append({"role": item.get("role", "user"), "content": item.get("content", "")})
    messages.append({"role": "user", "content": user_prompt})

    payload = {
        "model": model_name,
        "messages": messages,
        "stream": False,
        "options": {"temperature": 0.65, "num_predict": 600},
    }
    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            content = data.get("message", {}).get("content", "").strip()
            return (content or None), model_name
    except Exception:
        return None, model_name


async def _call_openai_compat(user_prompt: str, history: list[dict[str, str]]) -> str | None:
    url = f"{settings.open_llm_base_url.rstrip('/')}/v1/chat/completions"
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for item in history[-6:]:
        messages.append({"role": item.get("role", "user"), "content": item.get("content", "")})
    messages.append({"role": "user", "content": user_prompt})

    payload = {
        "model": settings.open_llm_model,
        "messages": messages,
        "temperature": 0.65,
        "max_tokens": 600,
    }
    headers = {}
    if settings.open_llm_api_key:
        headers["Authorization"] = f"Bearer {settings.open_llm_api_key}"
    try:
        async with httpx.AsyncClient(timeout=35.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"].strip()
    except Exception:
        return None


def _call_hf_local(user_prompt: str, history: list[dict[str, str]]) -> str | None:
    global _HF_PIPELINE
    try:
        from transformers import pipeline  # type: ignore

        if _HF_PIPELINE is None:
            _HF_PIPELINE = pipeline(
                "text-generation",
                model=settings.hf_local_model,
                device_map="auto",
            )
        messages = [{"role": "system", "content": SYSTEM_PROMPT}]
        for item in history[-4:]:
            messages.append({"role": item.get("role", "user"), "content": item.get("content", "")})
        messages.append({"role": "user", "content": user_prompt})

        out = _HF_PIPELINE(messages, max_new_tokens=320, do_sample=True, temperature=0.65)
        generated = out[0]["generated_text"]
        if isinstance(generated, list) and generated:
            return str(generated[-1].get("content", "")).strip() or None
        return str(generated).strip() or None
    except Exception:
        return None


def _format_response(reply: str, provider: str, message: str, instrument: str) -> dict[str, Any]:
    found_chords = _extract_chords_from_text(message + " " + reply)
    return {
        "reply": reply,
        "provider": provider,
        "suggested_exercises": [
            f"Practica 2 minutos con metrónomo a 72 BPM en {instrument}",
            "Cambia entre los acordes mencionados sin perder el pulso",
        ],
        "related_chords": found_chords[:5],
    }


def _extract_chords_from_text(text: str) -> list[str]:
    matches = re.findall(r"\b([A-G][#b]?(?:maj7|m7|dim|aug|sus2|sus4|add9|m|7)?)\b", text)
    seen: list[str] = []
    for m in matches:
        if m not in seen:
            seen.append(m)
    return seen


def _fallback_music_tutor(
    message: str,
    instrument: str,
    level: str,
    context: dict[str, Any] | None,
) -> tuple[str, list[str], list[str]]:
    msg_low = message.lower()

    chord_matches = re.findall(r"\b([A-G][#b]?(?:maj7|m7|dim|aug|sus2|sus4|add9|m|7)?)\b", message)
    if chord_matches:
        try:
            info = get_chord_info(chord_matches[0])
            notes_pairs = ", ".join(f"{en} ({es})" for en, es in zip(info["notes"], info["notes_es"]))
            progs = " | ".join(info["common_progressions"][:2])
            reply = (
                f"**{info['symbol']}** es un acorde **{info['quality_es']}**.\n\n"
                f"• **Notas:** {notes_pairs} (fórmula: {' - '.join(info['intervals'])}).\n"
                f"• **Carácter:** {info['mood']}\n"
                f"• **En {instrument}:** "
                + (
                    f"toca las notas {' - '.join(info['piano_notes'])} con la mano derecha y el bajo en {info['root']} con la izquierda."
                    if "piano" in instrument.lower()
                    else f"asegúrate de dejar sonar limpias todas las notas del acorde ({' - '.join(info['notes'])}), arqueando los dedos para no apagar cuerdas adyacentes."
                )
                + f"\n• **Progresiones donde brilla:** `{progs}`."
            )
            exercises = [
                f"Toca {info['symbol']} arpegiado nota por nota 5 veces lentas",
                f"Practica la progresión {info['common_progressions'][0]} a 75 BPM durante 3 minutos",
            ]
            return reply, exercises, [info["symbol"], *info["common_progressions"][0].split(" - ")[:3]]
        except Exception:
            pass

    if context and ("bpm" in context or "main_progression" in context):
        key_es = context.get("key_es", context.get("key", "La Menor"))
        bpm = context.get("bpm", 90)
        prog = context.get("main_progression", ["Am", "F", "C", "G"])
        prog_str = " → ".join(prog) if prog else "Am → F → C → G"
        slow_bpm = max(55, int(round(float(bpm) * 0.75)))
        reply = (
            f"Con base en el análisis de tu canción (**{key_es}**, **{bpm} BPM**), "
            f"la progresión principal es **{prog_str}**.\n\n"
            f"Para dominarla en **{instrument}** (nivel {level}):\n"
            f"1. Empieza en modo lento a **{slow_bpm} BPM** marcando solo 1 rasgueo/acorde por compás.\n"
            f"2. Practica el cambio más difícil de la progresión aislado durante 60 segundos.\n"
            f"3. Cuando logres 4 vueltas seguidas sin pausa, sube gradualmente hasta **{bpm} BPM**."
        )
        return (
            reply,
            [
                f"Bucle lento de {prog_str} a {slow_bpm} BPM",
                f"Cambios aislados entre los dos primeros acordes a {slow_bpm} BPM",
            ],
            prog[:4],
        )

    if any(k in msg_low for k in ("cambio", "lento", "ritmo", "bpm", "metrónomo", "metronomo")):
        reply = (
            f"Para acelerar tus cambios de acorde en **{instrument}** sin perder el ritmo:\n\n"
            f"1. **Regla del dedo guía:** busca si algún dedo se queda en la misma cuerda/tecla (por ejemplo, entre **Am7** y **C** el dedo índice permanece en Do).\n"
            f"2. **Anticipación:** empieza a mover la mano en la última corchea antes del siguiente compás.\n"
            f"3. **Reto 1 minuto:** pon el metrónomo en 70 BPM y cuenta cuántos cambios limpios logras entre `Am → C → G → F`."
        )
        return (
            reply,
            ["Reto de cambios Am7 ↔ C durante 1 minuto a 70 BPM", "Rasgueo constante de negras con metrónomo"],
            ["Am7", "C", "G", "F"],
        )

    reply = (
        f"¡Hola! Soy tu **Tutor Musical IA Open-Source de Undertone** para **{instrument}** (nivel *{level}*).\n\n"
        f"Puedo ayudarte a:\n"
        f"• Entender cualquier acorde (prueba preguntarme: *«¿Qué notas tiene Am7 y cómo se usa?»*).\n"
        f"• Corregir tus cambios de acorde y ritmo.\n"
        f"• Explicar la armonía de cualquier canción que analices en el **Analizador IA**.\n\n"
        f"*(Tip: tienes Ollama instalado — inicia Ollama y ejecuta `ollama pull {settings.ollama_model}` para activar el modelo open-source generativo local sin API keys).* "
    )
    return (
        reply,
        ["Explora el acorde Am7 y sus inversiones", "Analiza la canción demo en el Analizador IA"],
        ["Am7", "Fmaj7", "C", "G"],
    )
