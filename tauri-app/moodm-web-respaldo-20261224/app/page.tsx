import Link from "next/link";
import { ArrowRight } from "lucide-react";
import "./home.css";

const bloques = [
  {
    id: "escuchar",
    kicker: "Escuchar",
    titulo: "Tu música, con más detalle.",
    items: [
      ["Letras sincronizadas", "Siguen la canción línea por línea, con ajuste de latencia por dispositivo."],
      ["Álbumes curados", "Una selección para escuchar de principio a fin."],
      ["Calificación 1–10", "Ponle nota a cada canción."],
      ["Playlists", "Arma y organiza tus propias listas."],
    ],
  },
  {
    id: "entender",
    kicker: "Entender",
    titulo: "Lo que escuchas, en claro.",
    items: [
      ["Pulse", "Describe el ánimo de tu música con estimaciones, sin diagnosticarte."],
      ["Replay", "Tu año en canciones, artistas y minutos."],
      ["Historias", "Tus sesiones de escucha convertidas en un recorrido."],
      ["Medallas", "Logros que se desbloquean al escuchar."],
    ],
  },
  {
    id: "hacer-tuyo",
    kicker: "Hacerlo tuyo",
    titulo: "Se adapta a tu escritorio.",
    items: [
      ["Widget Nova", "Controla lo que suena desde un widget flotante."],
      ["Pixel Edition", "Toda la app en versión pixel art."],
      ["Mō", "La mascota que te guía en cada sección."],
      ["MESH", "Conecta tus dispositivos y controla la reproducción."],
    ],
  },
  {
    id: "cuidar",
    kicker: "Cuidar",
    titulo: "Local por defecto. Tú decides qué compartir.",
    items: [
      ["Bóveda", "Archivos .moodm cifrados."],
      ["Historial", "Revisa lo que has escuchado, día por día."],
      ["Cuenta", "Recuperación con código temporal."],
      ["Actualizaciones", "Directo desde la app."],
    ],
  },
];

export default function HomePage() {
  return (
    <div className="home">
      <section className="hero container">
        <p className="kicker">moodm 15 · para Windows</p>
        <h1 className="font-editorial">
          Más que música,<br />
          <em>una historia tuya.</em>
        </h1>
        <p className="lead">
          Escucha, sigue la letra y descubre qué dice tu música de tus días.
        </p>
        <div className="actions">
          <Link href="/descargar" className="btn solid">
            Descargar para Windows <ArrowRight size={16} />
          </Link>
          <a href="#escuchar" className="btn ghost">Ver funciones</a>
        </div>
        <div className="vinyl" aria-hidden="true"><span /></div>
      </section>

      <nav className="index container" aria-label="Secciones">
        {bloques.map((b) => (
          <a key={b.id} href={`#${b.id}`}>{b.kicker}</a>
        ))}
      </nav>

      {bloques.map((b) => (
        <section key={b.id} id={b.id} className="block container">
          <div>
            <p className="kicker">{b.kicker}</p>
            <h2 className="font-editorial">{b.titulo}</h2>
          </div>
          <dl>
            {b.items.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}

      <section className="final container">
        <h2 className="font-editorial">Empieza tu historia.</h2>
        <div className="actions">
          <Link href="/descargar" className="btn solid">
            Descargar <ArrowRight size={16} />
          </Link>
          <Link href="/requisitos" className="btn ghost">Requisitos</Link>
        </div>
      </section>
    </div>
  );
}
