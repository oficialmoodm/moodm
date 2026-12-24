import Link from "next/link";
import { ArrowRight, BookOpen, Sparkles, Disc, Clock } from "lucide-react";
import "./historias.css";

export const metadata = {
  title: "Historias — moodm.",
  description: "El contexto editorial detrás de cada álbum y artista, conectado con tu propia historia personal.",
};

export default function HistoriasPage() {
  return (
    <div className="container subpage-container">
      <header className="subpage-header">
        <span className="subpage-kicker">PERIODISMO Y MEMORIA MUSICAL</span>
        <h1 className="subpage-title font-editorial">
          Detrás de cada canción<br />
          hay algo que contar.
        </h1>
        <p className="subpage-subtitle">
          Moodm une el periodismo cultural y las anécdotas de producción con tu propia bitácora personal. No solo sabes qué pasó con el disco: sabes qué pasó contigo mientras lo escuchabas.
        </p>
      </header>

      {/* Magazine Cover Article: Blonde */}
      <article className="magazine-feature-card">
        <div className="mag-media-col">
          <img
            src="https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&q=80"
            alt="Blonde Editorial"
            className="mag-hero-photo"
          />
          <span className="mag-photo-caption">Frank Ocean en los estudios Abbey Road, Londres.</span>
        </div>

        <div className="mag-content-col">
          <div className="mag-meta-row">
            <span className="mag-tag">ENSAYO EDITORIAL</span>
            <span className="mag-date">Publicado en 2016 · 17 temas</span>
          </div>

          <h2 className="mag-title font-editorial">
            Blonde: La soledad como arquitectura sonora
          </h2>

          <p className="mag-lead font-editorial">
            Grabado en absoluto secretismo entre Londres, Nueva York y Los Ángeles, Blonde no fue concebido como un álbum pop, sino como una reconstrucción íntima de la memoria juvenil.
          </p>

          <p className="mag-p">
            La decisión de eliminar casi toda la percusión tradicional y dejar que la guitarra eléctrica de Buddy Ross y la voz filtrada de Frank guiaran las canciones creó una atmósfera que redefinió el R&B moderno. Colaboradores como Beyoncé, André 3000, James Blake y Rostam Batmanglij aportaron capas sutiles que tardan años en descubrirse por completo.
          </p>

          {/* THE SIGNATURE MOODM DIFFERENCE: TU HISTORIA PERSONAL */}
          <div className="mag-user-history-box">
            <div className="muh-header">
              <Sparkles size={14} className="muh-sparkle" />
              <span className="muh-title font-editorial">Tu Historia con este Álbum</span>
            </div>

            <div className="muh-grid">
              <div className="muh-item">
                <span className="muh-lbl">Primera escucha</span>
                <span className="muh-val">12 de septiembre</span>
              </div>
              <div className="muh-item">
                <span className="muh-lbl">Reproducciones</span>
                <span className="muh-val">184 veces</span>
              </div>
              <div className="muh-item">
                <span className="muh-lbl">Canción clave</span>
                <span className="muh-val">Nights</span>
              </div>
              <div className="muh-item">
                <span className="muh-lbl">Tiempo total</span>
                <span className="muh-val">14 h 32 min</span>
              </div>
            </div>

            <p className="muh-note">
              Registrado principalmente durante tus trayectos nocturnos en CDMX.
            </p>
          </div>
        </div>
      </article>

      {/* Secondary Story Cards */}
      <section className="secondary-stories-grid">
        <div className="story-snippet-card">
          <img
            src="https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&q=80"
            alt="Arctic Monkeys"
            className="snippet-img"
          />
          <div className="snippet-info">
            <span className="snippet-tag">ANÉCDOTA DE ESTUDIO</span>
            <h3 className="snippet-title font-editorial">505 y el órgano de Ennio Morricone</h3>
            <p className="snippet-desc">Cómo un sample de la banda sonora de El Bueno, el Malo y el Feo se convirtió en el cierre más icónico de Arctic Monkeys.</p>
            <span className="snippet-user-link">Lo has escuchado 95 veces en Moodm →</span>
          </div>
        </div>

        <div className="story-snippet-card">
          <img
            src="https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=500&q=80"
            alt="Beach House"
            className="snippet-img"
          />
          <div className="snippet-info">
            <span className="snippet-tag">INFLUENCIAS</span>
            <h3 className="snippet-title font-editorial">Depression Cherry: La búsqueda de la lentitud</h3>
            <p className="snippet-desc">Por qué Beach House decidió volver a cajas de ritmo analógicas en un mundo dominado por el streaming acelerado.</p>
            <span className="snippet-user-link">Tu canción #1 calculada: Space Song →</span>
          </div>
        </div>
      </section>
    </div>
  );
}
