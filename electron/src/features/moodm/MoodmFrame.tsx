import { PlayerDock } from './PlayerDock';
import { APP_VERSION } from '@/shared/config/version';
import { useState, useEffect, useMemo, useRef } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  LuHouse,
  LuAudioLines,
  LuHeartPulse,
  LuHistory,
  LuLibrary,
  LuChartNoAxesCombined,
  LuSearch,
  LuBookOpen,
  LuUserRound,
  LuUsersRound,
  LuSettings,
  LuDisc,
  LuArrowLeft,
  LuPanelLeftClose,
  LuPanelLeftOpen,
  LuGlobe,
  LuCheck,
  LuShieldAlert,
  LuLink2,
  LuMinimize2,
  LuMaximize2,
  LuX,
} from 'react-icons/lu';
import { useTranslation, SUPPORTED_APP_LANGUAGES } from '@/languages';
import WindowControls from '@/features/navigation/ui/WindowControls';
import { UpdateModal, UpdateToastBridge } from '@/features/updater';
import { NotificationsBell, UpdateNotificationStrip } from './NotificationsBell';
import { useLyricsPersonalization } from './lyricsPersonalization';
import { MoodmProvider, useMoodm, useArtwork } from './state';
import { MoodAtmosphere } from './MoodAtmosphere';
import { AppleMusicLyricsBg } from './AppleMusicLyricsBg';
import { extractCoverPalette } from './extractCoverPalette';
import {
  lookupTrackSongGenre,
  normalizeSongGenre,
  type SongGenre,
} from './songMotionProfiles';
import { MoodmOverlaySync } from './MoodmOverlaySync';
import { useAuthStore } from '@/features/auth/store/authStore';
import { playerEngine } from '@/features/player/engine/playerEngine';
import { usePlayerStore } from '@/features/player/store/playerStore';
import { artworkPalette, type Palette } from './atmosphere';
import { readInterfacePalette, softenPalette } from './AppearancePalette';
import { useAppearance } from '@/themes/ThemeProvider';
import { APPEARANCE_CHANGED_EVENT } from '@/themes/theme-storage';
import { PixelMosaicBackground } from '@/themes/pixel/PixelMosaicBackground';
import { isOwnerAccount } from './ownerAccess';

import './moodm.css';
import './studio.css';
import './refinement.css';

const navigation = [
  ['/', 'moodm.nav.home', LuHouse],
  ['/music', 'moodm.nav.music', LuDisc],
  ['/lyrics', 'moodm.nav.lyrics', LuAudioLines],
  ['/artists', 'moodm.nav.artists', LuUserRound],
  ['/explore', 'moodm.nav.explore', LuSearch],
  ['/library', 'moodm.nav.library', LuLibrary],
  ['/playlists', 'moodm.nav.playlists', LuLibrary],
  ['/replay', 'moodm.nav.replay', LuBookOpen],
  ['/activity', 'moodm.nav.activity', LuHistory],
  ['/statistics', 'moodm.nav.statistics', LuChartNoAxesCombined],
  ['/connections', 'Conexiones', LuLink2],
  ['/pulse', 'moodm.nav.pulse', LuHeartPulse],
  ['/profile', 'moodm.nav.profile', LuUserRound],
  ['/social', 'moodm.nav.social', LuUsersRound],
  ['/audits', 'Auditorías IA', LuShieldAlert],
] as const;

function LanguageQuickSwitcher() {
  const { locale, setLocale, t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const currentLang =
    SUPPORTED_APP_LANGUAGES.find((l) => l.code === locale) ?? SUPPORTED_APP_LANGUAGES[0];

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t('moodm.settings.language_title')}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`${t('moodm.settings.language_title')}: ${currentLang.nativeName}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          height: 28,
          padding: '0 9px',
          borderRadius: 999,
          border: '1px solid rgba(255, 255, 255, 0.14)',
          background: open ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.06)',
          color: 'rgba(255, 255, 255, 0.88)',
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: '0.04em',
          cursor: 'pointer',
          transition: 'background 0.15s ease, border-color 0.15s ease',
        }}
      >
        <LuGlobe size={13} />
        <span>{currentLang.shortCode}</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label={t('moodm.settings.language_title')}
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            minWidth: 196,
            padding: 6,
            borderRadius: 14,
            background: 'rgba(18, 20, 26, 0.96)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            boxShadow: '0 18px 42px rgba(0, 0, 0, 0.55)',
            backdropFilter: 'blur(18px)',
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {SUPPORTED_APP_LANGUAGES.map((lang) => {
            const active = lang.code === locale;
            return (
              <button
                key={lang.code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setLocale(lang.code);
                  setOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  width: '100%',
                  padding: '7px 10px',
                  borderRadius: 9,
                  border: 'none',
                  background: active ? 'rgba(255, 255, 255, 0.14)' : 'transparent',
                  color: active ? '#ffffff' : 'rgba(255, 255, 255, 0.78)',
                  fontSize: 12.5,
                  fontWeight: active ? 600 : 400,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: '0.05em',
                      opacity: 0.72,
                      minWidth: 20,
                    }}
                  >
                    {lang.shortCode}
                  </span>
                  <span>{lang.nativeName}</span>
                </span>
                {active && <LuCheck size={14} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const DEFAULT_PALETTE: Palette = {
  primary: [179, 197, 185],
  secondary: [173, 191, 206],
};

function readInteractiveBg(): boolean {
  try {
    return localStorage.getItem('moodm_interactive_bg') !== 'false';
  } catch {
    return true;
  }
}

function readSeasonalSnow(): boolean {
  try {
    return localStorage.getItem('moodm_seasonal_snow') === 'true';
  } catch {
    return false;
  }
}

function readRailExpanded(): boolean {
  try {
    return localStorage.getItem('moodm_sidebar_expanded') === 'true';
  } catch {
    return false;
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  const { snapshot } = useMoodm();
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  const { isPixelEdition, settings } = useAppearance();
  const user = useAuthStore((s) => s.user);
  const location = useLocation();
  const navigate = useNavigate();

  const isLyricsPage = location.pathname === '/lyrics';
  const isReplayPage = location.pathname === '/replay';

  const track = usePlayerStore((s) => s.currentTrack);
  const localStatus = usePlayerStore((s) => s.status);
  const isNativePlaying = snapshot?.Playback === 'Playing';
  const isLocalPlaying = localStatus === 'playing' || localStatus === 'loading';
  const ownCover = Boolean(track && (isLocalPlaying || (localStatus === 'paused' && !isNativePlaying)));
  const native = snapshot?.Observed || snapshot?.Current;
  const coverUrl = ownCover && track?.coverUrl ? track.coverUrl : native?.ArtworkPath || track?.coverUrl;
  const image = useArtwork(coverUrl);

  const [extractedPalette, setExtractedPalette] = useState<Palette>(DEFAULT_PALETTE);
  const [ambientPalette, setAmbientPalette] = useState<Palette>(DEFAULT_PALETTE);
  const [manualPalette, setManualPalette] = useState(readInterfacePalette);
  const [interactiveBg, setInteractiveBg] = useState<boolean>(readInteractiveBg);
  const [seasonalSnow, setSeasonalSnow] = useState<boolean>(readSeasonalSnow);
  const [railExpanded, setRailExpanded] = useState<boolean>(readRailExpanded);
  const [autoPalette, setAutoPalette] = useState<boolean>(() => {
    try {
      return localStorage.getItem('moodm_auto_cover_palette') !== 'false';
    } catch {
      return true;
    }
  });
  const [pageHidden, setPageHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false
  );

  useEffect(() => {
    const handleVisibility = () => {
      setPageHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    const handleSettings = () => {
      try {
        setAutoPalette(localStorage.getItem('moodm_auto_cover_palette') !== 'false');
        setManualPalette(readInterfacePalette());
        setInteractiveBg(readInteractiveBg());
        setSeasonalSnow(readSeasonalSnow());
      } catch {}
    };
    window.addEventListener('storage', handleSettings);
    window.addEventListener('moodm:settings-changed', handleSettings);
    window.addEventListener(APPEARANCE_CHANGED_EVENT, handleSettings);
    return () => {
      window.removeEventListener('storage', handleSettings);
      window.removeEventListener('moodm:settings-changed', handleSettings);
      window.removeEventListener(APPEARANCE_CHANGED_EVENT, handleSettings);
    };
  }, []);

  const activeTitle = ownCover ? track?.title : native?.Title || track?.title;
  const activeArtist = ownCover ? track?.artists : native?.Artist || track?.artists;
  const rawGenre = (track as any)?.genre || native?.Genres;
  const rawBpm = typeof (track as any)?.bpm === 'number' ? (track as any).bpm : undefined;
  const [songGenre, setSongGenre] = useState<SongGenre>(() => normalizeSongGenre(rawGenre));

  useEffect(() => {
    let active = true;
    if (rawGenre && (!Array.isArray(rawGenre) || rawGenre.length > 0)) {
      setSongGenre(normalizeSongGenre(rawGenre));
      return;
    }
    void lookupTrackSongGenre(activeTitle, activeArtist).then((resolved) => {
      if (active && resolved) setSongGenre(resolved);
    });
    return () => {
      active = false;
    };
  }, [rawGenre, activeTitle, activeArtist]);

  useEffect(() => {
    let cancelled = false;
    if (!image) {
      setExtractedPalette(DEFAULT_PALETTE);
      setAmbientPalette(DEFAULT_PALETTE);
      return;
    }
    void Promise.all([artworkPalette(image), extractCoverPalette(image)]).then(([pal, cover5]) => {
      if (cancelled) return;
      if (cover5?.[1] && cover5?.[2]) {
        const p255: [number, number, number] = [
          Math.round(cover5[1][0] * 255),
          Math.round(cover5[1][1] * 255),
          Math.round(cover5[1][2] * 255),
        ];
        const s255: [number, number, number] = [
          Math.round(cover5[2][0] * 255),
          Math.round(cover5[2][1] * 255),
          Math.round(cover5[2][2] * 255),
        ];
        const richPal: Palette = { primary: p255, secondary: s255 };
        setExtractedPalette(softenPalette(richPal));
        setAmbientPalette(richPal);
      } else if (pal) {
        setExtractedPalette(softenPalette(pal));
        setAmbientPalette(pal);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [image]);

  // Living colorful dynamic palette reflecting current album artwork
  const activePalette = autoPalette ? ambientPalette : manualPalette;
  const albumPrimaryRgb = activePalette.primary.join(' ');
  const albumSecondaryRgb = activePalette.secondary.join(' ');
  const albumAccentRgb = activePalette.primary
    .map((v, i) => Math.min(255, Math.round(v * 0.45 + (activePalette.secondary[i] ?? 180) * 0.55)))
    .join(' ');
  const primaryHex = '#ffffff';
  const secondaryHex = '#d1d5db';
  const isAmbientAnimated =
    interactiveBg && settings.animatedBackground && !settings.reduceMotion && !pageHidden;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (isLyricsPage || (isReplayPage && !document.body.classList.contains('is-replay-video-open')))) {
        e.preventDefault();
        navigate('/');
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        const pState = usePlayerStore.getState();
        const isLocalPlaying = pState.status === 'playing' || pState.status === 'loading';
        const isNativePlaying = snapshot?.Playback === 'Playing';
        const own = Boolean(pState.currentTrack && (isLocalPlaying || (pState.status === 'paused' && !isNativePlaying)));

        if (k === 'k') {
          e.preventDefault();
          if (own) void playerEngine.skipPrevious();
          else void window.moodmElectron?.moodmAgent('media:previous').catch(() => {});
          return;
        }
        if (k === 'l') {
          e.preventDefault();
          if (own) playerEngine.togglePlayPause();
          else void window.moodmElectron?.moodmAgent('media:toggle').catch(() => {});
          return;
        }
        if (
          k === 'ñ' ||
          k === ';' ||
          k === 'dead' ||
          e.code === 'Semicolon' ||
          e.code === 'Quote' ||
          e.code === 'Backquote' ||
          e.keyCode === 186 ||
          e.keyCode === 192
        ) {
          e.preventDefault();
          if (own) void playerEngine.skipNext();
          else void window.moodmElectron?.moodmAgent('media:next').catch(() => {});
          return;
        }
        if (k === 'm') {
          e.preventDefault();
          window.moodmElectron?.toggleOverlay?.();
          return;
        }
        if (k === 'f') {
          e.preventDefault();
          navigate('/explore');
          return;
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate, isLyricsPage, isReplayPage]);

  // Dynamic CSS variables reflecting the live cover art palette across the entire application
  const themeStyles = useMemo(
    () =>
      ({
        '--color-accent': primaryHex,
        '--ambient-primary': albumPrimaryRgb,
        '--ambient-secondary': albumSecondaryRgb,
        '--color-accent-hud': primaryHex,
        '--color-accent-hud-rgb': '255 255 255',
        '--color-accent-amber': secondaryHex,
        '--color-accent-green': primaryHex,
        '--mood-primary': albumPrimaryRgb,
        '--mood-secondary': albumSecondaryRgb,
        '--mood-accent': albumAccentRgb,
      } as React.CSSProperties),
    [primaryHex, secondaryHex, albumPrimaryRgb, albumSecondaryRgb, albumAccentRgb]
  );

  // ── IMMERSIVE LYRICS FULL-SCREEN MODE ──
  // When on '/lyrics', remove all sidebars, HUDs, docks and let the song and lyrics completely submerge the screen
  const [lyricsFx] = useLyricsPersonalization();

  if (isLyricsPage) {
    const fxClasses = [
      lyricsFx.directFlash ? 'fx-direct-flash' : '',
      lyricsFx.dithering ? 'fx-dithering' : '',
      lyricsFx.grainNoise ? 'fx-grain-noise' : '',
    ].filter(Boolean).join(' ');

    return (
      <div className={`moodm-shell moodm-immersive-lyrics-shell ${fxClasses}`} style={themeStyles}>
        {/* Living smooth dynamic background synced live with the song's cover art & palette */}
        <div
          className={`immersive-lyrics-bg${isAmbientAnimated ? '' : ' is-static'}`}
          data-ambient-animated={isAmbientAnimated ? 'true' : 'false'}
          aria-hidden="true"
        >
          <div className="immersive-lyrics-bg-orbs" aria-hidden="true">
            {!isPixelEdition && (
              <AppleMusicLyricsBg
                coverUrl={image}
                genre={songGenre}
                bpm={rawBpm}
                isPlaying={(ownCover && localStatus === 'playing') || (!ownCover && isNativePlaying)}
                isStatic={!isAmbientAnimated}
              />
            )}
          </div>
          <div className="immersive-lyrics-bg-glow" />
          <div className="immersive-lyrics-bg-scrim" />
          {isPixelEdition && (
            <PixelMosaicBackground
              image={image}
              primaryRgb={albumPrimaryRgb}
              secondaryRgb={albumSecondaryRgb}
              accentRgb={albumAccentRgb}
              variant="immersive"
            />
          )}
        </div>
        {lyricsFx.directFlash && <div className="lyrics-fx-layer lyrics-fx-flash" aria-hidden="true" />}
        {lyricsFx.dithering && <div className="lyrics-fx-layer lyrics-fx-dither" aria-hidden="true" />}
        {lyricsFx.grainNoise && <div className="lyrics-fx-layer lyrics-fx-grain" aria-hidden="true" />}
        

        {/* Ultra-minimal floating corner controls (Apple Music Full-Screen) */}
        <header className="immersive-lyrics-topbar is-apple-minimal">
          <div className="immersive-topbar-left" data-no-window-drag>
            <button
              type="button"
              className="immersive-back-pill-btn"
              onClick={() => {
                if (window.history.length > 1) {
                  navigate(-1);
                } else {
                  navigate('/');
                }
              }}
              title="Volver atrás (Esc)"
              aria-label="Volver atrás"
            >
              <LuArrowLeft size={15} />
              <span>Volver</span>
            </button>
          </div>
          <div className="immersive-topbar-drag-spacer" />

          <div className="immersive-topbar-actions is-apple-corner" data-no-window-drag>
            <div id="moodm-lyrics-topbar-slot" className="immersive-topbar-menu-slot" />
            <button
              type="button"
              className="immersive-corner-icon-btn"
              onClick={() => void window.moodmElectron?.toggleFullScreen?.()}
              title="Alternar pantalla completa"
              aria-label="Alternar pantalla completa"
            >
              <LuMinimize2 size={15} />
            </button>
            <button
              type="button"
              className="immersive-corner-icon-btn"
              onClick={() => navigate('/')}
              title="Salir de Letras (Esc)"
              aria-label="Salir de Letras"
            >
              <LuX size={16} />
            </button>
          </div>
        </header>

        {/* Full-bleed immersive content */}
        <main className="immersive-lyrics-main">
          <motion.div
            key="lyrics-view"
            className="immersive-lyrics-motion-wrap"
            initial={reduce ? false : { opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: reduce ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    );
  }

  // ── IMMERSIVE FULL-SCREEN REPLAY MODE (ZERO SIDEBAR, ZERO HUD, ZERO DOCK) ──
  if (isReplayPage) {
    return (
      <div className="moodm-shell moodm-immersive-replay-shell" style={themeStyles}>
        <header className="immersive-replay-topbar">
          <div className="immersive-replay-drag" />
          <div className="immersive-replay-actions" data-no-window-drag>
            <button
              type="button"
              className="immersive-replay-pill-btn"
              onClick={() => navigate('/')}
              title="Volver a Moodm (Esc)"
              aria-label="Volver a Moodm"
            >
              <LuArrowLeft size={14} />
              <span>Salir</span>
            </button>
            <button
              type="button"
              className="immersive-replay-icon-btn"
              onClick={() => void window.moodmElectron?.toggleFullScreen?.()}
              title="Pantalla completa"
              aria-label="Pantalla completa"
            >
              <LuMaximize2 size={14} />
            </button>
            <WindowControls />
          </div>
        </header>

        <main className="immersive-replay-main">
          {children}
        </main>
      </div>
    );
  }

  // ── STANDARD STUDIO HUD MODE ──
  const toggleRailExpanded = () => {
    setRailExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('moodm_sidebar_expanded', String(next));
      } catch {}
      return next;
    });
  };

  return (
    <div
      className={`moodm-shell${seasonalSnow ? ' moodm-holiday' : ''}${railExpanded ? ' is-rail-expanded' : ''}`}
      style={themeStyles}
    >
      {/* Living Atmospheric Background */}
      <MoodAtmosphere />

      {/* Optional Seasonal Snowfall Layer (only mounted when explicitly enabled) */}
      {seasonalSnow && (
        <div className="moodm-christmas-snow" aria-hidden="true">
          {Array.from({ length: 16 }, (_, idx) => (
            <span key={idx} className={`moodm-snow-flake flake-${idx + 1}`} />
          ))}
        </div>
      )}

      {/* Borderless Animated Left Icon Rail (Expandable) */}
      <aside className={`moodm-sidebar moodm-sidebar-rail${railExpanded ? ' is-expanded' : ''}`}>
        <div
          className="moodm-rail-brand"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: railExpanded ? 12 : 4 }}
          title={seasonalSnow ? `moodm · Invierno · ${APP_VERSION}` : `moodm · ${APP_VERSION}`}
        >
          <motion.span
            className={`moodm-rail-logo${seasonalSnow ? ' moodm-rail-logo-christmas' : ''}`}
            whileHover={reduce ? undefined : { scale: 1.06 }}
            whileTap={reduce ? undefined : { scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
            onClick={() => navigate('/')}
          >
            {railExpanded ? 'moodm.' : 'm.'}
          </motion.span>
          <button
            type="button"
            className="moodm-rail-toggle-btn"
            aria-label={railExpanded ? t('moodm.nav.collapse_sidebar') : t('moodm.nav.expand_sidebar')}
            title={railExpanded ? t('moodm.nav.collapse_sidebar') : t('moodm.nav.expand_sidebar')}
            onClick={toggleRailExpanded}
          >
            {railExpanded ? <LuPanelLeftClose size={15} /> : <LuPanelLeftOpen size={15} />}
          </button>
        </div>

        <nav className="moodm-nav-group moodm-rail-nav" aria-label={t('moodm.nav.home')}>
          {navigation
            .filter(([url]) => (url !== '/music' && url !== '/audits') || isOwnerAccount(user))
            .map(([url, labelKey, Icon]) => {
              const label = labelKey.startsWith('moodm.') ? t(labelKey as any) : labelKey;
              const isArtistNav =
                url === '/artists' &&
                (location.pathname === '/artists' || location.pathname.startsWith('/artist/'));
              const activeRoute =
                isArtistNav ||
                (url === '/' ? location.pathname === '/' : location.pathname === url);
              return (
                <NavLink
                  end={url === '/'}
                  to={url}
                  key={url}
                  aria-label={label}
                  title={label}
                  className={({ isActive }) =>
                    `moodm-nav-item moodm-rail-btn ${isActive || isArtistNav ? 'active' : ''}`
                  }
                >
                  {activeRoute && (
                    <motion.span
                      layoutId="moodm-rail-active-pill"
                      className="moodm-rail-active-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    />
                  )}
                  <motion.div
                    className="moodm-nav-icon-wrap moodm-rail-icon"
                    whileHover={reduce ? undefined : { scale: 1.16, x: 2 }}
                    whileTap={reduce ? undefined : { scale: 0.88 }}
                    transition={{ type: 'spring', stiffness: 480, damping: 24 }}
                  >
                    <Icon size={19} />
                  </motion.div>
                  <span className="moodm-rail-label">{label}</span>
                  <span className="moodm-rail-tooltip" aria-hidden="true">{label}</span>
                </NavLink>
              );
            })}
        </nav>

        {/* Bottom Rail: Settings & Profile (Icon-only) */}
        <div className="moodm-side-bottom moodm-rail-bottom">
          <NavLink
            to="/settings"
            aria-label={t('moodm.nav.settings')}
            title={t('moodm.nav.settings')}
            className={({ isActive }) => `moodm-nav-item moodm-rail-btn ${isActive ? 'active' : ''}`}
          >
            {location.pathname === '/settings' && (
              <motion.span
                layoutId="moodm-rail-active-pill"
                className="moodm-rail-active-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
              />
            )}
            <motion.div
              className="moodm-nav-icon-wrap moodm-rail-icon"
              whileHover={reduce ? undefined : { scale: 1.16, rotate: 28 }}
              whileTap={reduce ? undefined : { scale: 0.88 }}
              transition={{ type: 'spring', stiffness: 440, damping: 22 }}
            >
              <LuSettings size={19} />
            </motion.div>
            <span className="moodm-rail-label">{t('moodm.nav.settings')}</span>
            <span className="moodm-rail-tooltip" aria-hidden="true">{t('moodm.nav.settings')}</span>
          </NavLink>

          <NavLink
            to="/profile"
            aria-label={user ? `${t('moodm.nav.profile')} · ${user.displayName}` : t('moodm.nav.profile')}
            title={user ? `${user.displayName} (${user.email})` : t('moodm.nav.profile')}
            className={({ isActive }) => `moodm-rail-avatar-btn ${isActive ? 'active' : ''}`}
          >
            <motion.span
              className="moodm-capsule-avatar moodm-rail-avatar"
              whileHover={reduce ? undefined : { scale: 1.12 }}
              whileTap={reduce ? undefined : { scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 460, damping: 24 }}
            >
              {(user?.displayName || user?.email || 'M').slice(0, 1).toUpperCase()}
            </motion.span>
            <span className="moodm-rail-label">{user?.displayName || t('moodm.nav.profile')}</span>
            <span className="moodm-rail-tooltip" aria-hidden="true">
              {user?.displayName || t('moodm.nav.profile')}
            </span>
          </NavLink>
        </div>
      </aside>

      {/* Main Workspace Frame */}
      <div className="moodm-workspace">
        <header className="moodm-titlebar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
            <LanguageQuickSwitcher />
            <NotificationsBell />
            <WindowControls />
          </div>
        </header>

        <div className="moodm-workspace-scroll">
          <UpdateNotificationStrip />

          <main
            className={`moodm-content ${
              location.pathname === '/artists' || location.pathname.startsWith('/artist/')
                ? 'is-artist-bleed'
                : ''
            }`}
          >
            <motion.div
              key={location.pathname}
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduce ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              {children}
            </motion.div>
          </main>
        </div>
      </div>

      {/* Studio Transport Dock */}
      <PlayerDock />
    </div>
  );
}

export default function MoodmFrame({ children }: { children: React.ReactNode }) {
  const account = useAuthStore(s => s.user?.id);
  return (
    <MoodmProvider key={account ? "user." + account : "guest"}>
      <MoodmOverlaySync />
      <UpdateToastBridge />
      <UpdateModal />
      <Shell>{children}</Shell>
    </MoodmProvider>
  );
}
