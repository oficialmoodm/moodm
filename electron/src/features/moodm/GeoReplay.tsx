import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import './replay/geo-replay.css';
import { GeoVideo, type VideoData } from './GeoVideo';

const MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];
const num = (v: number) => Math.round(v).toLocaleString('es-MX');
type Track = { key: string; title: string; artist: string; coverRef: string; plays: number };
type Artist = { name: string; coverRef: string; ms: number };

interface Props<T extends Track> {
  year: number;
  years: number[];
  period: 'year' | number;
  colors: string[];
  monthColors: string[][];
  totalMs: number;
  totalPlays: number;
  activeDays: number;
  buckets: number[];
  tracks: T[];
  artists: Artist[];
  onYear: (y: number) => void;
  onPeriod: (p: 'year' | number) => void;
  onPlay: (t: T, q: T[]) => void;
  onStats: () => void;
  intro: boolean;
  onIntroDone: () => void;
  art: (ref: string, alt: string) => ReactNode;
}

function Mosaic({ colors, seed, covers }: { colors: string[]; seed: number; covers: ReactNode[] }) {
  const at = (n: number) => colors[n % colors.length];
  return (
    <div className="geo-mosaic" aria-hidden="true">
      {Array.from({ length: 16 }, (_, i) => {
        const c = [1, 6, 8, 15].indexOf(i);
        return (
          <div key={i} style={{ background: at(i + seed + 1) }}>
            <i
              className={`s${(i * 7 + seed * 3 + (i >> 2)) % 6}`}
              style={{ background: at(i + seed + (i >> 2)), rotate: `${((i * 3 + seed) % 4) * 90}deg` }}
            />
            {c >= 0 && covers[c] && <span>{covers[c]}</span>}
          </div>
        );
      })}
    </div>
  );
}

// Fondo de mosaico geométrico Bauhaus a pantalla completa detrás de toda la vista Replay
function GeoMosaicBackdrop({ colors, seed }: { colors: string[]; seed: number }) {
  const at = (n: number) => colors[((n % colors.length) + colors.length) % colors.length];
  return (
    <div className="geo-bg-mosaic" aria-hidden="true">
      <div className="geo-bg-mosaic-grid">
        {Array.from({ length: 48 }, (_, i) => {
          const shapeIdx = (i * 5 + seed * 7 + (i >> 3)) % 6;
          const rot = (((i * 3 + seed) % 4) * 90);
          return (
            <div
              key={i}
              className="geo-bg-tile"
              style={{
                background: at(i + seed + 1),
                animationDelay: `${(i % 12) * 0.45}s`,
              }}
            >
              <i
                className={`s${shapeIdx}`}
                style={{
                  background: at(i + seed + (i >> 2) + 2),
                  rotate: `${rot}deg`,
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="geo-bg-mosaic-scrim" />
    </div>
  );
}

export function GeoReplay<T extends Track>(p: Props<T>) {
  const [video, setVideo] = useState(false);
  const coverBox = useRef<HTMLDivElement>(null);
  const closeVideo = useCallback(() => {
    setVideo(false);
    p.onIntroDone();
  }, [p.onIntroDone]);

  const month = p.period === 'year' ? null : p.period;
  const name = month === null ? String(p.year) : MONTHS[month].toLowerCase();
  const seed = month === null ? p.year % 4 : month;
  const colors = p.colors.length ? p.colors : ['#a4c7d5', '#35545e', '#8bd8ad', '#f0f0ee'];
  const top = p.tracks.slice(0, 5);
  const topArtists = p.artists.slice(0, 5);
  const max = Math.max(1, ...p.buckets);

  const videoData: VideoData = {
    name,
    totalMs: p.totalMs,
    totalPlays: p.totalPlays,
    activeDays: p.activeDays,
    buckets: p.buckets,
    isYear: month === null,
    tracks: top.map((t) => ({ title: t.title, artist: t.artist, plays: t.plays })),
    artists: topArtists.map((a) => ({ name: a.name, ms: a.ms })),
  };

  // Semilla única ligada al periodo, estadísticas reales, artista #1, canción #1 y paleta.
  const seedKey = [
    p.year,
    p.period,
    Math.round(p.totalMs / 60000),
    p.totalPlays,
    p.activeDays,
    topArtists[0]?.name || '',
    top[0]?.title || '',
    colors.join(','),
  ].join('|');

  const covers = () =>
    Array.from(coverBox.current?.children ?? [], (d) => d.querySelector('img')?.src ?? '');

  return (
    <section
      className="geo-replay"
      style={{ '--g1': colors[0], '--g2': colors[1 % colors.length] } as CSSProperties}
    >
      <GeoMosaicBackdrop key={`bg-${p.year}-${p.period}`} colors={colors} seed={seed + p.year} />
      <div className="geo-replay-inner">
        <div className="geo-bar">
        <span>REPLAY + PLAYLISTS</span>
        <select aria-label="Año del Replay" value={p.year} onChange={(e) => p.onYear(Number(e.target.value))}>
          {p.years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <button onClick={() => p.onPeriod('year')} aria-pressed={month === null}>
          Todo el año
        </button>
        <button onClick={p.onStats}>Estadísticas y playlists</button>
      </div>

      <div className="geo-months">
        {MONTHS.map((m, i) => (
          <button key={m} onClick={() => p.onPeriod(i)} aria-pressed={month === i}>
            <span>
              {(p.monthColors[i] ?? colors).slice(0, 2).map((c, k) => (
                <u key={k} style={{ background: c }} />
              ))}
            </span>
            {m.slice(0, 3)}
          </button>
        ))}
      </div>

      <div className="geo-hero">
        <div>
          <h1>
            Tu {name}
            <br />
            <em>sonó así</em>
          </h1>
          <p>
            {top.length
              ? `${num(p.totalMs / 60000)} minutos, ${num(p.totalPlays)} reproducciones y ${num(p.activeDays)} días con música.`
              : 'Aún no hay escuchas en este periodo. Pon una canción y tu Replay empieza a tomar forma.'}
          </p>
          {top.length > 0 && (
            <button className="geo-play" onClick={() => setVideo(true)}>
              Ver video Replay (3:00)
            </button>
          )}
        </div>
        <Mosaic
          key={`${p.year}-${p.period}`}
          colors={colors}
          seed={seed}
          covers={top.slice(0, 4).map((t) => p.art(t.coverRef, t.title))}
        />
      </div>

      {top.length > 0 && (
        <>
          <div className="geo-cols">
            <div>
              <h2>Canciones principales</h2>
              {top.map((t, i) => (
                <button className="geo-row" key={t.key} onClick={() => p.onPlay(t, p.tracks)}>
                  <b>{i + 1}</b>
                  <span className="geo-art">{p.art(t.coverRef, t.title)}</span>
                  <span className="geo-name">
                    {t.title}
                    <small>{t.artist}</small>
                  </span>
                  <small>{num(t.plays)} veces</small>
                </button>
              ))}
            </div>
            <div>
              <h2 className="is-circle">Artistas principales</h2>
              {topArtists.map((a, i) => (
                <div className="geo-row" key={a.name}>
                  <b>{i + 1}</b>
                  <span className="geo-art is-circle">{p.art(a.coverRef, a.name)}</span>
                  <span className="geo-name">{a.name}</span>
                  <small>{num(a.ms / 60000)} min</small>
                </div>
              ))}
            </div>
          </div>

          <h2 className="is-triangle">Cadencia de escucha</h2>
          <div className="geo-cadence">
            {p.buckets.map((v, i) => (
              <u
                key={i}
                title={`${month === null ? MONTHS[i] : `Día ${i + 1}`}: ${num(v / 60000)} min`}
                className={v === max ? 'is-top' : ''}
                style={{ height: `${Math.max(2, (v / max) * 100)}%` }}
              />
            ))}
          </div>
        </>
      )}

      {/* 0..4 portadas Top 5 canciones, 5..9 portadas Top 5 artistas */}
      <div ref={coverBox} hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <div key={`t-${i}`}>{top[i] && p.art(top[i].coverRef, '')}</div>
        ))}
        {Array.from({ length: 5 }, (_, i) => (
          <div key={`a-${i}`}>{topArtists[i] && p.art(topArtists[i].coverRef, '')}</div>
        ))}
      </div>
      </div>

      {(video || p.intro) && top.length > 0 && (
        <GeoVideo
          data={videoData}
          covers={covers}
          colors={colors}
          seedKey={seedKey}
          fileName={`Moodm Replay ${name}`}
          onClose={closeVideo}
        />
      )}
    </section>
  );
}
