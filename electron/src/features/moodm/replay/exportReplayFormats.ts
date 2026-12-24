export type ShareCardFormat = 'story' | 'post' | 'wide';

export interface ReplayShareFormatInput {
  format: ShareCardFormat;
  year: number;
  periodLabel: string;
  username: string;
  archetypeTitle: string;
  totalMinutes: number;
  totalHours: string;
  artistsCount: number;
  tracksCount: number;
  topArtistName: string;
  topTracks: Array<{ rank: number; title: string; artist: string }>;
  colors: string[];
  coverUrl?: string;
}

const DIMENSIONS: Record<ShareCardFormat, { w: number; h: number; suffix: string }> = {
  story: { w: 1080, h: 1920, suffix: '9x16-story' },
  post: { w: 1080, h: 1080, suffix: '1x1-post' },
  wide: { w: 1600, h: 900, suffix: '16x9-desktop' },
};

function loadImg(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Generates high-resolution PNG Replay cards in 3 formats (9:16 Story, 1:1 Post, 16:9 Discord/Desktop)
 * styled in Moodm's dark editorial studio aesthetic with dynamic cover palette.
 */
export async function exportReplayCardPng(input: ReplayShareFormatInput): Promise<void> {
  const { w, h, suffix } = DIMENSIONS[input.format];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const c1 = input.colors[0] || '#d6bfa2';
  const c2 = input.colors[1] || '#7fa1b8';
  const c3 = input.colors[2] || '#c084fc';

  // Background
  ctx.fillStyle = '#090a0e';
  ctx.fillRect(0, 0, w, h);

  const g1 = ctx.createRadialGradient(w * 0.2, h * 0.2, 10, w * 0.2, h * 0.2, Math.max(w, h) * 0.65);
  g1.addColorStop(0, `${c1}66`);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const g2 = ctx.createRadialGradient(w * 0.85, h * 0.78, 10, w * 0.85, h * 0.78, Math.max(w, h) * 0.6);
  g2.addColorStop(0, `${c2}55`);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);

  // Subtle studio frame
  ctx.strokeStyle = 'rgba(255, 246, 232, 0.16)';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, w - 84, h - 84);

  const cover = await loadImg(input.coverUrl);

  // Header brand
  ctx.fillStyle = 'rgba(255, 246, 232, 0.76)';
  ctx.font = '700 26px "Geist", "Segoe UI", sans-serif';
  ctx.fillText(`MOODM REPLAY '${String(input.year).slice(-2)}  ·  ${input.periodLabel.toUpperCase()}`, 86, 112);

  ctx.textAlign = 'right';
  ctx.fillStyle = c1;
  ctx.fillText(input.username, w - 86, 112);
  ctx.textAlign = 'left';

  if (input.format === 'wide') {
    // 16:9 Horizontal layout
    const artSize = 440;
    if (cover) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(92, 190, artSize, artSize, 26);
      ctx.clip();
      ctx.drawImage(cover, 92, 190, artSize, artSize);
      ctx.restore();
    } else {
      ctx.fillStyle = `${c1}33`;
      ctx.fillRect(92, 190, artSize, artSize);
    }

    const rx = 590;
    ctx.fillStyle = '#faf5ec';
    ctx.font = '400 76px "Instrument Serif", Georgia, serif';
    ctx.fillText(input.archetypeTitle, rx, 265);

    ctx.fillStyle = 'rgba(255, 246, 232, 0.78)';
    ctx.font = '600 32px "Geist", "Segoe UI", sans-serif';
    ctx.fillText(
      `${input.totalMinutes.toLocaleString()} min (${input.totalHours} h) · ${input.artistsCount} artistas · ${input.tracksCount} canciones`,
      rx,
      328,
    );

    ctx.fillStyle = c1;
    ctx.font = '700 22px "Geist Mono", monospace';
    ctx.fillText(`#1 ARTISTA: ${input.topArtistName.toUpperCase()}`, rx, 392);

    input.topTracks.slice(0, 5).forEach((t, i) => {
      const y = 466 + i * 64;
      ctx.fillStyle = c1;
      ctx.font = '700 28px "Instrument Serif", Georgia, serif';
      ctx.fillText(`0${t.rank}`, rx, y);
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 28px "Geist", "Segoe UI", sans-serif';
      ctx.fillText(`${t.title.slice(0, 34)} — ${t.artist.slice(0, 24)}`, rx + 62, y);
    });
  } else {
    // Vertical 9:16 or Square 1:1
    const isStory = input.format === 'story';
    const artSize = isStory ? 460 : 320;
    const artX = (w - artSize) / 2;
    const artY = isStory ? 210 : 165;

    if (cover) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(artX, artY, artSize, artSize, 28);
      ctx.clip();
      ctx.drawImage(cover, artX, artY, artSize, artSize);
      ctx.restore();
    }

    const textY = artY + artSize + (isStory ? 110 : 80);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#faf5ec';
    ctx.font = `400 ${isStory ? 96 : 64}px "Instrument Serif", Georgia, serif`;
    ctx.fillText(input.archetypeTitle, w / 2, textY);

    ctx.fillStyle = 'rgba(255, 246, 232, 0.8)';
    ctx.font = `600 ${isStory ? 34 : 26}px "Geist", "Segoe UI", sans-serif`;
    ctx.fillText(
      `${input.totalMinutes.toLocaleString()} min · ${input.artistsCount} artistas · ${input.tracksCount} canciones`,
      w / 2,
      textY + (isStory ? 68 : 48),
    );

    ctx.textAlign = 'left';
    const listY = textY + (isStory ? 168 : 112);
    const step = isStory ? 84 : 58;
    input.topTracks.slice(0, 5).forEach((t, i) => {
      const y = listY + i * step;
      ctx.fillStyle = i === 0 ? c1 : 'rgba(255,246,232,0.52)';
      ctx.font = `700 ${isStory ? 34 : 24}px "Instrument Serif", Georgia, serif`;
      ctx.fillText(`0${t.rank}`, 110, y);
      ctx.fillStyle = '#ffffff';
      ctx.font = `600 ${isStory ? 32 : 24}px "Geist", "Segoe UI", sans-serif`;
      ctx.fillText(`${t.title.slice(0, 32)} · ${t.artist.slice(0, 22)}`, 180, y);
    });
  }

  // Palette swatches footer
  const swY = h - 98;
  [c1, c2, c3].forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.beginPath();
    ctx.arc(106 + idx * 34, swY, 10, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = 'rgba(255, 246, 232, 0.56)';
  ctx.font = '600 22px "Geist Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('moodm.app', w - 86, swY + 7);

  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `moodm-replay-${input.year}-${suffix}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
