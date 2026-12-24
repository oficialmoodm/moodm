export interface ShareCardData {
  year: number;
  periodLabel?: string;
  brandName: string;
  username: string;
  archetypeTitle: string;
  totalMinutes: number;
  topPercentile: number;
  peakMonth: string;
  longestStreakDays: number;
  topItems: Array<{ rank: number; title: string; subtitle: string }>;
  coverImageUrl?: string;
  meshColors: [string, string, string];
}

const WIDTH = 1080;
const HEIGHT = 1920;

async function resolveCorsSafeUrl(rawUrl?: string): Promise<string | undefined> {
  if (!rawUrl) return undefined;
  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return rawUrl;

  if (typeof window !== 'undefined' && window.moodmElectron?.moodmImageProxy && /^https:\/\//i.test(rawUrl)) {
    const proxiedDataUrl = await window.moodmElectron.moodmImageProxy(rawUrl).catch(() => null);
    if (proxiedDataUrl) return proxiedDataUrl;
  }

  if (/^https:\/\//i.test(rawUrl) && typeof window !== 'undefined' && !window.moodmElectron) {
    return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
  }

  return rawUrl;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
) {
  let output = text;
  if (ctx.measureText(output).width > maxWidth) {
    while (output.length > 0 && ctx.measureText(`${output}…`).width > maxWidth) {
      output = output.slice(0, -1);
    }
    output = `${output}…`;
  }
  ctx.fillText(output, x, y);
}

function drawFilmGrain(ctx: CanvasRenderingContext2D, alpha = 0.035) {
  const grainCanvas = document.createElement('canvas');
  grainCanvas.width = 256;
  grainCanvas.height = 256;
  const gCtx = grainCanvas.getContext('2d');
  if (!gCtx) return;

  const imgData = gCtx.createImageData(256, 256);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const v = Math.random() * 255;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = Math.round(alpha * 255);
  }
  gCtx.putImageData(imgData, 0, 0);

  const pattern = ctx.createPattern(grainCanvas, 'repeat');
  if (pattern) {
    ctx.save();
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.restore();
  }
}

export async function renderWrappedCardBlob(data: ShareCardData): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo inicializar el contexto Canvas 2D.');

  const [c1, c2, c3] = data.meshColors;

  // 1. Fondo base oscuro
  ctx.fillStyle = '#11100F';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // 2. Capas de gradiente atmosférico
  const blobs: Array<[number, number, number, string]> = [
    [WIDTH * 0.2, HEIGHT * 0.18, 720, c1],
    [WIDTH * 0.85, HEIGHT * 0.72, 780, c2],
    [WIDTH * 0.45, HEIGHT * 0.48, 680, c3],
  ];

  for (const [cx, cy, r, color] of blobs) {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(17, 16, 15, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  const vignette = ctx.createRadialGradient(
    WIDTH / 2,
    HEIGHT / 2,
    WIDTH * 0.25,
    WIDTH / 2,
    HEIGHT / 2,
    HEIGHT * 0.75,
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.58)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // 3. Textura de grano
  drawFilmGrain(ctx, 0.04);

  const PAD = 88;
  const CONTENT_W = WIDTH - PAD * 2;

  // 4. Encabezado editorial
  ctx.fillStyle = 'rgba(244, 241, 234, 0.65)';
  ctx.font = '500 26px system-ui, -apple-system, sans-serif';
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '6px';
  ctx.fillText((data.periodLabel || `REPLAY ${data.year}`).toUpperCase(), PAD, 140);

  ctx.textAlign = 'right';
  ctx.fillText(data.username.toUpperCase(), WIDTH - PAD, 140);
  ctx.textAlign = 'left';
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '0px';

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD, 174);
  ctx.lineTo(WIDTH - PAD, 174);
  ctx.stroke();

  // 5. Portada principal + Arquetipo
  let cursorY = 236;
  const safeCoverUrl = await resolveCorsSafeUrl(data.coverImageUrl);
  const coverImg = safeCoverUrl ? await loadImage(safeCoverUrl) : null;

  if (coverImg) {
    const coverSize = 430;
    const coverX = (WIDTH - coverSize) / 2;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(coverX, cursorY, coverSize, coverSize, 28);
    ctx.clip();

    const scale = Math.max(coverSize / coverImg.width, coverSize / coverImg.height);
    const drawW = coverImg.width * scale;
    const drawH = coverImg.height * scale;
    ctx.drawImage(
      coverImg,
      coverX + (coverSize - drawW) / 2,
      cursorY + (coverSize - drawH) / 2,
      drawW,
      drawH,
    );
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(coverX, cursorY, coverSize, coverSize, 28);
    ctx.stroke();

    cursorY += coverSize + 68;
  } else {
    cursorY += 48;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(244, 241, 234, 0.55)';
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '5px';
  ctx.fillText('ARQUETIPO SONORO', WIDTH / 2, cursorY);
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '0px';

  ctx.fillStyle = '#F4F1EA';
  ctx.font = '500 72px "Bodoni Moda", Georgia, "Times New Roman", serif';
  drawTruncatedText(ctx, data.archetypeTitle, WIDTH / 2, cursorY + 84, CONTENT_W);
  ctx.textAlign = 'left';

  cursorY += 146;

  // 6. Tarjeta translúcida de Top 5
  const cardHeight = 460;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.048)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(PAD, cursorY, CONTENT_W, cardHeight, 32);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = 'rgba(244, 241, 234, 0.55)';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '4px';
  ctx.fillText('TOP 5', PAD + 48, cursorY + 64);
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '0px';

  const items = data.topItems.slice(0, 5);
  items.forEach((item, idx) => {
    const rowY = cursorY + 130 + idx * 70;

    ctx.fillStyle = 'rgba(244, 241, 234, 0.45)';
    ctx.font = '500 30px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`0${item.rank}`, PAD + 48, rowY);

    ctx.fillStyle = '#F4F1EA';
    ctx.font = '600 31px system-ui, -apple-system, sans-serif';
    drawTruncatedText(ctx, item.title, PAD + 116, rowY, CONTENT_W - 168);

    ctx.fillStyle = 'rgba(244, 241, 234, 0.52)';
    ctx.font = '400 22px system-ui, -apple-system, sans-serif';
    drawTruncatedText(ctx, item.subtitle, PAD + 116, rowY + 26, CONTENT_W - 168);
  });

  cursorY += cardHeight + 64;

  // 7. Métricas inferiores en 3 columnas
  const stats = [
    {
      label: 'MINUTOS',
      value: new Intl.NumberFormat('es-MX').format(data.totalMinutes),
    },
    { label: 'PICO', value: data.peakMonth },
    { label: 'RACHA', value: `${data.longestStreakDays} días` },
  ];

  const colW = CONTENT_W / 3;
  stats.forEach((stat, i) => {
    const x = PAD + i * colW;
    ctx.fillStyle = 'rgba(244, 241, 234, 0.5)';
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '3px';
    ctx.fillText(stat.label, x, cursorY);
    if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '0px';

    ctx.fillStyle = '#F4F1EA';
    ctx.font = '400 44px ui-monospace, SFMono-Regular, monospace';
    drawTruncatedText(ctx, stat.value, x, cursorY + 54, colW - 20);
  });

  // 8. Pie de página (branding)
  ctx.fillStyle = 'rgba(244, 241, 234, 0.45)';
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '6px';
  ctx.fillText(data.brandName.toUpperCase(), WIDTH / 2, HEIGHT - 84);
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '0px';
  ctx.textAlign = 'left';

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo exportar el canvas a PNG.'));
      },
      'image/png',
      1.0,
    );
  });
}

export async function shareOrDownloadWrappedCard(data: ShareCardData): Promise<void> {
  const blob = await renderWrappedCardBlob(data);
  const fileName = `${data.brandName.toLowerCase().replace(/\s+/g, '-')}-replay-${data.year}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: `Mi ${data.brandName} Replay ${data.year}`,
      });
      return;
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return;
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
