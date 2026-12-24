// Dibuja la letra sincronizada en un canvas.
import { LyricLine } from "./parseLrc";

const FONT = '700 30px "Inter", "Segoe UI", sans-serif';
const LINE_HEIGHT = 40;
const BLOCK_GAP = 22;
const PADDING = 24;
const DIM = "rgba(255,255,255,0.28)";
const BRIGHT = "#ffffff";

interface Piece {
  text: string;
  x: number;
  width: number;
  startMs: number;
  endMs: number;
}

interface Block {
  line: LyricLine;
  rows: Piece[][];
  top: number;
  height: number;
}

export function createRenderer(canvas: HTMLCanvasElement, timeMs: () => number) {
  const ctx = canvas.getContext("2d")!;
  let lines: LyricLine[] = [];
  let blocks: Block[] = [];
  let width = 0;
  let height = 0;
  let scroll = 0;
  let previous = 0;
  let frame = 0;
  let jump = true;

  function layout() {
    ctx.font = FONT;
    let top = 0;
    blocks = lines.map((line) => {
      const tokens = line.words.length
        ? line.words.map((w) => ({ text: w.text, startMs: w.startMs, endMs: w.endMs }))
        : (line.text || "♪").split(/(?<=\s)/).map((text) => ({ text, startMs: line.startMs, endMs: line.endMs }));

      const rows: Piece[][] = [[]];
      let x = 0;
      for (const token of tokens) {
        const size = ctx.measureText(token.text).width;
        if (x > 0 && x + ctx.measureText(token.text.trimEnd()).width > width - PADDING * 2) {
          rows.push([]);
          x = 0;
        }
        rows[rows.length - 1].push({ ...token, x, width: size });
        x += size;
      }

      const block = { line, rows, top, height: rows.length * LINE_HEIGHT };
      top += block.height + BLOCK_GAP;
      return block;
    });
    jump = true;
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    layout();
  }

  function activeIndex(now: number) {
    let low = 0;
    let high = blocks.length - 1;
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (blocks[mid].line.startMs <= now) {
        found = mid;
        low = mid + 1;
      } else high = mid - 1;
    }
    return found;
  }

  function draw(stamp: number) {
    frame = requestAnimationFrame(draw);
    const delta = Math.min(100, stamp - previous);
    previous = stamp;
    ctx.clearRect(0, 0, width, height);
    if (!blocks.length) return;

    const now = timeMs();
    const active = activeIndex(now);
    const target = blocks[Math.max(0, active)];
    const goal = target.top + target.height / 2 - height * 0.4;
    scroll = jump ? goal : scroll + (goal - scroll) * (1 - Math.exp(-delta / 120));
    jump = false;

    ctx.font = FONT;
    ctx.textBaseline = "middle";

    blocks.forEach((block, index) => {
      const y = block.top - scroll;
      if (y + block.height < 0 || y > height) return;

      block.rows.forEach((row, r) => {
        const middle = y + r * LINE_HEIGHT + LINE_HEIGHT / 2;
        for (const piece of row) {
          const x = PADDING + piece.x;
          ctx.fillStyle = index === active && !block.line.words.length ? BRIGHT : DIM;
          ctx.fillText(piece.text, x, middle);

          // Con tiempos por palabra, la línea activa se va llenando.
          if (index !== active || !block.line.words.length) continue;
          const progress = Math.max(0, Math.min(1, (now - piece.startMs) / Math.max(1, piece.endMs - piece.startMs)));
          if (progress === 0) continue;
          ctx.save();
          ctx.beginPath();
          ctx.rect(x, middle - LINE_HEIGHT / 2, piece.width * progress, LINE_HEIGHT);
          ctx.clip();
          ctx.fillStyle = BRIGHT;
          ctx.fillText(piece.text, x, middle);
          ctx.restore();
        }
      });
    });
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  document.fonts?.ready.then(layout);
  frame = requestAnimationFrame(draw);

  return {
    setLines(next: LyricLine[]) {
      lines = next;
      layout();
    },
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
    },
  };
}
