import Link from "next/link";
import { Search, HelpCircle, Radio, Database, Shield, User, RefreshCw, AlertTriangle, ArrowRight } from "lucide-react";
import "./soporte.css";

export const metadata = {
  title: "Soporte y Ayuda — moodm.",
  description: "Centro de ayuda oficial de Moodm: resolución de problemas de detección, privacidad y primeros pasos.",
};

export default function SoportePage() {
  const categories = [
    { title: "Primeros pasos", icon: HelpCircle, desc: "Instalación, permisos de Windows y configuración inicial." },
    { title: "Detección musical", icon: Radio, desc: "Soporte para Spotify, Apple Music, YouTube y navegadores." },
    { title: "Base de datos local", icon: Database, desc: "Ubicación de moodm.db, copias de seguridad y exportación." },
    { title: "Privacidad y borrado", icon: Shield, desc: "Cómo eliminar tu historial y gestión de permisos." },
    { title: "Cuenta y sincronización", icon: User, desc: "Moodm Cloud, inicio de sesión y sincronización multidispositivo." },
    { title: "Problemas técnicos", icon: AlertTriangle, desc: "Resolución de errores de ejecución o WebView2 en Windows." },
  ];

  const faqs = [
    {
      q: "¿Cómo detecta Moodm la música sin escuchar mi micrófono?",
      a: "Moodm utiliza la API oficial de Windows llamada GSMTC (Global System Media Transport Controls). Cualquier aplicación que muestre controles de reproducción en el teclado o barra de tareas transmite estos metadatos al sistema de manera limpia y sin capturar audio.",
    },
    {
      q: "¿Por qué no se registra una canción inmediatamente al empezar?",
      a: "Moodm aplica una regla de calificación: un tema solo se añade a tu historial cuando escuchas al menos 30 segundos continuos. Esto evita contaminar tus estadísticas si estás pasando canciones rápidamente buscando algo que oír.",
    },
    {
      q: "¿Puedo usar Moodm sin conexión a internet?",
      a: "Sí. Toda la lógica de detección, el cálculo de repeticiones y la base de datos residen en tu disco local. La conexión solo se utiliza para descargar carátulas oficiales y sincronizar con la nube si decides iniciar sesión.",
    },
    {
      q: "¿Cómo puedo reiniciar mi cuenta y borrar todos mis datos?",
      a: "Dentro de la aplicación de escritorio, haz clic en tu avatar o pulsa Ctrl+P para abrir el perfil, y selecciona 'Eliminar datos y reiniciar'. Toda la base de datos SQLite se vaciará al instante.",
    },
  ];

  return (
    <div className="container subpage-container">
      <header className="subpage-header">
        <span className="subpage-kicker">CENTRO DE AYUDA</span>
        <h1 className="subpage-title font-editorial">
          ¿En qué podemos ayudarte?
        </h1>
        <p className="subpage-subtitle">
          Guías, preguntas frecuentes y documentación para resolver cualquier duda sobre el funcionamiento de Moodm.
        </p>

        {/* Search Bar */}
        <div className="support-search-wrapper">
          <Search size={18} className="search-icon" />
          <input
            type="text"
            className="support-search-input"
            placeholder="Buscar en preguntas frecuentes, guías o temas..."
          />
        </div>
      </header>

      {/* Categories Grid */}
      <section className="support-cats-grid">
        {categories.map((cat, i) => {
          const Icon = cat.icon;
          return (
            <div key={i} className="support-cat-card">
              <Icon size={20} className="cat-icon" />
              <h3 className="cat-title font-editorial">{cat.title}</h3>
              <p className="cat-desc">{cat.desc}</p>
            </div>
          );
        })}
      </section>

      {/* FAQ Section */}
      <section className="faqs-section">
        <h2 className="faqs-main-title font-editorial">Preguntas frecuentes</h2>
        <div className="faqs-list">
          {faqs.map((faq, i) => (
            <div key={i} className="faq-card">
              <h3 className="faq-question font-editorial">{faq.q}</h3>
              <p className="faq-answer">{faq.a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
