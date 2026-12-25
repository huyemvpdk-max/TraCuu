import { Chunk } from '@/types';
import { ensurePdfJs } from './parsers';
import { findHighlightRanges } from './vietnamese';

function addHeaderLabel(sourceCanvas: HTMLCanvasElement, chunk: Chunk): HTMLCanvasElement {
  const headerH = 60;
  const out = document.createElement('canvas');
  out.width = Math.max(sourceCanvas.width, 720);
  out.height = sourceCanvas.height + headerH;

  const ctx = out.getContext('2d');
  if (!ctx) return sourceCanvas;

  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 0, out.width, headerH);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif';
  ctx.textBaseline = 'middle';

  let label = `Nguồn: ${chunk.fileName}  ›  ${chunk.loc}`;
  while (ctx.measureText(label).width > out.width - 40 && label.length > 14) {
    label = label.slice(0, -4) + '…';
  }
  ctx.fillText(label, 20, headerH / 2);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, headerH, out.width, sourceCanvas.height);
  ctx.drawImage(sourceCanvas, (out.width - sourceCanvas.width) / 2, headerH);

  return out;
}

export async function renderPdfSnapshot(
  blob: Blob,
  chunk: Chunk,
  queryTokens: string[],
  fullPhrase?: string
): Promise<HTMLCanvasElement> {
  const pdfjsLib = await ensurePdfJs();
  const pageNum = Number(chunk.loc.match(/\d+/)?.[0] || 1);
  const data = await blob.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data }).promise;
  const page = await doc.getPage(pageNum);

  const scale = 1100 / page.getViewport({ scale: 1 }).width;
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas không khả dụng');
  await page.render({ canvasContext: ctx, viewport }).promise;

  const tc = await page.getTextContent();
  const allRects: Array<[number, number, number, number]> = [];
  const hitRects: Array<[number, number, number, number]> = [];
  const ranges = findHighlightRanges(chunk.text, queryTokens, fullPhrase);
  let pos = 0;

  for (const item of tc.items as Array<{ str: string; width: number; transform: number[] }>) {
    const str = item.str.replace(/[ \t]+/g, ' ').trim();
    if (str.length < 2) continue;
    const p = chunk.text.indexOf(str, pos);
    if (p < 0) continue;
    pos = p + str.length;

    const t = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const h = Math.hypot(t[2], t[3]);
    const rect: [number, number, number, number] = [t[4], t[5] - h, item.width * scale, h * 1.2];
    ctx.fillStyle = 'rgba(5, 150, 105, 0.14)';
    ctx.fillRect(...rect);
    allRects.push(rect);

    ctx.font = `${h}px "Times New Roman", serif`;
    const totalW = ctx.measureText(str).width || 1;
    for (const [a, b] of ranges) {
      const u = Math.max(a, p) - p;
      const v = Math.min(b, p + str.length) - p;
      if (v <= u) continue;
      const x0 = (ctx.measureText(str.slice(0, u)).width / totalW) * rect[2];
      const x1 = (ctx.measureText(str.slice(0, v)).width / totalW) * rect[2];
      const hRect: [number, number, number, number] = [rect[0] + x0, rect[1], x1 - x0, rect[3]];
      ctx.fillStyle = 'rgba(250, 204, 21, 0.62)';
      ctx.fillRect(...hRect);
      hitRects.push(hRect);
    }
  }

  const boxRects = hitRects.length ? hitRects : allRects;
  if (boxRects.length) {
    const x0 = Math.min(...boxRects.map((r) => r[0]));
    const y0 = Math.min(...boxRects.map((r) => r[1]));
    const x1 = Math.max(...boxRects.map((r) => r[0] + r[2]));
    const y1 = Math.max(...boxRects.map((r) => r[1] + r[3]));
    ctx.strokeStyle = '#059669';
    ctx.lineWidth = 4;
    ctx.strokeRect(x0 - 8, y0 - 8, x1 - x0 + 16, y1 - y0 + 16);
  }

  return addHeaderLabel(canvas, chunk);
}

export async function renderImageSnapshot(blob: Blob, chunk: Chunk): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, 1000 / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas không khả dụng');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#059669';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  return addHeaderLabel(canvas, chunk);
}

export function renderTextSnapshot(
  chunk: Chunk,
  prevChunk: Chunk | undefined,
  nextChunk: Chunk | undefined,
  queryTokens: string[],
  fullPhrase?: string
): HTMLCanvasElement {
  const width = 980;
  const pad = 36;
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return measureCanvas;

  const segs: Array<{ chunk: Chunk; main: boolean }> = [];
  if (prevChunk && prevChunk.fileId === chunk.fileId) segs.push({ chunk: prevChunk, main: false });
  segs.push({ chunk, main: true });
  if (nextChunk && nextChunk.fileId === chunk.fileId) segs.push({ chunk: nextChunk, main: false });

  const items: Array<{ word: string; x: number; y: number; font: string; fs: number; main: boolean; hit: boolean }> = [];
  const bars: Array<{ top: number; height: number; main: boolean }> = [];
  let y = pad;

  for (const seg of segs) {
    const fs = seg.main ? 26 : 19;
    const lh = fs * 1.55;
    const font = `${seg.main ? '600 ' : '400 '}${fs}px "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif`;
    const indent = seg.main ? 18 : 0;
    const maxW = width - pad * 2 - indent;
    mctx.font = font;

    const mask = new Uint8Array(seg.chunk.text.length);
    if (seg.main) {
      for (const [a, b] of findHighlightRanges(seg.chunk.text, queryTokens, fullPhrase)) {
        mask.fill(1, a, b);
      }
    }

    let cx = 0;
    const top = y;
    for (const m of seg.chunk.text.matchAll(/\S+|\n/g)) {
      const word = m[0];
      if (word === '\n' || word === '|') {
        if (cx) {
          cx = 0;
          y += lh;
        }
        continue;
      }
      const ww = mctx.measureText(word + ' ').width;
      if (cx && cx + ww > maxW) {
        cx = 0;
        y += lh;
      }
      const idx = m.index ?? 0;
      const isHit = mask.subarray(idx, idx + word.length).some((v) => v === 1);
      items.push({ word, x: pad + indent + cx, y, font, fs, main: seg.main, hit: isHit });
      cx += ww;
    }

    y += lh;
    bars.push({ top: top - 8, height: y - top + 6, main: seg.main });
    y += 18;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.ceil(y + pad / 2);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const bar of bars) {
    if (bar.main) {
      ctx.fillStyle = '#ecfdf5';
      ctx.fillRect(pad - 12, bar.top, width - pad * 2 + 24, bar.height);
      ctx.fillStyle = '#059669';
      ctx.fillRect(pad - 12, bar.top, 6, bar.height);
    }
  }

  ctx.textBaseline = 'top';
  for (const item of items) {
    ctx.font = item.font;
    if (item.hit) {
      ctx.fillStyle = '#fde047';
      ctx.fillRect(item.x - 2, item.y - 1, ctx.measureText(item.word).width + 4, item.fs * 1.28);
    }
    ctx.fillStyle = item.main ? '#0f172a' : '#64748b';
    ctx.fillText(item.word, item.x, item.y);
  }

  return addHeaderLabel(canvas, chunk);
}

export async function downloadCanvasPng(canvas: HTMLCanvasElement, chunk: Chunk): Promise<void> {
  const safeName =
    'vi-tri-' +
    `${chunk.fileName}-${chunk.loc}`
      .replace(/\.[^.]+$/, '')
      .replace(/[^\w\u00C0-\u1EF9]+/g, '-')
      .slice(0, 56) +
    '.png';

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareCanvasPng(canvas: HTMLCanvasElement, chunk: Chunk): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.share) return false;
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return false;

  const file = new File([blob], 'tracuu-nguon.png', { type: 'image/png' });
  if (navigator.canShare && !navigator.canShare({ files: [file] })) return false;

  try {
    await navigator.share({
      title: `Vị trí nguồn: ${chunk.fileName}`,
      text: `${chunk.fileName} › ${chunk.loc}`,
      files: [file],
    });
    return true;
  } catch {
    return false;
  }
}
