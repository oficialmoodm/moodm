import Link from "next/link";
import { CheckCircle2, AlertCircle, ArrowRight, Laptop } from "lucide-react";
import "./requisitos.css";

export const metadata = {
  title: "Requisitos del Sistema — moodm.",
  description: "Compatibilidad de hardware y software para ejecutar Moodm en Windows.",
};

export default function RequisitosPage() {
  return (
    <div className="container subpage-container">
      <header className="subpage-header">
        <span className="subpage-kicker">ESPECIFICACIONES TÉCNICAS</span>
        <h1 className="subpage-title font-editorial">
          Requisitos del sistema.
        </h1>
        <p className="subpage-subtitle">
          Moodm está optimizado para funcionar sin impacto apreciable en el rendimiento de tu equipo mientras juegas, trabajas o navegas.
        </p>
      </header>

      {/* Requirements Table Card */}
      <section className="req-table-card">
        <div className="req-row">
          <div className="req-label">Sistema operativo</div>
          <div className="req-val">
            <strong>Windows 11</strong> o <strong>Windows 10</strong> (versión 2004 o superior)
          </div>
        </div>

        <div className="req-row">
          <div className="req-label">Arquitectura</div>
          <div className="req-val">
            64-bit (x86_64). Próximamente soporte nativo para ARM64.
          </div>
        </div>

        <div className="req-row">
          <div className="req-label">Memoria RAM</div>
          <div className="req-val">
            Mínimo <strong>4 GB</strong> · Recomendado <strong>8 GB</strong> (Uso típico de Moodm en segundo plano: ~45 MB).
          </div>
        </div>

        <div className="req-row">
          <div className="req-label">Espacio en disco</div>
          <div className="req-val">
            Aproximadamente <strong>30 MB</strong> de instalación base + espacio para base de datos SQLite (~15 MB por cada 10,000 canciones).
          </div>
        </div>

        <div className="req-row">
          <div className="req-label">Conexión a internet</div>
          <div className="req-val">
            <strong>Opcional</strong> para registro y estadísticas locales. Necesaria únicamente para descargar carátulas y sincronización con Moodm Cloud.
          </div>
        </div>
      </section>

      {/* CTA Box */}
      <div className="req-cta-box">
        <div>
          <h3 className="req-cta-title font-editorial">¿Tu PC cumple los requisitos?</h3>
          <p className="req-cta-desc">Comienza tu viaje con Moodm en menos de 30 segundos.</p>
        </div>
        <Link href="/descargar" className="btn-primary-windows">
          <span>Descargar para Windows</span>
          <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}
