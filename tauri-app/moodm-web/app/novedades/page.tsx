import Link from "next/link";
import { Sparkles, Check, ArrowRight } from "lucide-react";
import "./novedades.css";

export const metadata = {
  title: "Novedades y Registro de Cambios — moodm.",
  description: "Historial de versiones, actualizaciones y mejoras del software Moodm.",
};

export default function NovedadesPage() {
  const versions = [
    {
      version: "1.0.0",
      date: "22 de septiembre de 2026",
      tag: "LANZAMIENTO OFICIAL",
      headline: "El nacimiento de Moodm para Windows",
      highlights: [
        "Detección nativa en tiempo real mediante Windows GSMTC (Spotify, Apple Music, YouTube, VLC).",
        "Diseño dark brutalist con pósters editoriales y tipografía serif integrada.",
        "Módulo de Lugares y Rutas con cálculo de distancias y visualización en mapa nocturno.",
        "Línea de tiempo cronológica con contexto y estados de ánimo.",
        "Mapa de calor de repeticiones (24h × 7 días) y detección automática de bucles.",
        "Almacenamiento 100% local en SQLite con opción de sincronización cifrada.",
      ],
    },
    {
      version: "0.9.0",
      date: "Agosto de 2026",
      tag: "BETA CERRADA",
      headline: "Arquitectura base en Rust y Tauri",
      highlights: [
        "Migración completa de prototipo a Tauri 2 con consumo mínimo de RAM.",
        "Primer motor de calificación de canciones (umbral de 30 segundos).",
        "Diseño preliminar del sistema de diseño y paleta de colores.",
      ],
    },
  ];

  return (
    <div className="container subpage-container">
      <header className="subpage-header">
        <span className="subpage-kicker">HISTORIAL DE VERSIONES</span>
        <h1 className="subpage-title font-editorial">
          Novedades de Moodm.
        </h1>
        <p className="subpage-subtitle">
          Descubre las nuevas características, optimizaciones y correcciones que incorporamos con cada actualización de la aplicación.
        </p>
      </header>

      <div className="changelog-list">
        {versions.map((ver) => (
          <article key={ver.version} className="changelog-card">
            <div className="changelog-header-row">
              <div className="ver-badge-box">
                <span className="ver-number">v{ver.version}</span>
                <span className="ver-tag">{ver.tag}</span>
              </div>
              <span className="ver-date">{ver.date}</span>
            </div>

            <h2 className="changelog-headline font-editorial">{ver.headline}</h2>

            <ul className="changelog-bullets">
              {ver.highlights.map((h, i) => (
                <li key={i}>
                  <Check size={15} className="bullet-check" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}
