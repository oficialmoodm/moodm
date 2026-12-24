'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { FEATURES_LIST, type FeatureInfo } from '../lib/features';
import FeatureSticker from './FeatureSticker';

interface Props {
  feature: FeatureInfo;
}

export default function FeatureDetailView({ feature }: Props) {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [feature.slug]);

  const otherFeatures = FEATURES_LIST.filter((f) => f.slug !== feature.slug);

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
            <Link href="/playlists">Playlists</Link>
          </div>
          <Link href="/descargar" className="cta">
            Descargar
          </Link>
        </div>
      </nav>

      {/* HERO SHOWCASE CARD */}
      <header className="feature-detail-hero">
        <div className="wrap">
          <div className="feature-detail-breadcrumb">
            <Link href="/funciones">← Todas las funciones</Link>
            <span>/</span>
            <span>
              {feature.num} · {feature.title}
            </span>
          </div>

          <div className="feature-detail-hero-grid">
            <div className="feature-detail-hero-copy">
              <span className="eyebrow">
                {feature.num} — {feature.eyebrow}
              </span>
              <h1>{feature.title}</h1>
              <p className="feature-detail-tagline">{feature.tagline}</p>
              <p className="feature-detail-subtitle">{feature.subtitle}</p>

              <div className="feature-detail-metrics">
                {feature.metrics.map((m) => (
                  <div key={m.label} className="feature-detail-metric">
                    <strong className="feature-detail-metric-value">{m.value}</strong>
                    <span className="sr-only"> · </span>
                    <small className="feature-detail-metric-label">{m.label}</small>
                  </div>
                ))}
              </div>
            </div>

            <div className="feature-detail-video-card">
              <div className="feature-detail-video-bar">
                <div className="dots">
                  <i />
                  <i />
                  <i />
                </div>
                <span>Demostración · {feature.title}</span>
                <span className="badge-live">VISTA PREVIA</span>
              </div>
              
              <div style={{ padding: '18px 20px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', background: '#090a0c' }}>
                <FeatureSticker slug={feature.slug} />
              </div>

              <div style={{ padding: '24px' }}>
                <span style={{ fontSize: '11px', letterSpacing: '0.12em', color: '#d0d4d8', display: 'block', marginBottom: '8px' }}>
                  {feature.num} — NÚCLEO OPERATIVO
                </span>
                <h3 style={{ fontSize: '22px', color: '#f7f4ee', margin: '0 0 12px' }}>{feature.title}</h3>
                <p style={{ fontSize: '14px', color: '#b2b5ba', lineHeight: 1.7, margin: '0 0 20px' }}>
                  {feature.subtitle}
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
                  {feature.metrics.map((m) => (
                    <div key={m.label} style={{ padding: '12px', borderRadius: '12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
                      <strong style={{ display: 'block', fontSize: '15px', color: '#f7f4ee' }}>{m.value}</strong>
                      <span className="sr-only"> · </span>
                      <small style={{ display: 'block', fontSize: '11px', color: '#a8acb5', marginTop: '3px' }}>{m.label}</small>
                    </div>
                  ))}
                </div>
              </div>
              <div className="feature-detail-video-caption">
                <span>Recorrido visual con datos de ejemplo. Se reproduce al entrar en pantalla.</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* FULL SCROLL: DEEP DIVE SECTIONS */}
      <section className="feature-detail-deep-dive">
        <div className="wrap">
          <div className="section-head">
            <div>
              <span className="eyebrow">Recorrido completo · {feature.title}</span>
              <h2>Funciones, dinámicas y arquitectura en detalle.</h2>
            </div>
            <p>
              Desplázate para conocer cómo opera cada capa de {feature.title.toLowerCase()}, sus interacciones en tiempo
              real y su integración con el resto del sistema.
            </p>
          </div>

          <div className="feature-deep-sections">
            {feature.deepDiveSections.map((sec, idx) => (
              <article key={sec.step} className={`feature-deep-card ${idx % 2 === 1 ? 'reverse' : ''}`}>
                <div className="feature-deep-copy">
                  <span className="feature-deep-step">ETAPA {sec.step}</span>
                  <h3>{sec.heading}</h3>
                  <p className="feature-deep-desc">{sec.description}</p>
                  <div className="feature-deep-dynamics">
                    <strong>Dinámica de uso</strong>
                    <p>{sec.dynamics}</p>
                  </div>
                </div>
                <div className="feature-deep-visual">
                  <div style={{ padding: '24px' }}>
                    <span style={{ fontSize: '11px', letterSpacing: '0.12em', color: '#ead3af', display: 'block', marginBottom: '6px' }}>
                      ESPECIFICACIÓN OPERATIVA
                    </span>
                    <h4 style={{ fontSize: '18px', color: '#f7f4ee', margin: '0 0 10px' }}>{sec.heading}</h4>
                    <p style={{ fontSize: '13px', color: '#9fa2a8', lineHeight: 1.6, margin: 0 }}>
                      {sec.dynamics}
                    </p>
                  </div>
                  <div className="feature-deep-visual-meta">
                    <span>
                      {feature.num}.{idx + 1}
                    </span>
                    <b>{sec.heading}</b>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* WORKFLOW STEPS */}
      <section className="feature-detail-workflow">
        <div className="wrap">
          <div className="section-head">
            <div>
              <span className="eyebrow">Flujo operativo</span>
              <h2>Cómo funciona paso a paso.</h2>
            </div>
          </div>
          <div className="feature-workflow-grid">
            {feature.workflow.map((w, idx) => (
              <div key={w.title} className="feature-workflow-item">
                <span className="feature-workflow-num">0{idx + 1}</span>
                <h3>{w.title}</h3>
                <p>{w.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* OTHER FEATURES EXPLORER */}
      <section className="feature-detail-more">
        <div className="wrap">
          <div className="section-head">
            <div>
              <span className="eyebrow">Explorar más apartados</span>
              <h2>Continúa recorriendo las funciones de Moodm.</h2>
            </div>
            <Link href="/funciones" className="btn-ghost">
              Ver catálogo de funciones →
            </Link>
          </div>

          <div className="feature-more-grid">
            {otherFeatures.map((item) => (
              <Link key={item.slug} href={`/${item.slug}`} className="feature-more-card">
                <div className="feature-more-body" style={{ padding: '24px' }}>
                  <span style={{ color: '#ead3af', fontSize: '11px', letterSpacing: '0.12em' }}>{item.eyebrow}</span>
                  <h4 style={{ fontSize: '18px', margin: '6px 0 8px', color: '#f7f4ee' }}>{item.title}</h4>
                  <p style={{ fontSize: '13px', color: '#9fa2a8', margin: 0 }}>{item.tagline}</p>
                </div>
              </Link>
            ))}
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
