import Link from "next/link";
import { ArrowRight, Flame, BarChart3, TrendingUp, Calendar, Clock, Disc, Sparkles } from "lucide-react";
import "./estadisticas.css";

export const metadata = {
  title: "Estadísticas — moodm.",
  description: "Análisis profundo de hábitos musicales: tiempo real, géneros, repeticiones y patrones horarios.",
};

export default function EstadisticasPage() {
  return (
    <div className="container subpage-container">
      <header className="subpage-header">
        <span className="subpage-kicker">ANÁLISIS PROFUNDO</span>
        <h1 className="subpage-title font-editorial">
          Descubre cómo suenas.
        </h1>
        <p className="subpage-subtitle">
          Tus hábitos musicales explicados con contexto, profundidad y elegancia, sin reducirlos a una cifra publicitaria de fin de año.
        </p>
      </header>

      {/* Metrics Highlights Showcase */}
      <section className="stats-hero-banner">
        <div className="stats-big-tile">
          <span className="sb-label">Tiempo total escuchado</span>
          <span className="sb-num font-editorial">48 h 27 min</span>
          <span className="sb-trend">↑ 12% respecto al mes anterior</span>
        </div>

        <div className="stats-big-tile">
          <span className="sb-label">Canciones diferentes</span>
          <span className="sb-num font-editorial">1,284</span>
          <span className="sb-sub">En 387 artistas y 912 álbumes</span>
        </div>

        <div className="stats-big-tile">
          <span className="sb-label">Tema más repetido</span>
          <span className="sb-num font-editorial">Luna Gris</span>
          <span className="sb-sub">267 reproducciones en bucle</span>
        </div>

        <div className="stats-big-tile">
          <span className="sb-label">Género dominante</span>
          <span className="sb-num font-editorial">Indie Rock</span>
          <span className="sb-sub">28% de tu tiempo registrado</span>
        </div>
      </section>

      {/* Favoritos calculados */}
      <section className="philosophical-box">
        <div className="philo-content">
          <span className="philo-tag">CONCEPTO CENTRAL</span>
          <h2 className="philo-title font-editorial">
            Lo que dices que te gusta<br />
            no siempre es lo que más escuchas.
          </h2>
          <p className="philo-p">
            A menudo consideramos como nuestro artista predilecto a quien admiramos intelectualmente, pero cuando revisamos las noches de trabajo o los trayectos cotidianos, la realidad sonora suele ser otra.
          </p>
          <div className="philo-badges-row">
            <div className="p-badge"><span>Tu canción favorita calculada</span><strong>Space Song</strong></div>
            <div className="p-badge"><span>Tu tema refugio nocturno</span><strong>Luna Gris</strong></div>
            <div className="p-badge"><span>Tu artista más constante</span><strong>Kanye West</strong></div>
          </div>
          <p className="philo-quote">
            «Moodm analiza patrones de escucha reales. No decide tus gustos por ti.»
          </p>
        </div>
      </section>

      {/* Breakdown Dimensions */}
      <section className="dimensions-section">
        <h3 className="dim-sec-title font-editorial">Los 6 ejes de análisis de Moodm</h3>
        <div className="dimensions-grid">
          <div className="dim-card">
            <Clock size={18} className="dim-icon" />
            <h4 className="dim-title">Tiempo real vs Reproducciones</h4>
            <p className="dim-desc">Distingue entre temas de 2 minutos escuchados rápidamente y suites de 12 minutos que definen tus tardes.</p>
          </div>

          <div className="dim-card">
            <Flame size={18} className="dim-icon" />
            <h4 className="dim-title">Bucles y obsesiones</h4>
            <p className="dim-desc">Detecta automáticamente las canciones que escuchas en repetición inmediata (≥ 3 veces seguidas).</p>
          </div>

          <div className="dim-card">
            <Calendar size={18} className="dim-icon" />
            <h4 className="dim-title">Horarios y momentos</h4>
            <p className="dim-desc">Mapa de calor semanal para entender a qué horas necesitas energía y a qué horas buscas desconexión.</p>
          </div>

          <div className="dim-card">
            <TrendingUp size={18} className="dim-icon" />
            <h4 className="dim-title">Evolución de géneros</h4>
            <p className="dim-desc">Gráficas que revelan transiciones en tus estados de ánimo y cómo varían según las estaciones.</p>
          </div>

          <div className="dim-card">
            <BarChart3 size={18} className="dim-icon" />
            <h4 className="dim-title">Filtros temporales</h4>
            <p className="dim-desc">Alterna entre vistas de Hoy, Semana, Mes, Año o Histórico total con un solo clic.</p>
          </div>

          <div className="dim-card">
            <Sparkles size={18} className="dim-icon" />
            <h4 className="dim-title">Insights de IA local</h4>
            <p className="dim-desc">Observaciones redactadas que sintetizan tus comportamientos sin compartir tu biblioteca con terceros.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
