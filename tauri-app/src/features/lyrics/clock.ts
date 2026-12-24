// Reloj de la letra: ancla la posición que reporta Windows y la interpola con performance.now().
export interface Sample {
  positionMs: number;
  updatedAt: number; // Date.now() del momento en que se leyó
  playing: boolean;
  durationMs: number;
}

export function createClock() {
  let anchor = { mediaMs: 0, perf: performance.now(), playing: false, durationMs: 0 };
  let last = 0;

  const read = () => {
    const elapsed = anchor.playing ? performance.now() - anchor.perf : 0;
    const ms = anchor.mediaMs + elapsed;
    return anchor.durationMs > 0 ? Math.min(ms, anchor.durationMs) : ms;
  };

  return {
    sync(sample: Sample) {
      const age = sample.playing && sample.updatedAt ? Math.max(0, Date.now() - sample.updatedAt) : 0;
      anchor = {
        mediaMs: sample.positionMs + age,
        perf: performance.now(),
        playing: sample.playing,
        durationMs: sample.durationMs,
      };
    },
    timeMs() {
      const now = read();
      // Un retroceso pequeño es ruido al re-anclar; uno grande es un salto real.
      last = now < last && last - now < 400 ? last : now;
      return last;
    },
  };
}
