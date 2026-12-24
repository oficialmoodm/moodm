'use client';

import React from 'react';
import Link from 'next/link';
import { FEATURES_LIST } from '../lib/features';
import FeatureSticker from './FeatureSticker';

const INTELLIGENCE_SUITE: Array<{
  code: string;
  priority: string;
  id: string;
  title: string;
  summary: string;
  example: string;
  mechanics: string;
}> = [
  {
    code: '01',
    priority: 'Prioridad alta',
    id: 'moodm-dj',
    title: 'Moodm DJ',
    summary: 'Un DJ inteligente capaz de crear sesiones musicales personalizadas a partir de lenguaje natural.',
    example: 'El usuario puede escribir: «Ponme hip-hop tranquilo, similar a A$AP Rocky, para escuchar de madrugada».',
    mechanics:
      'La IA analiza el catálogo disponible, selecciona canciones compatibles por tempo, atmósfera y timbre, organiza su orden de transición y explica por qué eligió cada pista.',
  },
  {
    code: '02',
    priority: 'Narrativa anual',
    id: 'replay-intelligence',
    title: '02. Crónica Replay',
    summary: 'No se limita a contadores sueltos: agrupa hábitos horarios, artistas y capítulos de tu año musical con datos locales.',
    example:
      '«En octubre escuchaste más música durante la madrugada y descubriste nuevos artistas de hip-hop alternativo».',
    mechanics:
      'Cruza horarios de escucha, cambios de energía y exploración de géneros para redactar capítulos personalizados dentro de tu Replay.',
  },
  {
    code: '03',
    priority: 'Comprensión y aprendizaje',
    id: 'lyrics-intelligence',
    title: '03. Pronunciación y traducción de letras',
    summary: 'Traduce versos y genera guías de pronunciación para seguir letras durante la escucha.',
    example:
      'Guía fonética por línea y traducción bilingüe sincronizada dentro del reproductor.',
    mechanics:
      'Trabaja con letras sincronizadas cuando están disponibles para la canción y guarda copias en caché local.',
  },
  {
    code: '04',
    priority: 'Paisaje emocional',
    id: 'estadisticas',
    title: '04. Moodm Pulse',
    summary: ' Analiza energía, valencia y sesiones recientes para mapear tu estado sonoro y registrar notas en tu diario musical.',
    example:
      '«Tu escucha nocturna combina R&B introspectivo y electrónica suave; genera una mezcla Mood Shift sin repeticiones».',
    mechanics:
      'Calcula vectores emocionales locales, conserva tu Mood Journal en SQLite y arma transiciones progresivas de ánimo.',
  },
  {
    code: '05',
    priority: 'Afinidad sonora',
    id: 'descubrimiento-inteligente',
    title: '05. Descubrimiento musical',
    summary: 'Propone artistas y mezclas afines a partir de tus géneros, historial y horario de escucha.',
    example:
      '«Si te gusta la producción experimental de TESTING, explora artistas de escenas afines».',
    mechanics:
      'Ponderación determinista basada en tus sesiones reales, energía estimada y horario habitual, sin depender de tendencias comerciales.',
  },
  {
    code: '06',
    priority: 'Curaduría de archivo',
    id: 'biblioteca-inteligente',
    title: '06. Organización de biblioteca',
    summary: 'Ordena tu colección local, limpia títulos del sistema y consulta metadatos y portadas.',
    example:
      'Visualiza energía, tempo y tonalidad estimada en Undertone junto con tu historial consolidado.',
    mechanics:
      'Combina normalización de sesiones en tu equipo, análisis local Web Audio en Undertone y consulta opcional de metadatos.',
  },
];

const CAPABILITY_PILLARS = [
  {
    capability: 'Aprendizaje con letras',
    description: 'Explicar expresiones, gramática, referencias culturales y pronunciación en contexto.',
  },
  {
    capability: 'Identificación de audio',
    description: 'Reconocer archivos musicales sin etiquetar y proponer metadatos verificados.',
  },
  {
    capability: 'Explicación de estadísticas',
    description: 'Interpretar datos, horarios y tendencias de escucha del usuario con narrativa clara.',
  },
];

const LOCAL_TECH_STACK = [
  {
    tech: 'Ollama (opcional)',
    utility: 'Generar resúmenes de texto breves localmente cuando el usuario lo instala y activa.',
  },
  {
    tech: 'Web Audio / YIN / FFT',
    utility: 'Estimar tempo (BPM), tonalidad y energía espectral directamente en Undertone.',
  },
  {
    tech: 'Afinidad por historial y tono',
    utility: 'Calcular afinidad entre pistas por géneros, horario, repeticiones y tiempo real escuchado.',
  },
  {
    tech: 'Last.fm / AcoustID',
    utility: 'Consultar metadatos y portadas públicas a través del servicio dedicado de Moodm.',
  },
  {
    tech: 'Almacenamiento local',
    utility: 'Conservar historial, métricas de escucha, metadatos y preferencias directamente en tu equipo.',
  },
];

export default function FeaturesHubView() {
  return (
    <div className="campaign-root sticker-hub">
      <nav aria-label="Principal">
        <div className="inner">
          <Link href="/" className="brand">
            moodm<span className="dot">.</span>
          </Link>
          <div className="links">
            <Link href="/experiencia/">Experiencia</Link>
            <Link href="/funciones/" aria-current="page">Funciones</Link>
            <Link href="/artistas">Artistas</Link>
            <Link href="/replay">Replay</Link>
            <Link href="/playlists">Playlists</Link>
          </div>
          <Link href="/descargar" className="cta">
            Descargar
          </Link>
        </div>
      </nav>

      <main>
        <span className="eyebrow">Catálogo de Funciones · Moodm v15.13.9 PULSE</span>
        <h1>Todo el sistema presentado con claridad y profundidad.</h1>
        <p>
          Descubre la reproducción, el widget, las letras y tu archivo musical en demostraciones animadas
          creadas para cada sección. Las vistas previas utilizan datos de ejemplo.
        </p>

        <div className="sticker-grid">
          {FEATURES_LIST.map((feature) => (
            <article key={feature.slug} style={{ padding: '24px', borderRadius: '22px', background: '#0d0f12', border: '1px solid rgba(255,255,255,0.1)' }}>
              <div style={{ marginBottom: '16px' }}>
                <FeatureSticker slug={feature.slug} compact />
              </div>
              <span className="eyebrow" style={{ color: '#8e9198' }}>
                {feature.num} · {feature.eyebrow}
              </span>
              <h2 style={{ fontSize: '22px', margin: '8px 0 6px', color: '#ffffff' }}>{feature.title}</h2>
              <p style={{ color: '#a0a3a8', fontSize: '13px', lineHeight: 1.6, marginBottom: '16px' }}>{feature.subtitle}</p>
              <Link href={`/${feature.slug}`} style={{ color: '#ffffff', fontSize: '13px', fontWeight: 600 }}>Explorar apartado →</Link>
            </article>
          ))}
        </div>

        <section className="ai-suite-section" id="inteligencia">
          <span className="eyebrow">Arquitectura de Inteligencia Musical Local</span>
          <h2 style={{ fontSize: 'clamp(34px, 4.6vw, 64px)', letterSpacing: '-0.04em', margin: '18px 0' }}>
            Inteligencia diseñada para entender tu música, no solo reproducirla.
          </h2>
          <p style={{ maxWidth: 740, color: '#b4b8c0', lineHeight: 1.8 }}>
            Seis módulos de inteligencia musical que combinan comprensión de lenguaje, paisaje emocional Pulse, análisis acústico y búsqueda
            de afinidad directamente en tu equipo, sin enviar tu historial ni tus audios a la nube.
          </p>

          <div className="ai-suite-grid">
            {INTELLIGENCE_SUITE.map((item) => (
              <article key={item.id} className="ai-suite-card">
                <FeatureSticker slug={item.id} compact />
                <span className="ai-suite-badge">
                  {item.code} · {item.priority}
                </span>
                <h3 style={{ fontSize: 28, margin: '8px 0 10px', color: '#f7f4ee' }}>{item.title}</h3>
                <p style={{ color: '#dcd9d0', lineHeight: 1.7, margin: '0 0 14px' }}>{item.summary}</p>
                <p
                  style={{
                    padding: '14px 16px',
                    borderRadius: 14,
                    background: 'rgba(234, 211, 175, 0.07)',
                    border: '1px solid rgba(234, 211, 175, 0.2)',
                    color: '#ead3af',
                    fontSize: 14,
                    lineHeight: 1.6,
                    margin: '0 0 14px',
                  }}
                >
                  {item.example}
                </p>
                <p style={{ color: '#9fa2a8', fontSize: 14, lineHeight: 1.7, margin: 0 }}>{item.mechanics}</p>
              </article>
            ))}
          </div>

          <div className="ai-tech-table-wrap">
            <span className="eyebrow">Capacidades Aplicadas & Stack Local</span>
            <h3 style={{ fontSize: 28, margin: '14px 0 10px', color: '#f7f4ee' }}>
              No necesitas entrenar un modelo desde cero. Puedes combinar diferentes tecnologías.
            </h3>
            <p style={{ color: '#a5a8ad', lineHeight: 1.7, maxWidth: 760 }}>
              Moodm integra motores especializados de código abierto que se ejecutan localmente para ofrecer respuestas
              rápidas, análisis acústico local y control sobre tu biblioteca.
            </p>

            <table className="ai-tech-table">
              <thead>
                <tr>
                  <th>Capacidad</th>
                  <th>Descripción</th>
                </tr>
              </thead>
              <tbody>
                {CAPABILITY_PILLARS.map((c) => (
                  <tr key={c.capability}>
                    <td>
                      <strong>{c.capability}</strong>
                    </td>
                    <td>{c.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <table className="ai-tech-table" style={{ marginTop: 24 }}>
              <thead>
                <tr>
                  <th>Tecnología</th>
                  <th>Utilidad en Moodm</th>
                </tr>
              </thead>
              <tbody>
                {LOCAL_TECH_STACK.map((s) => (
                  <tr key={s.tech}>
                    <td>
                      <strong>{s.tech}</strong>
                    </td>
                    <td>{s.utility}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="mm-footer">
        <Link href="/" className="mm-logo">moodm.</Link>
        <span>Tu música, con atmósfera y memoria · v15.13.9 PULSE</span>
        <Link href="/artistas">Artistas</Link>
        <Link href="/replay">Replay</Link>
        <Link href="/soporte">Soporte</Link>
        <Link href="/privacidad">Privacidad</Link>
        <Link href="/terminos">Términos</Link>
        <Link href="/descargar">Descargar</Link>
        <small>© 2026 Moodm · Windows 10 (2004+) / Windows 11 (64 bits)</small>
      </footer>
    </div>
  );
}
