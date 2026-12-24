import { useEffect, useState } from 'react';
import type { MoodmCollection } from './collectionsStore';
import './playlistReplay.css';

const FALLBACK = ['#ff7da6', '#4fd6b4', '#7db4ff', '#ff9b6a', '#b3a8ff'];
const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function PlaylistReplay({ active }: { active: MoodmCollection }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(
    () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );

  const tracks = active.tracks;
  const colors = active.palette?.length ? active.palette : FALLBACK;
  const timed = tracks.filter((t) => t.durationMs > 0).sort((a, b) => b.durationMs - a.durationMs);
  const totalMin = Math.round(timed.reduce((sum, t) => sum + t.durationMs, 0) / 60000);

  const scenes = [
    { kicker: 'Replay de tu playlist', title: 'Tu playlist suena así', sub: active.name },
    {
      kicker: 'En total',
      title: `${tracks.length} ${tracks.length === 1 ? 'canción' : 'canciones'}`,
      sub: totalMin ? `${totalMin} minutos de música` : '',
    },
    ...(timed.length > 1
      ? [
          { kicker: 'La más larga', title: timed[0].title, sub: `${timed[0].artists}\n${clock(timed[0].durationMs)}` },
          {
            kicker: 'La más corta',
            title: timed[timed.length - 1].title,
            sub: `${timed[timed.length - 1].artists}\n${clock(timed[timed.length - 1].durationMs)}`,
          },
        ]
      : []),
    {
      kicker: 'Así empieza',
      title: 'Las primeras',
      sub: tracks.slice(0, 5).map((t, i) => `${i + 1}. ${t.title}`).join('\n'),
    },
    { kicker: 'Fin', title: 'Dale play otra vez', sub: active.name },
  ];

  const count = scenes.length;
  const index = step % count;
  const scene = scenes[index];

  useEffect(() => {
    if (!playing || !tracks.length) return;
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') setStep((s) => (s + 1) % count);
    }, 4500);
    return () => window.clearInterval(id);
  }, [playing, count, tracks.length, step]);

  if (!tracks.length) return <p>Añade canciones a esta playlist para ver su Replay.</p>;

  return (
    <section className="plr" aria-label={`Replay de ${active.name}`}>
      <div className="plr-mosaic" aria-hidden="true">
        {Array.from({ length: 48 }, (_, i) => (
          <div key={i} style={{ background: colors[(i + (i >> 3)) % colors.length] }}>
            <i
              className={`s${(i * 7 + (i >> 2)) % 4}`}
              style={{
                background: colors[(i * 3 + 2) % colors.length],
                rotate: `${((i * 3) % 4) * 90}deg`,
                animationDelay: `${(i % 7) * 0.4}s`,
              }}
            />
          </div>
        ))}
      </div>
      <div className="plr-card">
        <div className="plr-progress" aria-hidden="true">
          {scenes.map((s, i) => (
            <u key={s.kicker} className={i <= index ? 'on' : ''} />
          ))}
        </div>
        <span>{scene.kicker}</span>
        <h2>{scene.title}</h2>
        <p>{scene.sub}</p>
        <div className="plr-controls">
          <button type="button" onClick={() => setStep((index + count - 1) % count)}>Anterior</button>
          <button type="button" onClick={() => setPlaying((v) => !v)}>{playing ? 'Pausar' : 'Reproducir'}</button>
          <button type="button" onClick={() => setStep((index + 1) % count)}>Siguiente</button>
        </div>
      </div>
    </section>
  );
}
