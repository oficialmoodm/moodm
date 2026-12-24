import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/features/auth/store/authStore';
import './mo-guide.css';
import './mo-welcome.css';

function pose(id: string, dialogue: string, duration: number, ...frames: string[]) {
  return { id, dialogue, duration, frames };
}

const MO_SECTIONS: Record<string, ReturnType<typeof pose>> = {
  '/': pose('home', '¡Hola! Soy Mō. En Inicio puedes retomar lo que escuchaste hace poco y ver de un vistazo cómo va tu semana musical.', 1250,
    'translateY(12px) rotate(-8deg)', 'translateY(-11px) rotate(12deg)', 'rotate(-9deg)', 'rotate(5deg)'),
  '/music': pose('music', '¿Ponemos algo? En Música, abre un álbum para ver sus pistas y elige cuál quieres reproducir. Puedes pausar o cambiar de canción desde el reproductor.', 1600,
    'translate(-5px,0) rotate(-6deg)', 'translate(6px,-9px) rotate(8deg)', 'translate(-6px,1px) rotate(-9deg)', 'translate(5px,-7px) rotate(7deg)'),
  '/library': pose('library', 'Aquí está tu biblioteca. Cambia entre Canciones, Artistas y Álbumes para encontrar algo de tu historial. Si ya tienes un nombre en mente, escríbelo en el filtro.', 1450,
    'translateX(-12px) rotate(-5deg)', 'translateX(10px) rotate(9deg)', 'translateX(5px) rotate(3deg)'),
  '/explore': pose('explore', '¿Qué te da curiosidad hoy? En Explorar, escribe un artista, una canción o un álbum y cambia de categoría si quieres acotar los resultados.', 1750,
    'scale(.86) translateY(9px)', 'scale(1.12) rotate(10deg)', 'scale(1.07) rotate(-8deg)', 'scale(1.02) rotate(4deg)'),
  '/replay': pose('replay', '¡Mira todo lo que sonó! En Replay puedes elegir un mes o abrir el resumen del año para revisitar tus artistas y canciones más escuchados.', 1650,
    'scale(1.09,.87)', 'translateY(-28px) rotate(-12deg)', 'translateY(-13px) rotate(10deg)', 'scale(1.11,.90)', 'translateY(-6px)'),
  '/playlists': pose('playlists', 'Esta es tu estantería de playlists. Abre una lista para ver qué canciones guarda y elige la pista desde la que quieres empezar.', 1350,
    'translateX(9px) rotate(13deg)', 'translateX(-8px) rotate(-10deg)', 'translateY(-9px) scale(1.04)', 'translateY(3px) scale(1.03,.95)'),
  '/lyrics': pose('lyrics', 'Sigue conmigo el verso iluminado. Si la pista tiene letra sincronizada, el resaltado acompaña la reproducción. Toca un verso para saltar a ese momento.', 2100,
    'rotate(-8deg)', 'translateY(-3px) rotate(-4deg)', 'translateY(-5px) rotate(5deg)', 'rotate(8deg)'),
  '/activity': pose('activity', '¿Cuándo sonó esa canción? En Actividad, acota el historial por fecha y busca por nombre. También puedes excluir una escucha del cálculo de tus estadísticas.', 1400,
    'translateY(-13px) rotate(-5deg)', 'translateY(7px) scale(1.04,.94)', 'translateY(-4px) rotate(4deg)', 'translateY(3px)'),
  '/statistics': pose('statistics', 'Elige un periodo en Estadísticas. Ahí puedes comparar tu tiempo de escucha, tus días más activos y quiénes se repiten en tus listas de artistas y canciones.', 1720,
    'translateY(9px) scale(.93)', 'translateY(3px) scale(.97)', 'translateY(-5px) scale(1.01)', 'translateY(-13px) rotate(4deg)'),
  '/profile': pose('profile', 'Este perfil lleva tu firma musical. Cambia tu nombre visible o tu foto y abre Medallas para ver qué logros tienes y cuánto falta para los siguientes.', 1550,
    'rotate(14deg) scale(.95)', 'translateY(-14px) rotate(-6deg) scale(1.08)', 'rotate(-11deg) scale(1.03)', 'rotate(4deg)'),
  '/artists': pose('artists', 'Busca un artista y abre su ficha. Puedes ver sus canciones populares, pasar a su discografía y consultar las pistas de un álbum desde su portada.', 1820,
    'translateX(-16px) rotate(-14deg)', 'translateX(-5px) rotate(-3deg)', 'translateX(8px) rotate(9deg)', 'translateX(13px) rotate(12deg)'),
  '/social': pose('social', 'Aquí puedes encontrar a otras personas en Moodm. Abre un perfil para ver lo que comparte y usa Seguir para guardar el contacto en tu red.', 1480,
    'translate(8px,5px) rotate(15deg)', 'translate(-6px,-7px) rotate(-13deg)', 'translate(3px,-3px) rotate(10deg)', 'rotate(-6deg)'),
  '/stories': pose('stories', 'Las Historias guardan momentos de escucha. Abre una para ver qué canción o recuerdo hay detrás.', 2050,
    'translateY(11px) scale(.94)', 'translateY(5px) rotate(-6deg)', 'translateY(-6px) rotate(-4deg)', 'translateY(-5px)'),
  '/settings': pose('settings', 'En Ajustes puedes cambiar la apariencia, afinar cómo se muestran las letras o revisar las preferencias del reproductor. Abre la categoría de lo que quieras cambiar.', 1540,
    'rotate(-11deg) scale(.98)', 'rotate(-11deg) translateY(3px)', 'rotate(6deg) translateY(-5px)', 'rotate(3deg)'),
  '/pulse': pose('pulse', 'En Pulse puedes ver cómo cambia el ánimo de tu escucha. Recorre el paisaje musical o cambia la vista de la línea de tiempo entre días, semanas y meses.', 2000,
    'scale(.96)', 'scale(1.08) translateY(-5px)', 'scale(.99)', 'scale(1.045) translateY(-3px)', 'scale(.985)'),
};

const completedThisSession = new Set<string>();

function wasCompleted(key: string) {
  if (completedThisSession.has(key)) return true;
  try { return localStorage.getItem(key) === 'seen'; } catch { return false; }
}

const TOUR: { route: string; title: string; target?: string; dialogue?: string }[] = [
  { route: '/', title: 'Conoce a Mō', dialogue: 'Te acompaño por Moodm. Vamos a recorrer la app y ver dónde está cada control.' },
  { route: '/', title: 'Navegación', target: '.moodm-nav-group', dialogue: 'Este menú es tu punto de partida. Desde aquí puedes saltar entre tu música, tus estadísticas y las herramientas de escucha.' },
  { route: '/', title: 'Reproductor', target: '.moodm-player-dock', dialogue: 'Aquí tienes la canción actual, el progreso y los controles de reproducción, incluso cuando cambias de sección.' },
  { route: '/', title: 'Inicio', target: '.moodm-home-hero' },
  { route: '/music', title: 'Música', target: '.pro-search-box' },
  { route: '/library', title: 'Biblioteca', target: '.moodm-tabs' },
  { route: '/explore', title: 'Explorar', target: '.moodm-tabs' },
  { route: '/artists', title: 'Artistas', target: '[aria-label="Buscar cualquier artista"], [aria-label="Buscar artista"]' },
  { route: '/playlists', title: 'Playlists', target: '.playlists-header-actions' },
  { route: '/lyrics', title: 'Letras', target: '.immersive-lyrics-topbar' },
  { route: '/activity', title: 'Actividad', target: '.moodm-library-tools' },
  { route: '/statistics', title: 'Estadísticas', target: '.moodm-tabs' },
  { route: '/replay', title: 'Replay', target: '.replay-period-controls' },
  { route: '/pulse', title: 'Pulse', target: '.pulse-controls-row' },
  { route: '/stories', title: 'Historias y recuerdos', target: '.moodm-grid .moodm-card', dialogue: 'En Historias puedes volver al inicio de tu archivo musical y recordar hitos como tu primera escucha o tu sesión más larga.' },
  { route: '/social', title: 'Social', target: 'input[aria-label="Buscar personas"]' },
  { route: '/profile', title: 'Perfil y medallas', target: '.moodm-profile-tabs' },
  { route: '/settings', title: 'Ajustes', target: '.moodm-settings-nav input' },
  { route: '/', title: 'Widget flotante', target: '[aria-label="Alternar widget flotante"]', dialogue: 'Desde este botón del reproductor puedes mostrar el widget flotante de escritorio y llevar los controles contigo.' },
  { route: '/', title: 'Todo listo', dialogue: 'Ya conoces el recorrido. Elige qué quieres escuchar y haz tuyo Moodm.' },
];

type Spotlight = { left: number; top: number; width: number; height: number };

function GuideScene({ storageKey, pathname }: { storageKey: string; pathname: string }) {
  const [closed, setClosed] = useState(() => wasCompleted(storageKey));
  const [index, setIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null);
  const mascot = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const step = TOUR[index];
  const section = MO_SECTIONS[step.route];
  const first = index === 0;
  const last = index === TOUR.length - 1;

  function goTo(next: number) {
    setSpotlight(null);
    setIndex(next);
    const route = TOUR[next].route;
    if (pathname !== route) navigate(route);
  }

  const finish = useCallback(() => {
    completedThisSession.add(storageKey);
    try { localStorage.setItem(storageKey, 'seen'); } catch {}
    setClosed(true);
  }, [storageKey]);

  useEffect(() => {
    if (closed) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) finish();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey && event.newValue === 'seen') setClosed(true);
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('storage', onStorage);
    };
  }, [closed, finish, storageKey]);

  useEffect(() => {
    if (closed || first || last || pathname !== step.route) return;
    const fallback = '.moodm-content h1, .immersive-lyrics-topbar';
    const selector = step.target || fallback;
    let frame = 0;
    let tracked: Element | null = null;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const target = [...document.querySelectorAll(selector), ...document.querySelectorAll(fallback)]
          .find(element => element.getClientRects().length > 0);
        if (!target) return;
        if (tracked !== target) {
          tracked = target;
          target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
        const rect = target.getBoundingClientRect();
        const left = Math.max(5, rect.left - 6);
        const top = Math.max(5, rect.top - 6);
        const width = Math.min(window.innerWidth - 5, rect.right + 6) - left;
        const height = Math.min(window.innerHeight - 5, rect.bottom + 6) - top;
        setSpotlight(width > 0 && height > 0 ? { left, top, width, height } : null);
      });
    };
    measure();
    const settled = window.setTimeout(measure, 280);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settled);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [closed, first, last, pathname, step]);

  function startGesture() {
    if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    mascot.current?.animate(
      [...section.frames, 'none'].map(transform => ({ transform })),
      { duration: section.duration, easing: 'ease-in-out' },
    );
  }

  if (closed) return null;
  const overview = first || last;
  const highlight = pathname === step.route ? spotlight : null;
  const targetOnRight = highlight && highlight.left + highlight.width / 2 > window.innerWidth * .60;
  const targetBelow = highlight && highlight.top > window.innerHeight * .56;
  const asset = `media/mo/guide/${section.id}`;

  return createPortal(
    <aside className="mo-tour" aria-label="Recorrido de Moodm">
      {highlight ? <div className="mo-spotlight" style={highlight} aria-hidden="true" />
        : <div className="mo-tour-curtain" aria-hidden="true" />}
      <section className={`mo-tour-panel ${overview ? 'is-overview' : ''} ${targetOnRight ? 'is-left' : ''} ${targetBelow ? 'is-top' : ''}`}>
        <div className="mo-tour-portrait" key={index} ref={mascot}>
          <img src={`${asset}.webp`} alt="Mō" onLoad={startGesture} />
          <img className="mo-tour-blink" src={`${asset}-blink.webp`} alt="" aria-hidden="true" style={{ '--blink-delay': `${650 + index % 4 * 210}ms` } as CSSProperties} />
        </div>
        <div className="mo-tour-copy">
          <div className="mo-tour-meta">
            <span>Mō · Recorrido</span>
            <span aria-label={`Paso ${index + 1} de ${TOUR.length}`}>{index + 1} / {TOUR.length}</span>
          </div>
          <div aria-live="polite" aria-atomic="true">
            <h2>{step.title}</h2>
            <p>{step.dialogue ?? section.dialogue}</p>
          </div>
          <div className="mo-tour-actions">
            <button type="button" onClick={finish} className="mo-tour-secondary">{last ? 'Cerrar' : 'Saltar recorrido'}</button>
            <div className="mo-tour-step-actions">
              {!first && <button type="button" onClick={() => goTo(index - 1)} className="mo-tour-secondary" aria-label="Paso anterior">←</button>}
              <button type="button" className="mo-tour-next" onClick={() => last ? finish() : goTo(index + 1)}>
                {first ? 'Comenzar' : last ? 'Explorar Moodm' : 'Siguiente'} <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </aside>,
    document.body,
  );
}

export function MoGuide() {
  const { pathname } = useLocation();
  const user = useAuthStore(s => s.user);
  if (pathname === '/login') return null;
  const key = `moodm.mo.guide.v2:${user?.id ?? 'local'}`;
  return <GuideScene key={key} storageKey={key} pathname={pathname} />;
}
