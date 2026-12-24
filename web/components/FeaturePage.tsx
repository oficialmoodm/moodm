'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { 
  Download, 
  ShieldCheck, 
  Sliders, 
  Cpu, 
  AudioLines, 
  Layers, 
  ArrowRight, 
  Monitor,
  Check,
  Copy
} from 'lucide-react';
import { getFeatureBySlug, type FeatureSlug } from '../lib/features';
import FeatureDetailView from './FeatureDetailView';
import FeaturesHubView from './FeaturesHubView';
import { AutoStickerVideo } from './AutoStickerVideo';

export function FeaturePage({
  section,
  slug,
}: {
  section?: string;
  slug?: FeatureSlug;
}) {
  const [downloadStarted, setDownloadStarted] = useState(false);
  const [copiedSha, setCopiedSha] = useState(false);
  const target = (section || slug || 'experiencia').toLowerCase();

  if (target === 'funciones') {
    return <FeaturesHubView />;
  }

  if (target === 'replay') {
    const replayChapters = [
      {
        code: 'CAPÍTULO 01 · OCTUBRE & MADRUGADA',
        title: 'Arquitectura del Insomnio',
        narrative:
          '«En octubre escuchaste más música durante la madrugada y descubriste nuevos artistas de hip-hop alternativo».',
        metric: 'Patrón horario calculado con tu historial local',
      },
      {
        code: 'CAPÍTULO 02 · TRANSICIÓN ACÚSTICA',
        title: 'Del Pulso Denso al Minimalismo Vocal',
        narrative:
          'Evolución progresiva desde percusiones de 132 BPM hacia producciones atmosféricas con mayor presencia vocal y sintetizadores analógicos.',
        metric: 'Estimación local de BPM y tonalidad (ejemplo)',
      },
      {
        code: 'CAPÍTULO 03 · FIDELIDAD DE OBRA',
        title: 'Escucha de Álbum Completo',
        narrative:
          '47 sesiones nocturnas reproduciendo obras completas de principio a fin sin omitir pistas intermedias.',
        metric: 'Sesiones completas verificadas (>= 80 %)',
      },
      {
        code: 'CAPÍTULO 04 · ARTISTA INSIGNIA',
        title: 'Constancia y Primera Escucha',
        narrative:
          'Registro exacto del día en que descubriste a tus artistas principales y evolución mensual de tus géneros.',
        metric: 'Cronología local verificada (ejemplo)',
      },
      {
        code: 'CAPÍTULO 05 · PÓSTER EDITORIAL',
        title: 'Resumen Anual Compartible',
        narrative:
          'Síntesis visual de minutos netos, canciones clave y medallas desbloqueadas lista para guardar en alta resolución.',
        metric: 'Exportación local privada',
      },
    ];

    const intelligenceModules = [
      {
        code: '01 · PRIORIDAD ALTA',
        title: 'Moodm DJ',
        subtitle: 'Un DJ inteligente capaz de crear sesiones musicales personalizadas',
        prompt: '«Ponme hip-hop tranquilo, similar a A$AP Rocky, para escuchar de madrugada»',
        body:
          'La IA analiza el catálogo disponible, selecciona canciones compatibles y organiza su orden. También explica por qué eligió cada pista según tempo, timbre y afinidad vectorial.',
        specs: ['Selección contextual por estado de ánimo y horario', 'Ordenamiento armónico de BPM y energía', 'Justificación transparente de cada canción elegida'],
      },
      {
        code: '02 · CRÓNICA ANUAL',
        title: '02. Crónica Replay',
        subtitle: 'Capítulos mensuales y anuales construidos con tu historial real',
        prompt: 'Ejemplo: «En octubre escuchaste más música durante la madrugada»',
        body:
          'Resume horarios, artistas, álbumes y géneros de tu historial real dentro de tu equipo, organizando los capítulos de tu Replay anual.',
        specs: ['Detección de hábitos horarios y estacionales', 'Capítulos calculados en tu equipo', 'Opcionalmente resumido en texto con Ollama'],
      },
      {
        code: '03 · COMPRENSIÓN LINGÜÍSTICA',
        title: '03. Pronunciación y traducción de letras',
        subtitle: 'Traducciones bilingües y apoyo fonético por verso',
        prompt: 'Guía fonética y traducción sincronizada durante la reproducción',
        body:
          'Ofrece traducción natural y guía de pronunciación sobre letras sincronizadas cuando están disponibles para la pista activa.',
        specs: ['Traducción sincronizada línea por línea', 'Guía fonética de lectura en voz alta', 'Almacenamiento en caché local de letras'],
      },
      {
        code: '04 · PAISAJE EMOCIONAL',
        title: '04. Moodm Pulse',
        subtitle: 'Mapa anímico interactivo, diario musical y mezclas Mood Shift',
        prompt: '«Transición gradual desde melancolía nocturna hacia enfoque sereno»',
        body:
          'Evalúa energía, valencia y horarios de tus sesiones para visualizar tu pulso emocional, guardar reflexiones en tu diario y crear mezclas sin pistas repetidas.',
        specs: ['Diario anímico persistente en SQLite', 'Mezclas Mood Shift deduplicadas', 'Preescucha instantánea integrada'],
      },
      {
        code: '05 · AFINIDAD SONORA',
        title: '05. Descubrimiento musical',
        subtitle: 'Recomendaciones apoyadas en tus escuchas e historial de género',
        prompt: 'Ejemplo: «Si te gusta la producción experimental de TESTING...»',
        body:
          'Combina géneros, historial de reproducción, energía y horario habitual para proponer mezclas y artistas relacionados fuera de rankings comerciales.',
        specs: ['Ponderación por historial real y horario', 'Independiente de listas comerciales globales', 'Cruce por género, BPM y energía estimada'],
      },
      {
        code: '06 · CURADURÍA DE ARCHIVOS',
        title: '06. Organización de biblioteca',
        subtitle: 'Búsqueda de metadatos y ordenación local de archivos',
        prompt: 'Energía · Tempo · Historial · Metadatos',
        body:
          'Organiza tus sesiones y archivos locales, consulta portadas y géneros mediante servicios de catálogo cuando hay conexión y normaliza títulos del sistema.',
        specs: ['Consulta de metadatos y carátulas vía proxy', 'Deduplicación básica de micro-sesiones', 'Clasificación por género, tempo y energía en Undertone'],
      },
    ];

    const functionalRows = [
      { capability: 'Aprendizaje con letras', utility: 'Explicar expresiones, gramática y pronunciación' },
      { capability: 'Identificación de audio', utility: 'Reconocer archivos y proponer metadatos' },
      { capability: 'Explicación de estadísticas', utility: 'Interpretar datos y tendencias del usuario' },
    ];

    const techStackRows = [
      { tech: 'Ollama (opcional)', utility: 'Generar resúmenes de texto locales si el usuario lo instala' },
      { tech: 'Web Audio / YIN / FFT', utility: 'Estimar BPM, tonalidad y espectro directamente en Undertone' },
      { tech: 'Afinidad por historial y tono', utility: 'Ponderar mezclas por género, horario y repeticiones' },
      { tech: 'Last.fm / AcoustID', utility: 'Resolver metadatos y carátulas públicas desde el servicio Moodm' },
      { tech: 'Almacenamiento local', utility: 'Conservar historial, métricas y preferencias en tu equipo' },
    ];

    return (
      <div className="campaign-root feature-detail-root" style={{ background: '#090a0c', color: '#ffffff' }}>
        <nav aria-label="Principal">
          <div className="inner">
            <Link href="/" className="brand">
              moodm<span className="dot">.</span>
            </Link>
            <div className="links">
              <Link href="/experiencia">Experiencia</Link>
              <Link href="/funciones">Funciones</Link>
              <Link href="/artistas">Artistas</Link>
              <Link href="/replay">Replay</Link>
              <Link href="/playlists">Playlists</Link>
            </div>
            <Link href="/descargar" className="cta">
              Descargar Moodm
            </Link>
          </div>
        </nav>

        <section style={{ padding: '124px 0 96px', minHeight: '90vh' }}>
          <div className="wrap" style={{ maxWidth: 1180, margin: '0 auto' }}>
            {/* MONOCHROMATIC HERO HEADER */}
            <div style={{ textAlign: 'center', marginBottom: 56 }}>
              <span
                className="eyebrow"
                style={{
                  display: 'inline-block',
                  marginBottom: 14,
                  color: '#8e9198',
                  letterSpacing: '0.2em',
                  fontSize: '11px',
                  fontWeight: 600,
                }}
              >
                REPLAY 2026 · ARQUITECTURA MONOCROMÁTICA & IA LOCAL
              </span>
              <h1
                style={{
                  fontSize: 'clamp(36px, 5vw, 64px)',
                  letterSpacing: '-0.04em',
                  lineHeight: 1.04,
                  margin: '0 0 18px',
                  color: '#ffffff',
                }}
              >
                Tu año musical narrado con inteligencia local.
              </h1>
              <p
                style={{
                  maxWidth: 720,
                  margin: '0 auto',
                  color: '#a4a8b0',
                  lineHeight: 1.75,
                  fontSize: '17px',
                }}
              >
                Más allá de contadores simples: Replay reúne <strong style={{ color: '#ffffff' }}>Moodm DJ</strong>,{' '}
                <strong style={{ color: '#ffffff' }}>crónicas mensuales y anuales</strong>,{' '}
                <strong style={{ color: '#ffffff' }}>letras con traducción y pronunciación</strong> y análisis local en tu equipo.
              </p>
            </div>

            {/* TOP GRID: 9:16 MASTER VIDEO + CRÓNICA REPLAY */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
                gap: '32px',
                alignItems: 'start',
                marginBottom: '64px',
              }}
            >
              {/* Left: 9:16 Video Frame */}
              <div
                style={{
                  maxWidth: '420px',
                  width: '100%',
                  margin: '0 auto',
                  borderRadius: '28px',
                  overflow: 'hidden',
                  background: '#090a0c',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  boxShadow: '0 36px 110px -10px rgba(0, 0, 0, 0.92)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 22px',
                    background: '#111317',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                    fontSize: '11px',
                    letterSpacing: '0.16em',
                    textTransform: 'uppercase',
                    color: '#d0d4d8',
                    fontWeight: 600,
                  }}
                >
                  <span>REPLAY 2026 · 20s</span>
                  <span style={{ color: '#8e9198', letterSpacing: '0.06em' }}>5 CAPÍTULOS</span>
                </div>

                <AutoStickerVideo src="/media/features-v3/replay-portrait.mp4" poster="/media/features-v3/replay-portrait.jpg" portrait />

                <div
                  style={{
                    padding: '15px 22px',
                    background: '#0d0f12',
                    borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '12px',
                    color: '#a4a8b0',
                  }}
                >
                  <span>Película tipográfica · datos de ejemplo</span>
                  <Link
                    href="/descargar"
                    style={{
                      color: '#ffffff',
                      textDecoration: 'none',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <Download size={14} />
                    <span>Descargar para Windows</span>
                  </Link>
                </div>
              </div>

              {/* Right: Crónica Replay Narrative & Chapters */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div
                  style={{
                    padding: '32px',
                    borderRadius: '26px',
                    background: '#0d0f12',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                  }}
                >
                  <span
                    style={{
                      fontSize: '11px',
                      fontFamily: 'monospace',
                      letterSpacing: '0.18em',
                      color: '#8e9198',
                      textTransform: 'uppercase',
                      display: 'block',
                      marginBottom: '10px',
                    }}
                  >
                    02 · CRÓNICA REPLAY · CAPÍTULOS DE ESCUCHA
                  </span>
                  <h2 style={{ fontSize: 'clamp(24px, 3vw, 34px)', color: '#ffffff', margin: '0 0 12px', letterSpacing: '-0.02em' }}>
                    No limitarse a mostrar minutos y artistas.
                  </h2>
                  <p style={{ fontSize: '15px', color: '#a4a8b0', lineHeight: 1.7, margin: '0 0 22px' }}>
                    La IA descubre patrones reales en tu historial local y construye una narración editorial de tu año musical con títulos personalizados para cada capítulo.
                  </p>

                  <div
                    style={{
                      padding: '20px 22px',
                      borderRadius: '18px',
                      background: '#090a0c',
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      marginBottom: '22px',
                    }}
                  >
                    <small style={{ display: 'block', fontSize: '10px', fontFamily: 'monospace', letterSpacing: '0.18em', color: '#8e9198', marginBottom: '8px' }}>
                      EJEMPLO DE LECTURA GENERADA POR IA LOCAL
                    </small>
                    <p style={{ margin: 0, fontSize: '16px', fontStyle: 'italic', color: '#ffffff', lineHeight: 1.55 }}>
                      «En octubre escuchaste más música durante la madrugada y descubriste nuevos artistas de hip-hop alternativo».
                    </p>
                  </div>

                  <div style={{ display: 'grid', gap: '12px' }}>
                    {replayChapters.map((chap) => (
                      <div
                        key={chap.code}
                        style={{
                          padding: '18px 20px',
                          borderRadius: '18px',
                          background: 'rgba(255, 255, 255, 0.025)',
                          border: '1px solid rgba(255, 255, 255, 0.08)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '6px' }}>
                          <span style={{ fontSize: '10px', fontFamily: 'monospace', letterSpacing: '0.16em', color: '#8e9198' }}>
                            {chap.code}
                          </span>
                          <span
                            style={{
                              fontSize: '11px',
                              fontFamily: 'monospace',
                              color: '#d0d4d8',
                              padding: '3px 10px',
                              borderRadius: '999px',
                              border: '1px solid rgba(255, 255, 255, 0.14)',
                              background: '#090a0c',
                            }}
                          >
                            {chap.metric}
                          </span>
                        </div>
                        <strong style={{ display: 'block', fontSize: '17px', color: '#ffffff', marginBottom: '4px' }}>
                          {chap.title}
                        </strong>
                        <p style={{ margin: 0, fontSize: '13px', color: '#a4a8b0', lineHeight: 1.6 }}>
                          {chap.narrative}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* NUEVAS INTEGRACIONES DE MOODM INTELLIGENCE */}
            <div style={{ marginBottom: '64px' }}>
              <div style={{ marginBottom: '28px' }}>
                <span
                  style={{
                    fontSize: '11px',
                    fontFamily: 'monospace',
                    letterSpacing: '0.2em',
                    color: '#8e9198',
                    display: 'block',
                    marginBottom: '8px',
                  }}
                >
                  INTEGRACIONES NATIVAS EN REPLAY & BIBLIOTECA
                </span>
                <h2 style={{ fontSize: 'clamp(28px, 3.6vw, 44px)', color: '#ffffff', margin: 0, letterSpacing: '-0.03em' }}>
                  Seis módulos de inteligencia musical.
                </h2>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))',
                  gap: '20px',
                }}
              >
                {intelligenceModules.map((mod) => (
                  <article
                    key={mod.title}
                    style={{
                      padding: '28px',
                      borderRadius: '24px',
                      background: '#0d0f12',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '18px',
                    }}
                  >
                    <div>
                      <span
                        style={{
                          fontSize: '10px',
                          fontFamily: 'monospace',
                          letterSpacing: '0.18em',
                          color: '#d0d4d8',
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: '999px',
                          border: '1px solid rgba(255, 255, 255, 0.16)',
                          background: '#090a0c',
                          marginBottom: '14px',
                        }}
                      >
                        {mod.code}
                      </span>
                      <h3 style={{ fontSize: '24px', color: '#ffffff', margin: '0 0 6px', letterSpacing: '-0.02em' }}>
                        {mod.title}
                      </h3>
                      <p style={{ fontSize: '14px', color: '#d0d4d8', margin: '0 0 14px', fontWeight: 500 }}>
                        {mod.subtitle}
                      </p>

                      <div
                        style={{
                          padding: '14px 16px',
                          borderRadius: '14px',
                          background: '#090a0c',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          fontSize: '13px',
                          fontStyle: 'italic',
                          color: '#f2f4f6',
                          lineHeight: 1.5,
                          marginBottom: '14px',
                        }}
                      >
                        {mod.prompt}
                      </div>

                      <p style={{ fontSize: '14px', color: '#a4a8b0', lineHeight: 1.65, margin: 0 }}>
                        {mod.body}
                      </p>
                    </div>

                    <div
                      style={{
                        borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                        paddingTop: '14px',
                        display: 'grid',
                        gap: '8px',
                      }}
                    >
                      {mod.specs.map((spec) => (
                        <div
                          key={spec}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            fontSize: '12px',
                            color: '#d0d4d8',
                          }}
                        >
                          <Check size={14} style={{ color: '#ffffff', flexShrink: 0 }} />
                          <span>{spec}</span>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </div>

            {/* MATRIZ FUNCIONAL Y STACK TECNOLÓGICO LOCAL */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
                gap: '24px',
              }}
            >
              {/* Tabla 1: Capacidades Funcionales */}
              <div
                style={{
                  padding: '30px',
                  borderRadius: '24px',
                  background: '#0d0f12',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                }}
              >
                <span
                  style={{
                    fontSize: '10px',
                    fontFamily: 'monospace',
                    letterSpacing: '0.18em',
                    color: '#8e9198',
                    display: 'block',
                    marginBottom: '8px',
                  }}
                >
                  APLICACIÓN DIRECTA EN EL REPRODUCTOR
                </span>
                <h3 style={{ fontSize: '22px', color: '#ffffff', margin: '0 0 18px' }}>
                  Capacidades de interpretación y análisis
                </h3>

                <div
                  style={{
                    borderRadius: '16px',
                    overflow: 'hidden',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                  }}
                >
                  {functionalRows.map((row, idx) => (
                    <div
                      key={row.capability}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1.35fr',
                        gap: '16px',
                        padding: '15px 18px',
                        background: idx % 2 === 0 ? '#090a0c' : '#111318',
                        borderBottom: idx < functionalRows.length - 1 ? '1px solid rgba(255, 255, 255, 0.08)' : 'none',
                      }}
                    >
                      <strong style={{ fontSize: '13px', color: '#ffffff' }}>{row.capability}</strong>
                      <span style={{ fontSize: '13px', color: '#a4a8b0' }}>{row.utility}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tabla 2: Stack Tecnológico Local */}
              <div
                style={{
                  padding: '30px',
                  borderRadius: '24px',
                  background: '#0d0f12',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                }}
              >
                <span
                  style={{
                    fontSize: '10px',
                    fontFamily: 'monospace',
                    letterSpacing: '0.18em',
                    color: '#8e9198',
                    display: 'block',
                    marginBottom: '8px',
                  }}
                >
                  NO NECESITAS ENTRENAR UN MODELO DESDE CERO
                </span>
                <h3 style={{ fontSize: '22px', color: '#ffffff', margin: '0 0 18px' }}>
                  Tecnología y utilidad en Moodm
                </h3>

                <div
                  style={{
                    borderRadius: '16px',
                    overflow: 'hidden',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                  }}
                >
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '140px 1fr',
                      gap: '16px',
                      padding: '11px 18px',
                      background: '#14171c',
                      borderBottom: '1px solid rgba(255, 255, 255, 0.12)',
                      fontSize: '10px',
                      fontFamily: 'monospace',
                      letterSpacing: '0.16em',
                      color: '#8e9198',
                    }}
                  >
                    <span>TECNOLOGÍA</span>
                    <span>UTILIDAD EN MOODM</span>
                  </div>
                  {techStackRows.map((row, idx) => (
                    <div
                      key={row.tech}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '140px 1fr',
                        gap: '16px',
                        padding: '13px 18px',
                        background: idx % 2 === 0 ? '#090a0c' : '#111318',
                        borderBottom: idx < techStackRows.length - 1 ? '1px solid rgba(255, 255, 255, 0.08)' : 'none',
                      }}
                    >
                      <strong style={{ fontSize: '13px', fontFamily: 'monospace', color: '#ffffff' }}>{row.tech}</strong>
                      <span style={{ fontSize: '13px', color: '#d0d4d8' }}>{row.utility}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <footer className="mm-footer">
          <Link href="/" className="mm-logo">moodm.</Link>
          <span>Tu música, con atmósfera y memoria · v15.13.9 PULSE</span>
          <Link href="/funciones">Funciones</Link>
          <Link href="/artistas">Artistas</Link>
          <Link href="/soporte">Soporte</Link>
          <Link href="/privacidad">Privacidad</Link>
          <Link href="/terminos">Términos</Link>
          <Link href="/descargar">Descargar</Link>
          <small>© 2026 Moodm · Windows 10 (2004+) / Windows 11 (64 bits)</small>
        </footer>
      </div>
    );
  }

  if (target === 'descargar') {
    const installerSha = '04EE9302FC595C0EC30D4DF6AD49BB678B25C0E585BEFF714B0087D12998B1A9';
    const linuxDebSha = 'FD2A012C90F6959F307D9422EEB4E802BBCDE3774C7331CD91F4D7B1A49B2068';
    const linuxTarSha = 'DE30A55A311C6D335755D727795ACDC127E32512A56A3AD4B8166D863849A516';
    return (
      <div className="campaign-root feature-detail-root">
        <nav aria-label="Principal">
          <div className="inner">
            <Link href="/" className="brand">
              moodm<span className="dot">.</span>
            </Link>
            <div className="links">
              <Link href="/experiencia">Experiencia</Link>
              <Link href="/funciones">Funciones</Link>
              <Link href="/artistas">Artistas</Link>
              <Link href="/replay">Replay</Link>
              <Link href="/soporte">Soporte</Link>
            </div>
            <Link href="/notas-de-version" className="cta">
              Notas v15.13.9
            </Link>
          </div>
        </nav>

        {/* HERO DE DESCARGA MONOCROMATICO EDITORIAL */}
        <section
          style={{
            padding: '128px 24px 96px',
            minHeight: '92vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            position: 'relative',
            background: 'radial-gradient(circle at 50% 0%, rgba(255, 255, 255, 0.04) 0%, transparent 60%)',
          }}
        >
          <div className="wrap" style={{ maxWidth: 940, margin: '0 auto', textAlign: 'center', width: '100%' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 16px',
                borderRadius: '999px',
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: '#d4d8dc',
                fontSize: '11px',
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                fontWeight: 600,
                marginBottom: '22px',
              }}
            >
              <span>PAQUETE OFICIAL · WINDOWS 10/11 &amp; LINUX · 64 BITS · v15.13.9 PULSE</span>
            </div>

            <h1
              style={{
                fontSize: 'clamp(38px, 5.6vw, 72px)',
                letterSpacing: '-0.04em',
                margin: '0 0 20px',
                color: '#ffffff',
                fontWeight: 700,
                lineHeight: 1.1,
              }}
            >
              El reproductor que tu música merece.
            </h1>

            <p
              style={{
                maxWidth: 680,
                margin: '0 auto 48px',
                color: '#b0b5bc',
                lineHeight: 1.8,
                fontSize: '17px',
              }}
            >
              Reproducción local con <strong style={{ color: '#ffffff' }}>Web Audio y SoundTouchJS</strong>, paisaje emocional Pulse, letras sincronizadas a 60 FPS (+80 ms), crónica Replay y base SQLite privada en tu equipo.
            </p>

            {/* ESTACION PRINCIPAL DE DESCARGA — MONOCROMATICA */}
            <div
              style={{
                background: 'linear-gradient(180deg, rgba(20, 22, 24, 0.9) 0%, rgba(10, 11, 13, 0.96) 100%)',
                borderRadius: '24px',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                boxShadow: '0 32px 100px -15px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
                padding: '40px 36px',
                maxWidth: '780px',
                margin: '0 auto 64px',
                position: 'relative',
              }}
            >
              {/* Barra superior minimalista */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                  paddingBottom: '20px',
                  marginBottom: '28px',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
                }}
              >
                <div style={{ display: 'flex', gap: '6px' }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(255, 255, 255, 0.25)' }} />
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(255, 255, 255, 0.25)' }} />
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(255, 255, 255, 0.25)' }} />
                </div>
                <span style={{ fontSize: '11px', letterSpacing: '0.1em', color: '#a8acb5', textTransform: 'uppercase' }}>
                  Moodm-v15.13.9-Windows.exe · v15.13.9 PULSE
                </span>
                <span style={{ fontSize: '11px', letterSpacing: '0.08em', color: '#d0d4dc', textTransform: 'uppercase' }}>
                  1.77 MB bootstrapper · ~224 MB paquete v15.13.9
                </span>
              </div>

              {/* Boton Principal Monocromatico + Copiar SHA-256 */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
                <a
                  href="/downloads/Moodm-v15.13.9-Windows.exe"
                  download="Moodm-v15.13.9-Windows.exe"
                  onClick={() => setDownloadStarted(true)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '16px',
                    width: '100%',
                    maxWidth: '540px',
                    padding: '20px 34px',
                    borderRadius: '16px',
                    background: '#ffffff',
                    color: '#090a0c',
                    fontSize: '17px',
                    fontWeight: 700,
                    textDecoration: 'none',
                    boxShadow: '0 16px 45px rgba(255, 255, 255, 0.12)',
                    transition: 'transform 0.2s ease, background 0.2s ease',
                  }}
                >
                  <Download size={22} strokeWidth={2.2} />
                  <div style={{ textAlign: 'left', lineHeight: 1.25 }}>
                    <div style={{ fontSize: '17px', fontWeight: 700, color: '#090a0c' }}>
                      {downloadStarted ? 'Descarga iniciada · Volver a descargar' : 'Descargar Instalador para Windows (.exe)'}
                    </div>
                    <div style={{ fontSize: '12px', fontWeight: 500, color: '#46494f' }}>
                      Moodm-v15.13.9-Windows.exe · Windows 10 (2004+) y 11 (x64)
                    </div>
                  </div>
                  <ArrowRight size={20} strokeWidth={2.2} style={{ marginLeft: 'auto' }} />
                </a>

                {downloadStarted && (
                  <div
                    role="status"
                    style={{
                      maxWidth: '540px',
                      width: '100%',
                      padding: '12px 16px',
                      borderRadius: '12px',
                      background: 'rgba(74, 222, 128, 0.1)',
                      border: '1px solid rgba(74, 222, 128, 0.32)',
                      color: '#bbf7d0',
                      fontSize: '13px',
                    }}
                  >
                    ✓ Descargando <strong>Moodm-v15.13.9-Windows.exe</strong>. Si ya tienes Moodm abierto, también puedes ir a <strong>Ajustes → Acerca de → Buscar actualización</strong>.
                  </div>
                )}

                <div
                  style={{
                    maxWidth: '540px',
                    width: '100%',
                    padding: '12px 16px',
                    borderRadius: '12px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <small style={{ display: 'block', fontSize: '10px', letterSpacing: '0.12em', color: '#a8acb5' }}>
                      SHA-256 VERIFICADO (.EXE · BOOTSTRAPPER DINÁMICO v15.13.9)
                    </small>
                    <code style={{ fontSize: '11px', color: '#e5e7eb', wordBreak: 'break-all' }}>{installerSha}</code>
                    <div style={{ marginTop: '6px', fontSize: '11px', color: '#a8acb5' }}>
                      Verifica en PowerShell: <code>Get-FileHash .\Moodm-v15.13.9-Windows.exe -Algorithm SHA256</code>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(installerSha).then(() => {
                        setCopiedSha(true);
                        window.setTimeout(() => setCopiedSha(false), 2400);
                      }).catch(() => {});
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255,255,255,0.18)',
                      background: 'rgba(255,255,255,0.06)',
                      color: '#f5f4f0',
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <Copy size={13} />
                    {copiedSha ? 'Copiado' : 'Copiar hash'}
                  </button>
                </div>

                {/* LINUX x64 NATIVE PACKAGES */}
                <div
                  style={{
                    maxWidth: '540px',
                    width: '100%',
                    padding: '18px',
                    borderRadius: '16px',
                    background: 'rgba(255, 255, 255, 0.035)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    textAlign: 'left',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div>
                    <strong style={{ display: 'block', color: '#ffffff', fontSize: '14.5px' }}>
                      Moodm v15.13.9 para Linux (x64 · MPRIS2 nativo)
                    </strong>
                    <span style={{ fontSize: '12px', color: '#a8acb5' }}>
                      Ubuntu, Debian, Mint, Pop!_OS, Fedora, Arch y SteamOS · Detección nativa D-Bus/MPRIS2.
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                    <a
                      href="/downloads/moodm_15.13.9_amd64.deb"
                      download="moodm_15.13.9_amd64.deb"
                      style={{
                        flex: '1 1 220px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        padding: '12px 16px',
                        borderRadius: '12px',
                        background: '#ffffff',
                        color: '#090a0c',
                        fontWeight: 700,
                        fontSize: '13px',
                        textDecoration: 'none',
                      }}
                    >
                      <Download size={15} /> Descargar .deb (151.8 MB)
                    </a>
                    <a
                      href="/downloads/Moodm-v15.13.9-Linux-x64.tar.gz"
                      download="Moodm-v15.13.9-Linux-x64.tar.gz"
                      style={{
                        flex: '1 1 220px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        padding: '12px 16px',
                        borderRadius: '12px',
                        background: 'rgba(255,255,255,0.08)',
                        border: '1px solid rgba(255,255,255,0.18)',
                        color: '#f5f4f0',
                        fontWeight: 600,
                        fontSize: '13px',
                        textDecoration: 'none',
                      }}
                    >
                      <Download size={15} /> Descargar .tar.gz (151.8 MB)
                    </a>
                  </div>
                  <div style={{ fontSize: '11px', color: '#a8acb5', fontFamily: 'monospace', wordBreak: 'break-all', lineHeight: 1.55 }}>
                    <div>Ubuntu/Debian: <code>sudo apt install ./moodm_15.13.9_amd64.deb</code></div>
                    <div>SHA-256 (.deb): {linuxDebSha}</div>
                    <div style={{ marginTop: '4px' }}>Universal: <code>tar -xzf Moodm-v15.13.9-Linux-x64.tar.gz &amp;&amp; cd Moodm-v15.13.9-Linux-x64 &amp;&amp; ./install.sh</code></div>
                    <div>SHA-256 (.tar.gz): {linuxTarSha}</div>
                  </div>
                </div>

                <div
                  role="note"
                  aria-label="Aviso de Windows SmartScreen"
                  style={{
                    maxWidth: '540px',
                    width: '100%',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: 'rgba(250, 204, 21, 0.06)',
                    border: '1px solid rgba(250, 204, 21, 0.24)',
                    textAlign: 'left',
                    fontSize: '12.5px',
                    lineHeight: 1.55,
                    color: '#e5e7eb',
                  }}
                >
                  <strong style={{ display: 'block', color: '#fef9c3', marginBottom: '4px' }}>
                    Aviso de Windows SmartScreen (Beta pública)
                  </strong>
                  Al ser una beta abierta sin certificado Authenticode comercial todavía, Windows puede mostrar{' '}
                  <em>«Windows protegió su PC»</em>. Verifica el SHA-256 superior, pulsa{' '}
                  <strong>Más información</strong> y luego <strong>Ejecutar de todas formas</strong>. El ejecutable es un
                  instalador ligero (<em>bootstrapper</em>) que descarga dinámicamente el manifiesto firmado Ed25519 de{' '}
                  <strong>v15.13.9</strong>.
                </div>
              </div>

              <p style={{ margin: '18px auto 0', maxWidth: '640px', color: '#b0b5bc', fontSize: '13px', lineHeight: 1.7 }}>
                Canal de actualizaciones automáticas firmado con Ed25519. Si cuentas con Moodm 15.2.8 instalado, puedes actualizar directamente desde la aplicación sin reinstalar.
              </p>

              {/* Garantias tecnicas */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '16px',
                  marginTop: '34px',
                  paddingTop: '26px',
                  borderTop: '1px solid rgba(255, 255, 255, 0.07)',
                  textAlign: 'left',
                  fontSize: '12.5px',
                  color: '#8e9296',
                }}
              >
                <div>
                  <strong style={{ color: '#ffffff', display: 'block', marginBottom: '4px' }}>
                    Fragmentos de descarga
                  </strong>
                  Descarga acelerada y validación criptográfica de integridad antes de descomprimir.
                </div>
                <div>
                  <strong style={{ color: '#ffffff', display: 'block', marginBottom: '4px' }}>
                    Preservación de Bóveda
                  </strong>
                  Tu historial y configuraciones locales permanecen intactos al actualizar.
                </div>
                <div>
                  <strong style={{ color: '#ffffff', display: 'block', marginBottom: '4px' }}>
                    Sin rastreadores publicitarios
                  </strong>
                  Sin analíticas intrusivas, sin publicidad y sin recolección de audio ni archivos.
                </div>
              </div>
            </div>

            {/* MATRIZ DE ARQUITECTURA Y CARACTERISTICAS (4 TARJETAS) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '20px',
                textAlign: 'left',
                margin: '0 auto 64px',
              }}
            >
              <div
                style={{
                  padding: '28px',
                  borderRadius: '20px',
                  background: 'rgba(255, 255, 255, 0.025)',
                  border: '1px solid rgba(255, 255, 255, 0.07)',
                }}
              >
                <div style={{ color: '#d0d4d8', marginBottom: '14px' }}>
                  <Sliders size={22} strokeWidth={1.5} />
                </div>
                <h3 style={{ fontSize: '17px', color: '#ffffff', margin: '0 0 8px', fontWeight: 600 }}>
                  Motor SoundTouchJS Studio
                </h3>
                <p style={{ fontSize: '13.5px', color: '#888d92', lineHeight: 1.65, margin: 0 }}>
                  Procesamiento Web Audio y SoundTouchJS con ajuste de tono y velocidad en tiempo real.
                </p>
              </div>

              <div
                style={{
                  padding: '28px',
                  borderRadius: '20px',
                  background: 'rgba(255, 255, 255, 0.025)',
                  border: '1px solid rgba(255, 255, 255, 0.07)',
                }}
              >
                <div style={{ color: '#d0d4d8', marginBottom: '14px' }}>
                  <Cpu size={22} strokeWidth={1.5} />
                </div>
                <h3 style={{ fontSize: '17px', color: '#ffffff', margin: '0 0 8px', fontWeight: 600 }}>
                  Replay & Moodm Intelligence
                </h3>
                <p style={{ fontSize: '13.5px', color: '#888d92', lineHeight: 1.65, margin: 0 }}>
                  Métricas calculadas localmente con soporte opcional para resúmenes de texto mediante Ollama.
                </p>
              </div>

              <div
                style={{
                  padding: '28px',
                  borderRadius: '20px',
                  background: 'rgba(255, 255, 255, 0.025)',
                  border: '1px solid rgba(255, 255, 255, 0.07)',
                }}
              >
                <div style={{ color: '#d0d4d8', marginBottom: '14px' }}>
                  <AudioLines size={22} strokeWidth={1.5} />
                </div>
                <h3 style={{ fontSize: '17px', color: '#ffffff', margin: '0 0 8px', fontWeight: 600 }}>
                  Letras Vivas & Análisis Cultural
                </h3>
                <p style={{ fontSize: '13.5px', color: '#888d92', lineHeight: 1.65, margin: 0 }}>
                  Sincronización karaoke con diccionario fonético CMUdict y glosario de modismos y referencias.
                </p>
              </div>

              <div
                style={{
                  padding: '28px',
                  borderRadius: '20px',
                  background: 'rgba(255, 255, 255, 0.025)',
                  border: '1px solid rgba(255, 255, 255, 0.07)',
                }}
              >
                <div style={{ color: '#d0d4d8', marginBottom: '14px' }}>
                  <Layers size={22} strokeWidth={1.5} />
                </div>
                <h3 style={{ fontSize: '17px', color: '#ffffff', margin: '0 0 8px', fontWeight: 600 }}>
                  Widget Flotante & Dock
                </h3>
                <p style={{ fontSize: '13.5px', color: '#888d92', lineHeight: 1.65, margin: 0 }}>
                  Mini reproductor translúcido en tu escritorio con control táctil, dock continuo e iluminación ambiental.
                </p>
              </div>
            </div>

            {/* GUIA DE INSTALACION EN 3 PASOS */}
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.02)',
                borderRadius: '22px',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                padding: '36px',
                textAlign: 'left',
                margin: '0 auto 64px',
              }}
            >
              <h3 style={{ fontSize: '20px', color: '#ffffff', margin: '0 0 24px', textAlign: 'center', fontWeight: 600 }}>
                Cómo empezar en menos de un minuto
              </h3>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: '24px',
                }}
              >
                <div>
                  <span style={{ fontSize: '28px', fontWeight: 800, color: '#ffffff', display: 'block', marginBottom: '8px' }}>
                    01
                  </span>
                  <strong style={{ color: '#ffffff', fontSize: '15px', display: 'block', marginBottom: '6px' }}>
                    Descarga el ejecutable
                  </strong>
                  <p style={{ margin: 0, fontSize: '13.5px', color: '#a8acb5', lineHeight: 1.6 }}>
                    Ejecuta Moodm-v15.13.9-Windows.exe para instalar Moodm v15.13.9 PULSE en tu PC con Windows.
                  </p>
                </div>

                <div>
                  <span style={{ fontSize: '28px', fontWeight: 800, color: '#ffffff', display: 'block', marginBottom: '8px' }}>
                    02
                  </span>
                  <strong style={{ color: '#ffffff', fontSize: '15px', display: 'block', marginBottom: '6px' }}>
                    Validación SHA-256
                  </strong>
                  <p style={{ margin: 0, fontSize: '13.5px', color: '#888d92', lineHeight: 1.6 }}>
                    El instalador descarga y verifica los bloques del paquete garantizando integridad absoluta.
                  </p>
                </div>

                <div>
                  <span style={{ fontSize: '28px', fontWeight: 800, color: '#ffffff', display: 'block', marginBottom: '8px' }}>
                    03
                  </span>
                  <strong style={{ color: '#ffffff', fontSize: '15px', display: 'block', marginBottom: '6px' }}>
                    Sumérgete en el sonido
                  </strong>
                  <p style={{ margin: 0, fontSize: '13.5px', color: '#888d92', lineHeight: 1.6 }}>
                    Vincula tus reproductores o tu carpeta local y vive tu música con contexto inmediato.
                  </p>
                </div>
              </div>
            </div>

            {/* TABLA DE REQUISITOS DEL SISTEMA */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: '18px',
                textAlign: 'left',
              }}
            >
              <div style={{ padding: '22px', borderRadius: '18px', background: 'rgba(255, 255, 255, 0.02)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <small style={{ color: '#a8acb5', fontSize: '11px', letterSpacing: '0.12em', display: 'block', marginBottom: '6px' }}>SISTEMA OPERATIVO</small>
                <strong style={{ color: '#ffffff', fontSize: '15px', display: 'block', marginBottom: '4px' }}>Windows 10 (2004+) / 11</strong>
                <p style={{ margin: 0, fontSize: '13px', color: '#b0b5bc' }}>Compilación 19041 o superior · 64 bits (x64 nativo).</p>
              </div>

              <div style={{ padding: '22px', borderRadius: '18px', background: 'rgba(255, 255, 255, 0.02)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <small style={{ color: '#a8acb5', fontSize: '11px', letterSpacing: '0.12em', display: 'block', marginBottom: '6px' }}>PROCESAMIENTO</small>
                <strong style={{ color: '#ffffff', fontSize: '15px', display: 'block', marginBottom: '4px' }}>Intel Core / AMD Ryzen</strong>
                <p style={{ margin: 0, fontSize: '13px', color: '#b0b5bc' }}>4 GB de memoria RAM mínimo (8 GB recomendados).</p>
              </div>

              <div style={{ padding: '22px', borderRadius: '18px', background: 'rgba(255, 255, 255, 0.02)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <small style={{ color: '#a8acb5', fontSize: '11px', letterSpacing: '0.12em', display: 'block', marginBottom: '6px' }}>ALMACENAMIENTO</small>
                <strong style={{ color: '#ffffff', fontSize: '15px', display: 'block', marginBottom: '4px' }}>650 MB disponibles</strong>
                <p style={{ margin: 0, fontSize: '13px', color: '#b0b5bc' }}>Espacio para entorno de ejecución, caché e historial local.</p>
              </div>

              <div style={{ padding: '22px', borderRadius: '18px', background: 'rgba(255, 255, 255, 0.02)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <small style={{ color: '#a8acb5', fontSize: '11px', letterSpacing: '0.12em', display: 'block', marginBottom: '6px' }}>DISPOSITIVO DE SALIDA</small>
                <strong style={{ color: '#ffffff', fontSize: '15px', display: 'block', marginBottom: '4px' }}>Auriculares o Monitores</strong>
                <p style={{ margin: 0, fontSize: '13px', color: '#b0b5bc' }}>Compatible con SMTC de Spotify, Apple Music, navegadores y FLAC/MP3.</p>
              </div>
            </div>
          </div>
        </section>

        <footer className="mm-footer">
          <Link href="/" className="mm-logo">moodm.</Link>
          <span>Tu música, con atmósfera y memoria · v15.13.9 PULSE</span>
          <Link href="/funciones">Funciones</Link>
          <Link href="/artistas">Artistas</Link>
          <Link href="/soporte">Soporte</Link>
          <Link href="/requisitos">Requisitos</Link>
          <Link href="/privacidad">Privacidad</Link>
          <Link href="/terminos">Términos</Link>
          <small>© 2026 Moodm · Windows 10 (2004+) / Windows 11 (64 bits)</small>
        </footer>
      </div>
    );
  }

  const feature = getFeatureBySlug(target);
  return <FeatureDetailView feature={feature} />;
}

export default FeaturePage;
