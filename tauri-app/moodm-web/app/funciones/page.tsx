import Link from "next/link";
import { ArrowRight, CheckCircle2, Music, MapPin, Clock, BarChart2, Shield } from "lucide-react";
import "./funciones.css";

export const metadata = {
  title: "Funciones — moodm.",
  description: "Descubre todo lo que puede hacer Moodm: seguimiento automático, lugares, línea de tiempo y análisis profundo.",
};

export default function FuncionesPage() {
  return (
    <div className="container subpage-container">
      {/* Page Header */}
      <header className="subpage-header">
        <span className="subpage-kicker">CAPACIDADES DE MOODM</span>
        <h1 className="subpage-title font-editorial">
          Toda tu música.<br />
          Ahora con contexto.
        </h1>
        <p className="subpage-subtitle">
          Moodm transforma tus sesiones de escucha en una biblioteca personal viva que crece y evoluciona contigo, sin requerir configuraciones complejas.
        </p>
      </header>

      {/* Feature Block 1: Seguimiento automático */}
      <section className="feature-block">
        <div className="feature-block-text">
          <span className="feature-block-num">01</span>
          <h2 className="feature-block-title font-editorial">Seguimiento automático</h2>
          <p className="feature-block-desc">
            Moodm reconoce cuándo estás escuchando música a través de los eventos nativos del sistema operativo (Windows GSMTC) y registra únicamente la información necesaria para construir tu historial.
          </p>

          <div className="feature-checklist">
            <div className="check-item"><CheckCircle2 size={16} className="check-icon" /><span>Canción, Artista y Álbum</span></div>
            <div className="check-item"><CheckCircle2 size={16} className="check-icon" /><span>Aplicación reproductora (Spotify, YouTube, VLC)</span></div>
            <div className="check-item"><CheckCircle2 size={16} className="check-icon" /><span>Tiempo real escuchado (segundo a segundo)</span></div>
            <div className="check-item"><CheckCircle2 size={16} className="check-icon" /><span>Detección de temas en bucle (repeticiones)</span></div>
          </div>

          <Link href="/como-funciona" className="feature-cta-link">
            <span>Conoce cómo funciona técnicamente</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        <div className="feature-block-visual">
          <div className="visual-card">
            <div className="visual-card-header">
              <Music size={16} className="vis-icon" />
              <span>Sesión activa detectada</span>
            </div>
            <div className="vis-track-hero">
              <img
                src="https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=120&q=80"
                alt="After Dark"
                className="vis-cover"
              />
              <div>
                <h4 className="vis-title font-editorial">After Dark</h4>
                <p className="vis-artist">Mr.Kitty · Time</p>
                <span className="vis-tag">Spotify.exe · Detectando</span>
              </div>
            </div>
            <div className="vis-bar-row">
              <span>03:41 / 04:18</span>
              <span>85% calificada ✓</span>
            </div>
            <div className="vis-progress-track">
              <div className="vis-progress-fill" style={{ width: "85%" }} />
            </div>
          </div>
        </div>
      </section>

      {/* Feature Block 2: Lugares y Diario */}
      <section className="feature-block reverse" id="lugares">
        <div className="feature-block-text">
          <span className="feature-block-num">02</span>
          <h2 className="feature-block-title font-editorial">Lugares y contextos</h2>
          <p className="feature-block-desc">
            La música nunca suena en el vacío: siempre ocurre en un espacio físico. Moodm te ayuda a entender en qué momentos y entornos recurres a ciertos sonidos.
          </p>

          <div className="feature-checklist">
            <div className="check-item"><CheckCircle2 size={16} className="check-icon" /><span>Rutas frecuentes y trayectos cotidianos</span></div>
            <div className="check-item"><CheckCircle2 size={16} className="check-icon" /><span>Distribución por entornos (Casa, Estudio, Gimnasio)</span></div>
            <div className="check-item"><CheckCircle2 size={16} className="check-icon" /><span>Momentos del día (Mañana, Tarde, Noche)</span></div>
          </div>

          <Link href="/biblioteca" className="feature-cta-link">
            <span>Ver cómo se organiza tu biblioteca</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        <div className="feature-block-visual">
          <div className="visual-card">
            <div className="visual-card-header">
              <MapPin size={16} className="vis-icon" />
              <span>Distribución geográfica de escucha</span>
            </div>
            <div className="vis-geo-list">
              <div className="geo-row"><span>Casa</span><span className="geo-bar" style={{ width: "60%" }} /><strong>42%</strong></div>
              <div className="geo-row"><span>Transporte</span><span className="geo-bar" style={{ width: "40%" }} /><strong>28%</strong></div>
              <div className="geo-row"><span>Escuela / Trabajo</span><span className="geo-bar" style={{ width: "24%" }} /><strong>15%</strong></div>
              <div className="geo-row"><span>Gimnasio</span><span className="geo-bar" style={{ width: "18%" }} /><strong>12%</strong></div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Block 3: Línea de tiempo */}
      <section className="feature-block" id="linea-tiempo">
        <div className="feature-block-text">
          <span className="feature-block-num">03</span>
          <h2 className="feature-block-title font-editorial">Línea de tiempo cronológica</h2>
          <p className="feature-block-desc">
            ¿Recuerdas aquella noche lluviosa en la que escuchaste un disco entero de principio a fin? La línea de tiempo conserva cada reproducción en su contexto exacto.
          </p>

          <Link href="/estadisticas" className="feature-cta-link">
            <span>Explorar estadísticas profundas</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        <div className="feature-block-visual">
          <div className="visual-card">
            <div className="visual-card-header">
              <Clock size={16} className="vis-icon" />
              <span>Historial cronológico</span>
            </div>
            <div className="timeline-mini-list">
              <div className="tl-item"><span className="tl-hr">22:14</span><span>After Dark · Mr.Kitty</span><span className="tl-loc">Casa</span></div>
              <div className="tl-item"><span className="tl-hr">21:47</span><span>Starboy · The Weeknd</span><span className="tl-loc">Gimnasio</span></div>
              <div className="tl-item"><span className="tl-hr">20:32</span><span>No Surprises · Radiohead</span><span className="tl-loc">Transporte</span></div>
              <div className="tl-item"><span className="tl-hr">18:11</span><span>Space Song · Beach House</span><span className="tl-loc">Escuela</span></div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
