import React, { useEffect, useRef, useState } from 'react';
import * as alphaTab from '@coderline/alphatab';
import type { PlayScoreExercise } from './playTypes';

interface AlphaTabScoreViewProps {
  exercise: PlayScoreExercise;
  currentTimeSec: number;
  speed: number;
  isPlaying: boolean;
  loopEnabled: boolean;
  selectedTrackIndex?: number;
  onBeatTimeSelect?: (sec: number) => void;
  onSynthPlayStateChange?: (playing: boolean) => void;
}

/**
 * Renders MusicXML, Guitar Pro, MIDI, or generated AlphaTex using @coderline/alphatab.
 * IMPORTANT (MPL-2.0): Never hide, clip, or remove alphaTab's "♪ alphaTab.net" attribution footer.
 */
export const AlphaTabScoreView: React.FC<AlphaTabScoreViewProps> = ({
  exercise,
  currentTimeSec,
  speed,
  loopEnabled,
  selectedTrackIndex,
  onBeatTimeSelect,
  onSynthPlayStateChange,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<alphaTab.AlphaTabApi | null>(null);
  const [renderStatus, setRenderStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [synthPlaying, setSynthPlaying] = useState(false);
  const synthPlayingRef = useRef(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    setRenderStatus('loading');

    // Clean host container before creating a fresh AlphaTabApi instance
    host.innerHTML = '';

    try {
      const api = new alphaTab.AlphaTabApi(host, {
        core: {
          useWorkers: false,
          fontDirectory: './alphatab/font/',
          engine: 'svg',
        },
        display: {
          layoutMode: alphaTab.LayoutMode.Page,
          scale: 0.92,
          stretchForce: 0.9,
          resources: {
            staffLineColor: '#383735',
            barSeparatorColor: '#383735',
            mainGlyphColor: '#F0EDE6',
            secondaryGlyphColor: '#A9A59B',
            scoreInfoColor: '#F0EDE6',
            barNumberColor: '#A9A59B',
          },
        },
        player: {
          enablePlayer: true,
          enableCursor: true,
          enableUserInteraction: true,
          soundFont: './alphatab/soundfont/sonivox.sf3',
          scrollMode: alphaTab.ScrollMode.Off,
        },
      });
      apiRef.current = api;

      api.renderFinished.on(() => {
        if (!disposed) setRenderStatus('ready');
      });

      api.error.on(() => {
        if (!disposed) setRenderStatus('fallback');
      });

      api.playerStateChanged.on((args) => {
        if (disposed) return;
        const playingNow = args.state === alphaTab.synth.PlayerState.Playing;
        synthPlayingRef.current = playingNow;
        setSynthPlaying(playingNow);
        onSynthPlayStateChange?.(playingNow);
      });

      api.playerPositionChanged.on((args) => {
        if (!disposed && synthPlayingRef.current) {
          onBeatTimeSelect?.(args.currentTime / 1000);
        }
      });

      const trackFilter =
        selectedTrackIndex !== undefined && selectedTrackIndex >= 0 ? [selectedTrackIndex] : [0];

      if (
        exercise.rawScoreBytes &&
        exercise.rawScoreExt &&
        ['.gp', '.gp3', '.gp4', '.gp5', '.gpx', '.mxl', '.mid', '.midi', '.xml', '.musicxml'].includes(
          exercise.rawScoreExt.toLowerCase(),
        )
      ) {
        const ok = api.load(exercise.rawScoreBytes, trackFilter);
        if (!ok) {
          api.tex(exercise.alphaTex, [0]);
        }
      } else {
        api.tex(exercise.alphaTex, [0]);
      }
    } catch {
      if (!disposed) setRenderStatus('fallback');
    }

    return () => {
      disposed = true;
      try {
        apiRef.current?.destroy();
      } catch {}
      apiRef.current = null;
    };
  }, [exercise.id, exercise.alphaTex, selectedTrackIndex]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    try {
      api.playbackSpeed = Math.max(0.4, Math.min(1.5, speed));
      api.isLooping = loopEnabled;
    } catch {}
  }, [speed, loopEnabled]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api || synthPlaying) return;
    try {
      api.timePosition = Math.max(0, Math.round(currentTimeSec * 1000));
    } catch {}
  }, [currentTimeSec, synthPlaying]);

  const toggleBuiltInSynth = () => {
    const api = apiRef.current;
    if (!api) return;
    try {
      if (synthPlaying) api.pause();
      else api.play();
    } catch {}
  };

  return (
    <div className="ut-play-alphatab-shell">
      <div className="ut-play-alphatab-bar">
        <div className="ut-play-alphatab-meta">
          <span className="ut-badge">{exercise.originLabel}</span>
          <span className="ut-muted" style={{ fontSize: 11.5 }}>
            {exercise.measuresCount} compases · {exercise.bpm} BPM · {exercise.timeSignature}
          </span>
        </div>
        <div className="ut-play-alphatab-actions">
          <button
            type="button"
            className="ut-btn ut-btn-sm"
            onClick={toggleBuiltInSynth}
            title="Reproducir guía sonora interna de alphaTab (SoundFont local)"
          >
            {synthPlaying ? 'Pausar guía MIDI' : 'Escuchar guía MIDI'}
          </button>
        </div>
      </div>

      {/* Host where alphaTab draws full SVG notation/tablature and its native ♪ alphaTab.net attribution */}
      <div className="ut-play-alphatab-viewport" data-testid="alphatab-score-host">
        <div ref={hostRef} className="ut-play-alphatab-canvas" />
        {renderStatus === 'fallback' && (
          <div className="ut-play-score-fallback">
            <div className="ut-section-label">Vista tabular sincronizada (modo compacto)</div>
            <div className="ut-play-fallback-measures">
              {exercise.expectedEvents.slice(0, 16).map((ev) => {
                const isCurrent = currentTimeSec >= ev.startSec && currentTimeSec <= ev.endSec;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    className={`ut-play-measure-pill ${isCurrent ? 'is-active' : ''}`}
                    onClick={() => onBeatTimeSelect?.(ev.startSec)}
                  >
                    <span>C{ev.measure}</span>
                    <strong>{ev.chordSymbol || ev.label}</strong>
                  </button>
                );
              })}
            </div>
            <div className="ut-play-license-note">Motor de notación: ♪ alphaTab.net (MPL-2.0)</div>
          </div>
        )}
      </div>
    </div>
  );
};
