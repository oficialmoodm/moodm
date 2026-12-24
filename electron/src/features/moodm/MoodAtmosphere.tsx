import { useEffect, useState } from 'react';
import { artworkPalette, type Palette } from './atmosphere';
import { useArtwork, useMoodm } from './state';
import { usePlayerStore } from '@/features/player/store/playerStore';
import { useAppearance } from '@/themes/ThemeProvider';
import { APPEARANCE_CHANGED_EVENT } from '@/themes/theme-storage';
import { PixelMosaicBackground } from '@/themes/pixel/PixelMosaicBackground';
import { AppleMusicLyricsBg } from './AppleMusicLyricsBg';
import { extractCoverPalette } from './extractCoverPalette';
import {
  lookupTrackSongGenre,
  normalizeSongGenre,
  type SongGenre,
} from './songMotionProfiles';

type MoodLayer = { key: string; image: string; palette: Palette };

const preblurCache = new Map<string, string>();

/** Pre-blur artwork once on a small offscreen canvas so background layers run blur-free on GPU. */
export async function getPreblurredBackdrop(url: string): Promise<string | null> {
  if (!url || typeof document === 'undefined') return null;
  const cached = preblurCache.get(url);
  if (cached) return cached;
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    // Two-step downsample + heavy offscreen canvas blur produces a seamless, circle-free
    // Apple Music–style diffused cover-color field with zero per-frame CSS blur cost.
    const tiny = document.createElement('canvas');
    tiny.width = 20;
    tiny.height = 20;
    const tinyCtx = tiny.getContext('2d');
    if (!tinyCtx) return null;
    tinyCtx.imageSmoothingEnabled = true;
    tinyCtx.imageSmoothingQuality = 'high';
    tinyCtx.drawImage(img, 0, 0, 20, 20);

    const out = document.createElement('canvas');
    out.width = 128;
    out.height = 128;
    const outCtx = out.getContext('2d');
    if (!outCtx) return null;
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    if ('filter' in outCtx) {
      outCtx.filter = 'blur(16px) saturate(1.9) brightness(0.78) contrast(1.06)';
    }
    // Overdraw past edges so blur never pulls dark borders into the texture
    outCtx.drawImage(tiny, -18, -18, 164, 164);
    const dataUrl = out.toDataURL('image/jpeg', 0.88);
    if (preblurCache.size >= 16) {
      const oldest = preblurCache.keys().next().value;
      if (oldest) preblurCache.delete(oldest);
    }
    preblurCache.set(url, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

function readInteractiveBg(): boolean {
  try {
    return localStorage.getItem('moodm_interactive_bg') !== 'false';
  } catch {
    return true;
  }
}

export function MoodAtmosphere() {
  const { snapshot } = useMoodm();
  const { isPixelEdition, settings } = useAppearance();
  const track = usePlayerStore((s) => s.currentTrack);
  const localStatus = usePlayerStore((s) => s.status);
  const isNativePlaying = snapshot?.Playback === 'Playing';
  const isLocalPlaying = localStatus === 'playing' || localStatus === 'loading';
  const ownCover = Boolean(track && (isLocalPlaying || (localStatus === 'paused' && !isNativePlaying)));
  const native = snapshot?.Observed || snapshot?.Current;
  const coverUrl = ownCover && track?.coverUrl ? track.coverUrl : native?.ArtworkPath || track?.coverUrl;
  const artwork = useArtwork(coverUrl);
  const [layer, setLayer] = useState<MoodLayer | null>(null);
  const [interactiveBg, setInteractiveBg] = useState<boolean>(readInteractiveBg);
  const [pageHidden, setPageHidden] = useState<boolean>(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  );

  useEffect(() => {
    const syncInteractive = () => {
      setInteractiveBg(readInteractiveBg());
    };
    const syncVisibility = () => {
      setPageHidden(document.visibilityState === 'hidden');
    };
    window.addEventListener('storage', syncInteractive);
    window.addEventListener('moodm:settings-changed', syncInteractive);
    window.addEventListener(APPEARANCE_CHANGED_EVENT, syncInteractive);
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      window.removeEventListener('storage', syncInteractive);
      window.removeEventListener('moodm:settings-changed', syncInteractive);
      window.removeEventListener(APPEARANCE_CHANGED_EVENT, syncInteractive);
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  const isAmbientAnimated =
    !pageHidden && interactiveBg && settings.animatedBackground && !settings.reduceMotion;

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
    if (!artwork) {
      setLayer(null);
      document.documentElement.style.removeProperty('--mood-primary');
      document.documentElement.style.removeProperty('--mood-secondary');
      document.documentElement.style.removeProperty('--mood-accent');
      return () => {
        cancelled = true;
      };
    }
    void Promise.all([artworkPalette(artwork), extractCoverPalette(artwork)]).then(
      ([palette, cover5]) => {
        if (cancelled) return;
        const to255 = (rgb: [number, number, number]): [number, number, number] => [
          Math.round(rgb[0] * 255),
          Math.round(rgb[1] * 255),
          Math.round(rgb[2] * 255),
        ];
        const primary255 = cover5?.[1] ? to255(cover5[1]) : palette?.primary || [175, 205, 230];
        const secondary255 = cover5?.[2] ? to255(cover5[2]) : palette?.secondary || [145, 175, 225];
        const accent255 = cover5?.[3] ? to255(cover5[3]) : secondary255;

        setLayer({
          key: coverUrl || artwork,
          image: artwork,
          palette: { primary: primary255, secondary: secondary255 },
        });
        document.documentElement.style.setProperty('--mood-primary', primary255.join(' '));
        document.documentElement.style.setProperty('--mood-secondary', secondary255.join(' '));
        document.documentElement.style.setProperty('--mood-accent', accent255.join(' '));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [artwork, coverUrl]);

  const isAudioActivelyPlaying =
    (ownCover && localStatus === 'playing') || (!ownCover && isNativePlaying);

  return (
    <div
      className={`moodm-atmosphere${isAmbientAnimated ? '' : ' is-static'}`}
      data-ambient-animated={isAmbientAnimated ? 'true' : 'false'}
      aria-hidden="true"
    >
      <div
        className="moodm-atmosphere-layer"
        style={
          layer
            ? ({
                '--mood-primary': layer.palette.primary.join(' '),
                '--mood-secondary': layer.palette.secondary.join(' '),
                '--mood-accent': layer.palette.secondary.join(' '),
              } as React.CSSProperties)
            : undefined
        }
      >
        <div className="moodm-atmosphere-color">
          {!isPixelEdition && (
            <AppleMusicLyricsBg
              coverUrl={artwork}
              genre={songGenre}
              bpm={rawBpm}
              isPlaying={isAudioActivelyPlaying}
              isStatic={!isAmbientAnimated}
            />
          )}
        </div>
      </div>
      {isPixelEdition && (
        <PixelMosaicBackground
          image={layer?.image ?? null}
          primaryRgb={layer ? layer.palette.primary.join(' ') : undefined}
          secondaryRgb={layer ? layer.palette.secondary.join(' ') : undefined}
          accentRgb={layer ? layer.palette.secondary.join(' ') : undefined}
          variant="shell"
        />
      )}
    </div>
  );
}
