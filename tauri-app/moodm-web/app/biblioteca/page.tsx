import Link from "next/link";
import { ArrowRight, User, Disc, Music, Layers, Heart, Clock } from "lucide-react";
import "./biblioteca.css";

export const metadata = {
  title: "Biblioteca — moodm.",
  description: "Descubre cómo Moodm organiza tus artistas, álbumes, canciones y géneros con contexto.",
};

export default function BibliotecaPage() {
  const sections = [
    { title: "Artistas", icon: User, desc: "Fichas completas con biografía, discografía, tus canciones más reproducidas y el tiempo total que has compartido con cada creador." },
    { title: "Álbumes", icon: Disc, desc: "Exploración visual por portadas, notas de producción, duración total y tracklists ordenados por tus reproducciones." },
    { title: "Canciones", icon: Music, desc: "El registro de cada tema escuchado, con métricas de repetición, calificaciones de escucha completa y fecha de descubrimiento." },
    { title: "Géneros", icon: Layers, desc: "Mapeo de tus corrientes musicales principales y cómo evoluciona tu gusto a lo largo de las semanas y los meses." },
    { title: "Favoritos y Repeticiones", icon: Heart, desc: "Lo que escuchas en bucle: tus refugios sonoros y los temas que nunca dejas ir." },
    { title: "Historial completo", icon: Clock, desc: "Tu diario musical cronológico con registros exactos de hora, ubicación y contexto." },
  ];

  return (
    <div className="container subpage-container">
      <header className="subpage-header">
        <span className="subpage-kicker">ORGANIZACIÓN INTELIGENTE</span>
        <h1 className="subpage-title font-editorial">
          Toda tu música,<br />
          en un solo lugar.
        </h1>
        <p className="subpage-subtitle">
          Moodm no es solo un contador de canciones: es un archivo vivo de tu vida musical estructurado para descubrir relaciones y recuerdos.
        </p>
      </header>

      {/* Categories Grid */}
      <section className="biblio-categories-grid">
        {sections.map((sec, i) => {
          const Icon = sec.icon;
          return (
            <div key={i} className="biblio-cat-card">
              <div className="biblio-icon-box">
                <Icon size={18} />
              </div>
              <h3 className="biblio-cat-title font-editorial">{sec.title}</h3>
              <p className="biblio-cat-desc">{sec.desc}</p>
            </div>
          );
        })}
      </section>

      {/* Artist Spotlight Showcase: Frank Ocean */}
      <section className="artist-showcase-box">
        <div className="artist-showcase-content">
          <span className="showcase-tag">EJEMPLO DE FICHA DE ARTISTA</span>
          <h2 className="showcase-name font-editorial">Frank Ocean</h2>
          <p className="showcase-quote">
            «Conoce al artista. Y conoce tu propia historia con él.»
          </p>

          <div className="showcase-metrics-bar">
            <div><strong>312</strong><span>Reproducciones</span></div>
            <div><strong>9 h 14 min</strong><span>Tiempo total</span></div>
            <div><strong>42</strong><span>Canciones en biblioteca</span></div>
            <div><strong>12 Sep</strong><span>Primera escucha</span></div>
          </div>

          <div className="showcase-history-block">
            <span className="sh-title">Tu historia personal con Frank Ocean:</span>
            <p className="sh-desc">
              Descubriste a Frank Ocean en el otoño de 2024 con <em>Nights</em>. Tu álbum más recurrente es <em>Blonde</em> (184 reproducciones), escuchándolo principalmente en casa durante las noches de fin de semana.
            </p>
          </div>

          <Link href="/historias" className="feature-cta-link">
            <span>Ver cómo Moodm cuenta las Historias detrás de la música</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        <div className="artist-showcase-media">
          <img
            src="https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&q=80"
            alt="Blonde Album Concept"
            className="showcase-cover-img"
          />
        </div>
      </section>
    </div>
  );
}
