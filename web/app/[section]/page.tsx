import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { articles, pages } from '@/lib/content';
import { SECTION_TARGETS } from '@/lib/sections';
import { FeaturePage } from '@/components/FeaturePage';
import { Campaign } from '@/components/Campaign';

const ALL_SECTIONS = Array.from(
  new Set([
    'social',
    'experiencia',
    'widget',
    'letras',
    'biblioteca',
    'estadisticas',
    'playlists',
    'replay',
    'funciones',
    'descargar',
    'artistas',
    'notas-de-version',
    ...Object.keys(pages),
    ...Object.keys(SECTION_TARGETS),
  ])
);

export function generateStaticParams() {
  return ALL_SECTIONS.map((section) => ({ section }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}): Promise<Metadata> {
  const { section } = await params;
  const page = pages[section];
  const target = SECTION_TARGETS[section];
  return {
    title: page?.title || target?.label || `Moodm — ${section.toUpperCase()}`,
    description: page?.description || target?.subtitle || 'Tu música, con contexto.',
  };
}

interface DocBlock {
  badge: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

const SECTION_DOCS: Record<string, DocBlock[]> = {
  privacidad: [
    {
      badge: '01 · ALMACENAMIENTO LOCAL-FIRST',
      title: 'Tus escuchas viven en tu propio equipo',
      paragraphs: [
        'Moodm registra tu actividad musical directamente en una base de datos SQLite local ubicada en tu carpeta de usuario de Windows (%APPDATA%/Moodm).',
        'No grabamos audio del micrófono ni del sistema: únicamente leemos los metadatos públicos de sesión multimedia de Windows (SMTC) como título, artista, álbum y posición de reproducción.',
      ],
      bullets: [
        'Cero rastreadores publicitarios ni venta de perfiles de escucha a terceros.',
        'Modo Pausar seguimiento disponible en todo momento desde Ajustes.',
        'Filtrado local automático de cuñas promocionales sin enviar tu historial a servidores externos.',
      ],
    },
    {
      badge: '02 · SERVICIOS OPCIONALES Y CONEXIONES DE RED',
      title: 'Qué se consulta en línea y cuándo',
      paragraphs: [
        'Moodm funciona sin cuenta obligatoria. Las peticiones externas solo se realizan cuando una función visual o comunitaria lo requiere.',
      ],
      bullets: [
        'Letras sincronizadas y carátulas: consulta de título/artista en catálogos musicales públicos y caché local inmediata.',
        'Actualizaciones automáticas: comprobación del manifiesto firmado criptográficamente con Ed25519.',
        'Perfil social opcional: únicamente si creas e inicias sesión voluntariamente se sincronizan tu alias, avatar, medallas y resumen público.',
      ],
    },
    {
      badge: '03 · CONTROL, PORTABILIDAD Y ELIMINACIÓN',
      title: 'Exporta o borra tu información cuando quieras',
      paragraphs: [
        'Eres dueño absoluto de tu archivo musical. Desde Historial y Ajustes puedes exportar todas tus sesiones en formato CSV compatible con Excel (UTF-8) o eliminar registros individuales y totales.',
        'Para consultas sobre privacidad o eliminación de cuenta comunitaria, escríbenos a soporte@moodm.app.',
      ],
    },
  ],
  terminos: [
    {
      badge: '01 · LICENCIA DE USO PERSONAL',
      title: 'Alcance del software Moodm para Windows y Linux',
      paragraphs: [
        'Moodm te otorga una licencia personal, gratuita, no exclusiva y revocable para instalar y ejecutar el cliente de escritorio Moodm (v15.13.9 PULSE y actualizaciones oficiales) en equipos con Windows 10/11 o Linux x64.',
        'No está permitido redistribuir instaladores modificados, alterar las firmas criptográficas Ed25519 del actualizador ni utilizar los servicios comunitarios para automatización abusiva o suplantación.',
      ],
    },
    {
      badge: '02 · CONTENIDO MUSICAL Y FUENTES DE TERCEROS',
      title: 'Propiedad intelectual y compatibilidad',
      paragraphs: [
        'Moodm actúa como reproductor local, observador de sesiones del sistema (SMTC) y organizador de biblioteca. Todas las marcas, portadas, letras y grabaciones pertenecen a sus respectivos titulares y servicios de origen.',
        'El usuario es responsable de contar con los derechos o suscripciones correspondientes sobre los archivos locales o plataformas de streaming que reproduzca en su equipo.',
      ],
    },
    {
      badge: '03 · DISPONIBILIDAD, ACTUALIZACIONES Y GARANTÍA',
      title: 'Entrega tal cual y mejoras continuas',
      paragraphs: [
        'El software se proporciona «tal cual», procurando la máxima estabilidad e integridad de tu base de datos local durante cada actualización.',
        'Recomendamos mantener copias periódicas de tu historial mediante la función integrada Exportar CSV. Contacto oficial: soporte@moodm.app.',
      ],
    },
  ],
  requisitos: [
    {
      badge: 'ESPECIFICACIONES MÍNIMAS Y RECOMENDADAS',
      title: 'Compatibilidad verificada con Windows 10/11 y Linux x64',
      paragraphs: [
        'Moodm v15.13.9 PULSE está compilado de forma nativa para Windows (x64) y Linux (x64 · .deb y .tar.gz) aprovechando aceleración por GPU para mantener letras a 60 FPS y fondos reactivos con bajo consumo.',
      ],
      bullets: [
        'Windows: Windows 10 versión 2004 (19041+) o Windows 11 de 64 bits.',
        'Linux: Ubuntu, Debian, Linux Mint, Pop!_OS (.deb) o cualquier distro x64 (.tar.gz) con D-Bus / MPRIS2.',
        'Memoria RAM: 4 GB mínimo · 8 GB recomendados para motores atmosféricos y Replay.',
        'Almacenamiento: 650 MB libres para la aplicación y caché local de portadas/letras.',
        'Fuentes compatibles: Spotify, Apple Music, YouTube, YouTube Music, VLC, navegadores y archivos locales.',
      ],
    },
  ],
  'notas-de-version': [
    {
      badge: 'LANZAMIENTO ACTUAL · 24 DE DICIEMBRE DE 2026',
      title: 'Moodm v15.13.9 · PULSE (Windows & Linux)',
      paragraphs: [
        'Lanzamiento multiplataforma con nueva sección Conexiones, Playlists reconstruidas, versión nativa para Linux y descarga de instalador corregida.',
      ],
      bullets: [
        'Nueva sección Conexiones: enlaza Spotify (OAuth PKCE + importación directa por enlace), Apple Music, YouTube, YouTube Music, TIDAL, SoundCloud y Deezer.',
        'Selector interactivo al subir playlists: elige qué playlists y exactamente qué canciones agregar o excluir antes de guardar en Moodm.',
        'Contador de tiempo por plataforma con apartado dedicado (Top canciones, Top artistas y tiempo real de uso por cada app).',
        'Reconstrucción completa de Playlists y nueva versión nativa para Linux x64 (.deb y .tar.gz con detección MPRIS2/D-Bus).',
      ],
    },
    {
      badge: 'VERSIÓN ANTERIOR · 24 DE DICIEMBRE DE 2026',
      title: 'Moodm v15.13.7 · PULSE',
      paragraphs: [
        'Replay inmersivo 100% pantalla completa sin HUD con mosaicos geométricos Bauhaus y letras estilo Apple Music.',
      ],
      bullets: [
        'Video Replay interactivo de 3 minutos con canciones reales por capítulo.',
        'Corrección de detección SMTC ante agente elevado y modal de código MESH de 6 dígitos.',
      ],
    },
  ],
  estado: [
    {
      badge: 'MONITOR OPERATIVO · EN LÍNEA',
      title: 'Todos los sistemas de Moodm operan con normalidad',
      paragraphs: [
        'El motor local de escritorio funciona de manera autónoma en tu PC incluso sin conexión a internet.',
      ],
      bullets: [
        'Canal de actualizaciones firmadas Ed25519 (v15.13.9 PULSE): Operativo (HTTP 200).',
        'Motor local SQLite, SMTC Windows y exportación CSV: Autónomo en equipo.',
        'Búsqueda de letras sincronizadas LRC y carátulas HD: Operativo.',
        'Perfiles comunitarios y medallas 3D: Operativo.',
      ],
    },
  ],
  licencias: [
    {
      badge: 'CRÉDITOS TÉCNICOS',
      title: 'Tecnologías y bibliotecas de código abierto',
      paragraphs: [
        'Moodm para Windows se construye sobre estándares abiertos y proyectos mantenidos por la comunidad global de software libre.',
      ],
      bullets: [
        'Electron & Chromium — Entorno de escritorio multiplataforma (Licencia MIT / BSD).',
        'React 19 & Next.js — Interfaz declarativa de usuario (Licencia MIT).',
        'SQLite / better-sqlite3 — Motor relacional embebido de alta confiabilidad (Dominio Público / MIT).',
        'SoundTouchJS & Web Audio API — Procesamiento acústico y control de tempo (LGPL / W3C).',
        'Lucide Icons — Sistema iconográfico limpio (Licencia ISC).',
      ],
    },
  ],
};

export default async function Page({
  params,
}: {
  params: Promise<{ section: string }>;
}): Promise<React.ReactElement> {
  const { section } = await params;

  if (
    [
      'funciones',
      'experiencia',
      'widget',
      'letras',
      'biblioteca',
      'estadisticas',
      'playlists',
      'replay',
      'social',
      'descargar',
    ].includes(section)
  ) {
    return <FeaturePage section={section} />;
  }

  if (section === 'inicio') return <Campaign />;

  if (!pages[section] && !SECTION_TARGETS[section]) {
    notFound();
  }

  const page = pages[section];
  const docBlocks =
    SECTION_DOCS[section] ??
    (section === 'novedades' || section === 'moodm'
      ? SECTION_DOCS['notas-de-version']
      : section === 'legal'
      ? [...SECTION_DOCS.privacidad.slice(0, 1), ...SECTION_DOCS.terminos.slice(0, 1), ...SECTION_DOCS.licencias]
      : null);

  return (
    <div className="campaign-root mm-site fp">
      <nav aria-label="Principal">
        <div className="inner">
          <Link href="/" className="brand">
            moodm<span className="dot">.</span>
          </Link>
          <div className="links">
            <Link href="/">Inicio</Link>
            <Link href="/funciones">Funciones</Link>
            <Link href="/artistas">Artistas</Link>
            <Link href="/replay">Replay</Link>
            <Link href="/soporte" aria-current={section === 'soporte' ? 'page' : undefined}>
              Soporte
            </Link>
          </div>
          <Link href="/descargar" className="cta">
            Descargar v15.13.9
          </Link>
        </div>
      </nav>

      <main style={{ maxWidth: 1120, margin: '0 auto', padding: '72px 28px 96px' }}>
        <span className="mm-eyebrow" style={{ color: '#c8c4bc' }}>
          {page?.eyebrow || 'MOODM · v15.13.9 PULSE'}
        </span>
        <h1 style={{ fontSize: 'clamp(38px, 5.2vw, 68px)', lineHeight: 1.04, margin: '14px 0 20px' }}>
          {page?.title || SECTION_TARGETS[section]?.label}
        </h1>
        <p className="fp-intro" style={{ fontSize: 17, color: '#b8bbc2', maxWidth: 740 }}>
          {page?.description || SECTION_TARGETS[section]?.subtitle}
        </p>

        {docBlocks && (
          <div style={{ display: 'grid', gap: 22, marginBottom: 44 }}>
            {docBlocks.map((block) => (
              <section key={block.title} className="fp-panel" style={{ padding: '32px 34px' }}>
                <span className="mm-eyebrow" style={{ marginTop: 0, marginBottom: 10, color: '#ead3af' }}>
                  {block.badge}
                </span>
                <h2 style={{ fontSize: 24, fontWeight: 600, color: '#f7f5f0', marginBottom: 14 }}>{block.title}</h2>
                {block.paragraphs.map((p) => (
                  <p key={p} style={{ color: '#c0c3ca', lineHeight: 1.7, margin: '0 0 12px' }}>
                    {p}
                  </p>
                ))}
                {block.bullets && (
                  <ul style={{ margin: '14px 0 0', paddingLeft: 20, color: '#d5d7dc', lineHeight: 1.75 }}>
                    {block.bullets.map((b) => (
                      <li key={b} style={{ marginBottom: 6 }}>
                        {b}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}

        {(section === 'soporte' || section === 'como-funciona' || !docBlocks) && (
          <section aria-label="Guías de ayuda" style={{ marginBottom: 48 }}>
            <div style={{ marginBottom: 24 }}>
              <span className="mm-eyebrow" style={{ marginTop: 0, color: '#ead3af' }}>
                GUÍAS RÁPIDAS Y PREGUNTAS FRECUENTES
              </span>
              <h2 style={{ fontSize: 28, fontWeight: 600, marginTop: 8 }}>Respuestas claras sobre cómo funciona Moodm</h2>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                gap: 20,
              }}
            >
              {articles.map((art) => (
                <article key={art.slug} className="fp-panel" style={{ padding: '26px 28px' }}>
                  <span className="mm-eyebrow" style={{ marginTop: 0, marginBottom: 8, color: '#ead3af' }}>
                    {art.category}
                  </span>
                  <h3 style={{ fontSize: 19, fontWeight: 600, color: '#f7f5f0', marginBottom: 8 }}>{art.title}</h3>
                  <p style={{ fontSize: 14, color: '#d0d3da', marginBottom: 10 }}>{art.summary}</p>
                  {art.paragraphs.map((para) => (
                    <p key={para} style={{ fontSize: 13.5, color: '#a8acb5', lineHeight: 1.65, margin: '0 0 8px' }}>
                      {para}
                    </p>
                  ))}
                </article>
              ))}
            </div>

            <div className="fp-panel" style={{ marginTop: 24, padding: '26px 30px' }}>
              <strong style={{ display: 'block', fontSize: 17, color: '#f7f5f0', marginBottom: 6 }}>
                ¿Necesitas asistencia directa?
              </strong>
              <p style={{ margin: 0, color: '#b8bbc2', fontSize: 14.5 }}>
                Escríbenos a <a href="mailto:soporte@moodm.app" style={{ textDecoration: 'underline', color: '#fff' }}>soporte@moodm.app</a> indicando tu sistema operativo y número de compilación (actual: <strong>v15.13.9 · PULSE</strong>).
              </p>
            </div>
          </section>
        )}

        <div className="fp-grid">
          <Link href="/descargar">
            <h2>Descargar Moodm v15.13.9</h2>
            <p>Instaladores oficiales verificados con SHA-256 para Windows 10/11 x64 y Linux (.deb / .tar.gz).</p>
            <span>Ir a descargas →</span>
          </Link>
          <Link href="/funciones">
            <h2>Catálogo de funciones</h2>
            <p>Explora letras a 60 FPS, Moodm Pulse, Replay ’26, estadísticas y widget flotante.</p>
            <span>Ver funciones →</span>
          </Link>
          <Link href="/privacidad">
            <h2>Privacidad y términos</h2>
            <p>Conoce cómo protegemos tu base de datos SQLite local y tus derechos como usuario.</p>
            <span>Leer política →</span>
          </Link>
        </div>
      </main>

      <footer className="mm-footer">
        <Link href="/" className="mm-logo">
          moodm.
        </Link>
        <span>Tu música, con atmósfera y memoria · v15.13.9 PULSE</span>
        <Link href="/funciones">Funciones</Link>
        <Link href="/artistas">Artistas</Link>
        <Link href="/soporte">Soporte</Link>
        <Link href="/requisitos">Requisitos</Link>
        <Link href="/privacidad">Privacidad</Link>
        <Link href="/terminos">Términos</Link>
        <Link href="/descargar">Descargar</Link>
        <small>© 2026 Moodm · Windows 10 (2004+) / Windows 11 (64 bits)</small>
      </footer>
    </div>
  );
}
