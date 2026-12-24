import "./terminos.css";

export const metadata = {
  title: "Términos de Servicio y Licencia — moodm.",
  description: "Condiciones legales y de uso de la aplicación y servicios web de Moodm.",
};

export default function TerminosPage() {
  return (
    <div className="container subpage-container">
      <header className="subpage-header">
        <span className="subpage-kicker">MARCO LEGAL</span>
        <h1 className="subpage-title font-editorial">
          Términos de servicio.
        </h1>
        <p className="subpage-subtitle">
          Condiciones claras, directas y sin cláusulas ocultas sobre el uso del software Moodm y los servicios de moodm.com.
        </p>
      </header>

      <div className="legal-article-card">
        <section className="legal-section">
          <h2 className="legal-h2 font-editorial">1. Propósito y Licencia de Uso</h2>
          <p className="legal-p">
            Moodm es una herramienta personal de análisis y organización musical. Al descargar la aplicación para Windows, se te otorga una licencia personal, no exclusiva y gratuita para ejecutar el software en tus dispositivos personales.
          </p>
        </section>

        <section className="legal-section">
          <h2 className="legal-h2 font-editorial">2. Propiedad de tus Datos</h2>
          <p className="legal-p">
            Todos los datos generados por tu actividad musical (historial de pistas, marcas de tiempo, géneros calculados y lugares) son de tu propiedad exclusiva. Moodm no reclama ningún derecho comercial ni titularidad sobre tu biblioteca musical ni sobre las estadísticas generadas.
          </p>
        </section>

        <section className="legal-section">
          <h2 className="legal-h2 font-editorial">3. Metadatos y Derechos de Terceros</h2>
          <p className="legal-p">
            Los nombres de artistas, canciones, álbumes y portadas de discos son propiedad de sus respectivos autores, sellos discográficos y titulares de derechos. Moodm únicamente organiza y presenta dicha información con fines de indexación y archivo personal.
          </p>
        </section>

        <section className="legal-section">
          <h2 className="legal-h2 font-editorial">4. Descargo de Responsabilidad</h2>
          <p className="legal-p">
            El software se proporciona «tal cual», sin garantías expresas o implícitas sobre la disponibilidad ininterrumpida de servicios de terceros (como las APIs de reproductores multimedia externos).
          </p>
        </section>
      </div>
    </div>
  );
}
