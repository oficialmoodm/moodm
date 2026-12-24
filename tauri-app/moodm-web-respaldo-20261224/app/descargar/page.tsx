import Link from "next/link";
import { Download, CheckCircle2, ShieldCheck, Cpu, HardDrive, ArrowRight, Laptop } from "lucide-react";
import "./descargar.css";

export const metadata = {
  title: "Descargar Moodm para Windows — moodm.",
  description: "Descarga oficial de Moodm para Windows 10 y Windows 11 (64-bit). Sin publicidad y diseñado para tu privacidad.",
};

export default function DescargarPage() {
  return (
    <div className="container subpage-container">
      <header className="subpage-header">
        <span className="subpage-kicker">DISTRIBUCIÓN OFICIAL</span>
        <h1 className="subpage-title font-editorial">
          Descarga Moodm<br />
          para Windows.
        </h1>
        <p className="subpage-subtitle">
          Instala la aplicación nativa y comienza a registrar tu historial musical hoy mismo. Rápida, ligera y con consumo mínimo de batería.
        </p>
      </header>

      {/* Main Download Card */}
      <section className="download-center-card">
        <div className="dl-main-col">
          <div className="dl-badge-os">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M0 3.449L9.75 2.1v9.451H0m10.949-9.602L24 0v11.4H10.949M0 12.6h9.75v9.451L0 20.699M10.949 12.6H24V24l-12.951-1.801"/>
            </svg>
            <span>Windows 11 / Windows 10 (64-bit)</span>
          </div>

          <h2 className="dl-product-name font-editorial">Moodm para Windows</h2>
          <p className="dl-product-sub">Versión 1.0.0 · Compilación nativa Tauri x64</p>

          <div className="dl-cta-row">
            {/* Direct download link targeting the built executable */}
            <a
              href="/downloads/moodm.exe"
              download
              className="btn-download-hero"
            >
              <Download size={18} />
              <span>Descargar Moodm (4.2 MB)</span>
            </a>

            <Link href="/requisitos" className="btn-secondary-video">
              Ver requisitos
            </Link>
          </div>

          <div className="dl-metadata-pills">
            <div><span className="meta-k">Instalador:</span><span className="meta-v">moodm.exe</span></div>
            <div><span className="meta-k">Fecha:</span><span className="meta-v">22 Sep 2026</span></div>
            <div><span className="meta-k">Arquitectura:</span><span className="meta-v">x86_64</span></div>
          </div>
        </div>

        {/* Security & Integrity Badges */}
        <div className="dl-badges-col">
          <h3 className="badges-col-title font-editorial">Garantías de software</h3>
          <ul className="badges-list">
            <li><CheckCircle2 size={16} className="b-icon" /><span>Aplicación verificada y optimizada</span></li>
            <li><CheckCircle2 size={16} className="b-icon" /><span>Conexión HTTPS y Cloudflare CDN</span></li>
            <li><CheckCircle2 size={16} className="b-icon" /><span>Sin publicidad ni banners de terceros</span></li>
            <li><CheckCircle2 size={16} className="b-icon" /><span>Base de datos SQLite local-first</span></li>
          </ul>

          <Link href="/novedades" className="notes-link">
            <span>Notas de la versión 1.0.0</span>
            <ArrowRight size={13} />
          </Link>
        </div>
      </section>

      {/* Mobile Notice (Shown if user visits on mobile) */}
      <section className="mobile-notice-box">
        <Laptop size={24} className="mobile-notice-icon" />
        <div className="mobile-notice-text">
          <strong>¿Estás en un teléfono móvil?</strong>
          <p>Moodm es una aplicación nativa exclusiva para ordenadores con Windows. Abre esta misma página (moodm.com/descargar) desde tu PC para instalarla.</p>
        </div>
      </section>
    </div>
  );
}
