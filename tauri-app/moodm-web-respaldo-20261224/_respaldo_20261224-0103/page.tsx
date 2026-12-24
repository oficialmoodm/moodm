import Link from "next/link";
import {
  Clock,
  BarChart3,
  User,
  Shield,
  ArrowRight,
  Play,
  Library,
  MapPin,
  Calendar,
  Layers,
  BookOpen,
  Sparkles,
  HeartHandshake,
} from "lucide-react";
import "./home.css";

export default function HomePage() {
  return (
    <div className="home-page">
      {/* 1. HERO SECTION */}
      <section className="hero-section">
        <div className="container hero-container">
          {/* Left Text Column */}
          <div className="hero-text-col">
            <span className="hero-badge">TU MÚSICA TAMBIÉN CUENTA UNA HISTORIA</span>

            <h1 className="hero-title font-editorial">
              Más que música,<br />
              <span className="hero-title-italic">una historia tuya.</span>
            </h1>

            <p className="hero-description">
              <strong>moodm</strong> es la aplicación que analiza, organiza y da sentido a tu vida musical. Descubre qué escuchas, cuándo, dónde, y cómo tu música refleja quién eres.
            </p>

            <div className="hero-cta-group">
              <Link href="/descargar" className="btn-primary-windows">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M0 3.449L9.75 2.1v9.451H0m10.949-9.602L24 0v11.4H10.949M0 12.6h9.75v9.451L0 20.699M10.949 12.6H24V24l-12.951-1.801"/>
                </svg>
                <span>Descargar para Windows</span>
                <ArrowRight size={15} />
              </Link>

              <Link href="/como-funciona" className="btn-secondary-video">
                <Play size={14} fill="#ffffff" />
                <span>Ver cómo funciona</span>
              </Link>
            </div>

            <div className="hero-footer-note">
              <span>Gratis. Seguro. Diseñado para tu privacidad.</span>
            </div>
          </div>

          {/* Right Floating Perspective Mockup */}
          <div className="hero-visual-col">
            <div className="hero-mockup-wrapper">
              {/* Perspective Card */}
              <div className="hero-app-mockup">
                {/* Mockup Titlebar */}
                <div className="mockup-header">
                  <span className="mockup-brand">moodm.</span>
                  <div className="mockup-window-dots">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>

                {/* Mockup Content Grid */}
                <div className="mockup-body">
                  {/* Resumen Card Inside Mockup */}
                  <div className="mockup-resumen">
                    <div className="mockup-resumen-header">
                      <span className="mockup-sec-title">Resumen</span>
                      <div className="mockup-pills">
                        <span>Hoy</span>
                        <span>Semana</span>
                        <span className="active">Mes</span>
                        <span>Año</span>
                      </div>
                    </div>

                    <div className="mockup-metrics-split">
                      <div className="mockup-metric-box">
                        <span className="m-label">Tiempo escuchando</span>
                        <span className="m-val-big">48 h 27 min</span>
                        <span className="m-sub-green">↑ 12% que el mes anterior</span>
                        {/* Histogram Bars */}
                        <div className="m-mini-bars">
                          {[40, 60, 30, 80, 50, 95, 70, 60, 85, 45, 90, 75, 100].map((h, i) => (
                            <div key={i} style={{ height: `${h}%` }} className="m-bar" />
                          ))}
                        </div>
                      </div>

                      {/* Donut Inside Mockup */}
                      <div className="mockup-metric-box">
                        <span className="m-label">Género más escuchado</span>
                        <div className="m-donut-row">
                          <div className="m-donut-circle">
                            <svg viewBox="0 0 40 40" className="m-donut-svg">
                              <circle cx="20" cy="20" r="14" className="m-donut-bg" />
                              <circle cx="20" cy="20" r="14" className="m-donut-fill" strokeDasharray="30 60" />
                            </svg>
                            <span className="m-donut-num">28%</span>
                          </div>
                          <div className="m-donut-legend">
                            <div><span className="m-dot blue" /> Indie Rock (28%)</div>
                            <div><span className="m-dot sky" /> Hip Hop (18%)</div>
                            <div><span className="m-dot gray" /> Alternative (15%)</div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bottom row of mockup */}
                    <div className="mockup-sub-tri">
                      <div className="m-tri-tile">
                        <span className="m-tri-cat">Canción más reproducida</span>
                        <span className="m-tri-name">Space Song</span>
                        <span className="m-tri-artist">Beach House · 47 rep</span>
                      </div>
                      <div className="m-tri-tile">
                        <span className="m-tri-cat">Artista principal</span>
                        <span className="m-tri-name">Kanye West</span>
                        <span className="m-tri-artist">312 reproducciones</span>
                      </div>
                      <div className="m-tri-tile">
                        <span className="m-tri-cat">Álbum principal</span>
                        <span className="m-tri-name">Blonde</span>
                        <span className="m-tri-artist">Frank Ocean · 184 rep</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. FOUR PILLARS BAR */}
      <section className="pillars-section">
        <div className="container">
          <div className="pillars-grid">
            <Link href="/como-funciona" className="pillar-card">
              <div className="pillar-icon-box">
                <Clock size={18} />
              </div>
              <div className="pillar-content">
                <h3 className="pillar-title">Seguimiento automático</h3>
                <p className="pillar-desc">Detecta tu música en segundo plano sin interrupciones.</p>
              </div>
            </Link>

            <Link href="/estadisticas" className="pillar-card">
              <div className="pillar-icon-box">
                <BarChart3 size={18} />
              </div>
              <div className="pillar-content">
                <h3 className="pillar-title">Estadísticas profundas</h3>
                <p className="pillar-desc">Descubre patrones, horas de escucha y tendencias.</p>
              </div>
            </Link>

            <Link href="/biblioteca" className="pillar-card">
              <div className="pillar-icon-box">
                <User size={18} />
              </div>
              <div className="pillar-content">
                <h3 className="pillar-title">Información detallada</h3>
                <p className="pillar-desc">Artistas, álbumes, biografías y discografías completas.</p>
              </div>
            </Link>

            <Link href="/privacidad" className="pillar-card">
              <div className="pillar-icon-box">
                <Shield size={18} />
              </div>
              <div className="pillar-content">
                <h3 className="pillar-title">Privacidad primero</h3>
                <p className="pillar-desc">Arquitectura local-first: tus datos bajo tu control.</p>
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* 3. TU MUNDO MUSICAL ORGANIZADO */}
      <section className="features-preview-section">
        <div className="container features-preview-grid">
          {/* Left Text */}
          <div className="features-preview-text">
            <h2 className="section-title font-editorial">
              Tu mundo musical,<br />
              organizado.
            </h2>
            <p className="section-subtitle">
              moodm te muestra no solo qué escuchas, sino el contexto detrás de cada canción. Explora tu historia musical como nunca antes lo habías hecho.
            </p>
            <Link href="/funciones" className="section-link-more">
              <span>Conoce todas las funciones</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          {/* Right 4 Cards Grid */}
          <div className="features-preview-cards">
            <Link href="/biblioteca" className="feat-tile">
              <div className="feat-tile-header">
                <Library size={16} className="feat-icon" />
                <span className="feat-tile-name">Biblioteca completa</span>
              </div>
              <p className="feat-tile-desc">
                Explora artistas, álbumes y canciones con información detallada y portadas de alta resolución.
              </p>
            </Link>

            <Link href="/funciones#lugares" className="feat-tile">
              <div className="feat-tile-header">
                <MapPin size={16} className="feat-icon" />
                <span className="feat-tile-name">Lugares y rutas</span>
              </div>
              <p className="feat-tile-desc">
                Descubre dónde escuchas más música: en casa, transporte, escuela, trabajo o gimnasio.
              </p>
            </Link>

            <Link href="/funciones#linea-tiempo" className="feat-tile">
              <div className="feat-tile-header">
                <Calendar size={16} className="feat-icon" />
                <span className="feat-tile-name">Línea de tiempo</span>
              </div>
              <p className="feat-tile-desc">
                Revive tu historial completo de reproducciones día por día y momento a momento.
              </p>
            </Link>

            <Link href="/estadisticas" className="feat-tile">
              <div className="feat-tile-header">
                <Layers size={16} className="feat-icon" />
                <span className="feat-tile-name">Géneros y tendencias</span>
              </div>
              <p className="feat-tile-desc">
                Analiza tus géneros dominantes y cómo tus gustos van evolucionando con el tiempo.
              </p>
            </Link>
          </div>
        </div>
      </section>

      {/* 4. HISTORIAS DETRÁS DE LA MÚSICA */}
      <section className="stories-editorial-section">
        <div className="container stories-editorial-grid">
          {/* Left: Device Mockup of Artist */}
          <div className="artist-mockup-wrapper">
            <div className="artist-card-preview">
              <div className="artist-preview-photo-box">
                <img
                  src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&q=80"
                  alt="Kanye West"
                  className="artist-preview-img"
                />
              </div>
              <div className="artist-preview-info">
                <h4 className="artist-preview-name font-editorial">Kanye West</h4>
                <div className="artist-preview-tags">
                  <span>Rap</span>
                  <span>Hip Hop</span>
                  <span>Producción</span>
                </div>
                <div className="artist-preview-stats">
                  <div><strong>312</strong><span>Rep.</span></div>
                  <div><strong>9 h 14 m</strong><span>Tiempo</span></div>
                  <div><strong>42</strong><span>Canciones</span></div>
                </div>
              </div>
            </div>
          </div>

          {/* Middle: Editorial Info */}
          <div className="stories-middle-content">
            <span className="stories-kicker">HISTORIAS DETRÁS DE LA MÚSICA</span>
            <h2 className="stories-title font-editorial">
              Conecta con lo que escuchas.
            </h2>
            <p className="stories-p">
              Cada artista, cada álbum, cada canción tiene una historia. moodm te ofrece biografías, datos interesantes, discografías y el contexto cultural detrás de tu música.
            </p>

            <div className="stories-points-list">
              <div className="story-point">
                <BookOpen size={16} className="sp-icon" />
                <div>
                  <strong>Biografías y discografías</strong>
                  <p>Conoce la historia detrás de tus artistas y obras favoritas.</p>
                </div>
              </div>

              <div className="story-point">
                <Sparkles size={16} className="sp-icon" />
                <div>
                  <strong>Datos y curiosidades</strong>
                  <p>Anécdotas, influencias, créditos de producción y contexto de época.</p>
                </div>
              </div>

              <div className="story-point">
                <HeartHandshake size={16} className="sp-icon" />
                <div>
                  <strong>Tu historia personal</strong>
                  <p>Tu relación íntima con cada artista: cuándo lo descubriste y tus canciones clave.</p>
                </div>
              </div>
            </div>
          </div>

          {/* Right: User Testimonial Quote */}
          <div className="stories-testimonial-col">
            <div className="testimonial-card">
              <p className="testimonial-quote font-editorial">
                «moodm hizo que volviera a apreciar mi propia historia a través de la música.»
              </p>
              <span className="testimonial-author">— Usuario verificado en Windows</span>
            </div>
          </div>
        </div>
      </section>

      {/* 5. PRE-FOOTER CTA SECTION */}
      <section className="pre-footer-cta-section">
        <div className="container pre-footer-cta-box">
          <div className="cta-left">
            <h2 className="cta-headline font-editorial">
              Empieza a descubrir tu historia musical.
            </h2>
            <p className="cta-subheadline">
              Descarga moodm para Windows y lleva tu experiencia musical a otro nivel.
            </p>
          </div>

          <div className="cta-actions">
            <Link href="/descargar" className="btn-primary-windows">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M0 3.449L9.75 2.1v9.451H0m10.949-9.602L24 0v11.4H10.949M0 12.6h9.75v9.451L0 20.699M10.949 12.6H24V24l-12.951-1.801"/>
              </svg>
              <span>Descargar para Windows</span>
              <ArrowRight size={15} />
            </Link>

            <Link href="/requisitos" className="btn-outline-req">
              Ver requisitos
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
