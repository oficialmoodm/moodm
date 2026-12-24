"use client";
import Link from "next/link";
import { useState } from "react";
import "./home.css";

const momentos = [
  { hora: "08:10", animo: "Despertando", nota: "Canciones suaves para arrancar.", color: "#f59e0b" },
  { hora: "14:30", animo: "Concentración", nota: "Un álbum completo, sin saltos.", color: "#1ed760" },
  { hora: "19:45", animo: "Energía", nota: "La que repetiste camino a casa.", color: "#ef4444" },
  { hora: "01:20", animo: "Calma", nota: "Lo último antes de dormir.", color: "#8b9cff" },
];

const bloques = [
  ["Escuchar", "Tu música, con más detalle.", "Letras sincronizadas, álbumes curados, playlists y una nota del 1 al 10 para cada canción."],
  ["Entender", "Lo que escuchas, en claro.", "Pulse estima el ánimo de tu música sin diagnosticarte. Replay resume tu año e Historias convierte tus sesiones en un recorrido."],
  ["Hacerlo tuyo", "Se adapta a tu escritorio.", "Widget Nova flotante, Pixel Edition, Mō como guía y MESH para conectar tus dispositivos."],
  ["Cuidar", "Local por defecto.", "Bóveda con archivos .moodm cifrados y tu historial día por día. Tú decides qué compartir."],
];

export default function HomePage() {
  const [i, setI] = useState(3);
  const m = momentos[i];
  return (
    <div className="home" style={{ "--mood": m.color } as React.CSSProperties}>
      <section className="hero container">
        <div>
          <h1 className="font-editorial">Más que música, una historia tuya.</h1>
          <p className="lead">Moodm para Windows guarda lo que escuchas y te muestra cómo suenan tus días.</p>
          <div className="actions">
            <Link href="/descargar" className="btn solid">Descargar para Windows</Link>
            <a href="#funciones" className="btn">Ver funciones</a>
          </div>
        </div>
        <div className="dia">
          <p className="ejemplo">Un día de ejemplo. Elige una hora.</p>
          <div className="disco" aria-hidden="true"><span /></div>
          <div aria-live="polite">
            <h2 className="font-editorial">{m.animo}</h2>
            <p>{m.nota}</p>
          </div>
          <div className="horas">
            {momentos.map((x, n) => (
              <button key={x.hora} type="button" aria-pressed={n === i} onClick={() => setI(n)}>{x.hora}</button>
            ))}
          </div>
        </div>
      </section>
      <section id="funciones" className="container">
        {bloques.map(([k, t, d]) => (
          <article key={k} className="fila">
            <h3>{k}</h3>
            <h2 className="font-editorial">{t}</h2>
            <p>{d}</p>
          </article>
        ))}
      </section>
      <section className="final container">
        <h2 className="font-editorial">Empieza tu historia<span>.</span></h2>
        <div className="actions">
          <Link href="/descargar" className="btn solid">Descargar para Windows</Link>
          <Link href="/requisitos" className="btn">Ver requisitos</Link>
        </div>
      </section>
    </div>
  );
}