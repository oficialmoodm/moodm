import { useMemo } from 'react';
import { PulseStoriesHighlight } from '@/features/pulse/PulseWidgets';
import { useArtwork, useMoodm } from './state';

function StoriesArt({
  filename,
  title,
  size = 76,
}: {
  filename?: string | null;
  title: string;
  size?: number;
}) {
  const url = useArtwork(filename, title);
  return (
    <div className="moodm-art" style={{ width: size, height: size }}>
      {url ? <img src={url} alt={`Portada de ${title}`} /> : <span>♫</span>}
    </div>
  );
}

function durationHoursMinutes(ms: number) {
  const m = Math.floor(ms / 60000);
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

function cleanArtist(raw?: string) {
  if (!raw) return '';
  return raw.split(/\s+[—–]\s+/)[0].trim();
}

export function Placeholder({ title, description }: { title: string; description: string }) {
  return (
    <>
      <h1>{title}</h1>
      <p className="moodm-intro">{description}</p>
      <section className="moodm-card">
        <p className="muted">Esta sección está sincronizada con tu entorno local.</p>
      </section>
    </>
  );
}

export function Stories() {
  const { sessions } = useMoodm();
  const valid = useMemo(
    () => [...sessions].filter((s) => !s.Excluded).sort((a, b) => Date.parse(a.StartedAt) - Date.parse(b.StartedAt)),
    [sessions],
  );
  const first = valid[0];
  const longest = useMemo(() => [...valid].sort((a, b) => b.ListenedMs - a.ListenedMs)[0], [valid]);
  const totalHours = (valid.reduce((a, s) => a + s.ListenedMs, 0) / 3600000).toFixed(1);

  return (
    <>
      <h1>Historias & Hitos</h1>
      <p className="moodm-intro">Hitos cronológicos de tu archivo sonoro en este equipo.</p>
      <div className="moodm-grid">
        <section className="moodm-card">
          {first ? (
            <>
              <p className="moodm-kicker">EL ORIGEN DEL ARCHIVO</p>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 14 }}>
                <StoriesArt filename={first.ArtworkPath} title={first.Title} size={76} />
                <div>
                  <h2 style={{ margin: 0 }}>{first.Title}</h2>
                  <p style={{ margin: '4px 0', color: '#c4d4de' }}>
                    {cleanArtist(first.Artist)} ·{' '}
                    {new Date(first.StartedAt).toLocaleDateString('es-MX', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    })}
                  </p>
                  <small className="muted">Primera sesión registrada en tu base de datos.</small>
                </div>
              </div>
            </>
          ) : (
            <p className="muted">Tu historia aparecerá cuando registres tu primera escucha.</p>
          )}
        </section>

        {longest && (
          <section className="moodm-card">
            <p className="moodm-kicker">SESIÓN CONTINUA MÁS EXTENSA</p>
            <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 14 }}>
              <StoriesArt filename={longest.ArtworkPath} title={longest.Title} size={76} />
              <div>
                <h2 style={{ margin: 0 }}>{longest.Title}</h2>
                <p style={{ margin: '4px 0', color: '#c4d4de' }}>
                  {cleanArtist(longest.Artist)} · {durationHoursMinutes(longest.ListenedMs)}
                </p>
                <small className="muted">
                  Acumulado dentro de un total histórico de {totalHours} horas escuchadas.
                </small>
              </div>
            </div>
          </section>
        )}
      </div>
      <div style={{ marginTop: 18 }}>
        <PulseStoriesHighlight />
      </div>
    </>
  );
}
