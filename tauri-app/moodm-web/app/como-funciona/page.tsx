import Link from "next/link";
import { ArrowRight, Play, Headphones, Radio, Database, Sparkles, Eye } from "lucide-react";
import "./como-funciona.css";

export const metadata = {
  title: "Cómo funciona — moodm.",
  description: "Explicación técnica y conceptual del sistema de detección y seguimiento musical de Moodm.",
};

export default function ComoFuncionaPage() {
  const steps = [
    {
      num: "1",
      icon: Headphones,
      title: "Escuchas música como siempre",
      desc: "Usa Spotify, Apple Music, YouTube en tu navegador, Tidal, VLC o cualquier reproductor compatible de Windows. No tienes que pulsar 'grabar' ni cambiar de hábitos.",
    },
    {
      num: "2",
      icon: Radio,
      title: "Moodm detecta la sesión multimedia",
      desc: "Mediante el subsistema nativo Windows GSMTC (Global System Media Transport Controls), la app detecta qué pista está sonando sin acceder a tu micrófono ni capturar audio.",
    },
    {
      num: "3",
      icon: Database,
      title: "Construye tu historial local",
      desc: "Cuando una canción supera los 30 segundos, queda calificada y se registra en una base de datos SQLite local dentro de tu propia máquina. Sin intermediarios obligatorios.",
    },
    {
      num: "4",
      icon: Sparkles,
      title: "Calcula hábitos y patrones",
      desc: "El motor de Moodm analiza repeticiones, frecuencias horarias, picos de escucha y clasificaciones por género de forma automática.",
    },
    {
      num: "5",
      icon: Eye,
      title: "Tú exploras tu historia",
      desc: "Abre el dashboard en cualquier momento para ver tu tiempo total escuchado, tus lugares más musicales, tu mapa de repeticiones y las historias editoriales.",
    },
  ];

  return (
    <div className="container subpage-container">
      <header className="subpage-header">
        <span className="subpage-kicker">ARQUITECTURA Y FUNCIONAMIENTO</span>
        <h1 className="subpage-title font-editorial">
          Escucha.<br />
          Moodm se encarga del resto.
        </h1>
        <p className="subpage-subtitle">
          Un sistema ligero construido en Rust y Tauri que respeta los recursos de tu ordenador y la privacidad de tus datos personales.
        </p>
      </header>

      {/* Visual Workflow Pipeline */}
      <section className="workflow-pipeline-box">
        <div className="pipeline-step-node">
          <span className="node-source">Spotify</span>
          <span className="node-track">Space Song · Beach House</span>
        </div>
        <div className="pipeline-arrow">→</div>
        <div className="pipeline-step-node active">
          <span className="node-source">Moodm (Rust)</span>
          <span className="node-track">Detectando sesión GSMTC...</span>
        </div>
        <div className="pipeline-arrow">→</div>
        <div className="pipeline-step-node">
          <span className="node-source">Historial Local</span>
          <span className="node-track">21:42 · 5 min 20 s calificados</span>
        </div>
        <div className="pipeline-arrow">→</div>
        <div className="pipeline-step-node">
          <span className="node-source">Estadísticas</span>
          <span className="node-track">48 h 27 min acumulados</span>
        </div>
      </section>

      {/* 5 Steps Section */}
      <section className="steps-flow-section">
        {steps.map((st) => {
          const Icon = st.icon;
          return (
            <div key={st.num} className="step-card">
              <div className="step-num-badge">{st.num}</div>
              <div className="step-icon-box">
                <Icon size={18} />
              </div>
              <div className="step-info">
                <h3 className="step-title font-editorial">{st.title}</h3>
                <p className="step-desc">{st.desc}</p>
              </div>
            </div>
          );
        })}
      </section>

      {/* Next CTA */}
      <div className="subpage-bottom-cta">
        <div className="bottom-cta-card">
          <div>
            <h3 className="bottom-cta-title font-editorial">¿Te preocupa la privacidad?</h3>
            <p className="bottom-cta-p">Descubre con exactitud qué información recopilamos y qué nunca tocaremos.</p>
          </div>
          <Link href="/privacidad" className="btn-secondary-video">
            <span>Leer sobre privacidad</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    </div>
  );
}
