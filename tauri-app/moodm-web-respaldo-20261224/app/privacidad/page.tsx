import Link from "next/link";
import { ShieldCheck, XCircle, Database, Lock, Server, Trash2, ArrowRight } from "lucide-react";
import "./privacidad.css";

export const metadata = {
  title: "Privacidad — moodm.",
  description: "Tratamiento ético y arquitectura local-first de Moodm. Tus datos son exclusivamente tuyos.",
};

export default function PrivacidadPage() {
  const whatWeNeverDo = [
    "No escucha tu micrófono en ningún momento.",
    "No graba ni digitaliza el flujo de audio que reproduces.",
    "No vende ni comparte tu historial musical con anunciantes o corredores de datos.",
    "No lee ni escanea tus archivos personales, carpetas o documentos del disco duro.",
    "No rastrea tu ubicación por GPS: las etiquetas de lugar son asignadas por ti.",
  ];

  return (
    <div className="container subpage-container">
      <header className="subpage-header">
        <span className="subpage-kicker">COMPROMISO ÉTICO</span>
        <h1 className="subpage-title font-editorial">
          Tus gustos son tuyos.<br />
          Tus datos también.
        </h1>
        <p className="subpage-subtitle">
          Moodm fue diseñado desde la primera línea de código bajo una arquitectura <strong>local-first</strong>: tu ordenador es el dueño legítimo de tu información.
        </p>
      </header>

      {/* Architecture Diagram: Local-First */}
      <section className="architecture-box">
        <div className="arch-header">
          <Database size={18} className="arch-icon" />
          <h2 className="arch-title font-editorial">Cómo se almacenan tus datos</h2>
        </div>

        <div className="arch-flow-diagram">
          <div className="arch-node local">
            <span className="node-env">TU ORDENADOR (WINDOWS)</span>
            <ul className="node-list">
              <li>• Base de datos SQLite local (moodm.db)</li>
              <li>• Historial completo de escuchas</li>
              <li>• Índices de repeticiones y tiempos</li>
              <li>• Caché de portadas descargadas</li>
            </ul>
            <span className="node-badge-priv">Almacenamiento Local 100% Autónomo</span>
          </div>

          <div className="arch-connector">
            <Lock size={16} />
            <span>Sincronización Opcional (Cifrado E2E)</span>
          </div>

          <div className="arch-node cloud">
            <span className="node-env">MOODM CLOUD (CLOUDFLARE)</span>
            <ul className="node-list">
              <li>• Solo si inicias sesión voluntariamente</li>
              <li>• Copia de seguridad en la nube</li>
              <li>• Cifrado en reposo y en tránsito</li>
              <li>• Sin perfiles de rastreo entre dispositivos</li>
            </ul>
            <span className="node-badge-opt">Totalmente Opcional</span>
          </div>
        </div>
      </section>

      {/* WHAT MOODM DOES NOT DO */}
      <section className="never-box">
        <span className="never-tag">LÍNEAS ROJAS INQUEBRANTABLES</span>
        <h2 className="never-title font-editorial">Lo que Moodm nunca hará</h2>
        
        <div className="never-list">
          {whatWeNeverDo.map((item, idx) => (
            <div key={idx} className="never-item">
              <XCircle size={18} className="never-icon" />
              <span>{item}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Data Erasure */}
      <section className="erasure-box">
        <div className="erasure-text">
          <Trash2 size={22} className="erasure-icon" />
          <div>
            <h3 className="erasure-title font-editorial">Eliminación completa en un solo clic</h3>
            <p className="erasure-desc">
              Si en algún momento decides no seguir usando Moodm, puedes presionar el botón de reinicio dentro de la aplicación o borrar la carpeta de la base de datos. No quedan copias ocultas ni telemetría residual.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
