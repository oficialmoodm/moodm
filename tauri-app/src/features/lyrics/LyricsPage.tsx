import { useEffect, useRef, useState } from "react";
import { useMusic } from "../../context/MusicContext";
import { createClock } from "./clock";
import { createRenderer } from "./renderer";
import { fetchLyrics, LyricsResult } from "./lrclib";
import "./LyricsPage.css";

type State = LyricsResult | { kind: "loading" } | { kind: "error" };

const MESSAGES = {
  loading: "Buscando letra…",
  error: "No se pudo consultar la letra.",
  none: "No encontré letra para esta canción.",
  instrumental: "Instrumental ♪",
};

export function LyricsPage() {
  const { livePlayback } = useMusic();
  const { track_title: title, track_artist: artist, duration_ms: duration } = livePlayback;
  const [state, setState] = useState<State>({ kind: "loading" });
  const [offset, setOffset] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clockRef = useRef(createClock());
  const offsetRef = useRef(offset);
  offsetRef.current = offset;

  useEffect(() => {
    clockRef.current.sync({
      positionMs: livePlayback.base_position_ms,
      updatedAt: livePlayback.updated_at,
      playing: livePlayback.is_playing,
      durationMs: livePlayback.duration_ms,
    });
  }, [
    livePlayback.base_position_ms,
    livePlayback.updated_at,
    livePlayback.is_playing,
    livePlayback.duration_ms,
  ]);

  useEffect(() => {
    const abort = new AbortController();
    setOffset(0);
    if (!title || !artist) {
      setState({ kind: "none" });
      return;
    }
    setState({ kind: "loading" });
    fetchLyrics(title, artist, duration, abort.signal)
      .then(setState)
      .catch(() => {
        if (!abort.signal.aborted) setState({ kind: "error" });
      });
    return () => abort.abort();
  }, [title, artist, duration]);

  useEffect(() => {
    if (state.kind !== "synced" || !canvasRef.current) return;
    const renderer = createRenderer(canvasRef.current, () => clockRef.current.timeMs() + offsetRef.current);
    renderer.setLines(state.lines);
    return renderer.destroy;
  }, [state]);

  return (
    <section className="lyrics-page">
      <header className="lyrics-header">
        <div>
          <h1>{title || "Sin reproducir"}</h1>
          <p>{artist}</p>
        </div>
        {state.kind === "synced" && (
          <div className="lyrics-offset">
            <button type="button" onClick={() => setOffset((o) => o - 250)}>Atrasar</button>
            <span>{(offset / 1000).toFixed(2)} s</span>
            <button type="button" onClick={() => setOffset((o) => o + 250)}>Adelantar</button>
          </div>
        )}
      </header>

      {state.kind === "synced" ? (
        <canvas ref={canvasRef} className="lyrics-canvas" />
      ) : state.kind === "plain" ? (
        <pre className="lyrics-plain">{state.text}</pre>
      ) : (
        <p className="lyrics-message">{MESSAGES[state.kind]}</p>
      )}
    </section>
  );
}
