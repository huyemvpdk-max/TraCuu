import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { Chunk, DocFile } from '@/types';
import { makeId, normalizeText } from './vietnamese';

const PDF_JS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDF_WORKER_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js';
const HEIC2ANY_CDN = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';

const scriptCache = new Map<string, Promise<void>>();

export function loadScript(src: string): Promise<void> {
  if (typeof document === 'undefined') return Promise.reject(new Error('No DOM'));
  const existing = scriptCache.get(src);
  if (existing) return existing;

  const p = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptCache.delete(src);
      reject(new Error(`Không tải được thư viện từ ${src}`));
    };
    document.head.appendChild(s);
  });
  scriptCache.set(src, p);
  return p;
}

export async function ensurePdfJs(): Promise<any> {
  await loadScript(PDF_JS_CDN);
  const lib = (window as any).pdfjsLib;
  if (!lib) throw new Error('Không khởi tạo được PDF.js');
  lib.GlobalWorkerOptions.workerSrc = PDF_WORKER_CDN;
  return lib;
}

export async function ensureTesseract(): Promise<any> {
  await loadScript(TESSERACT_CDN);
  const T = (window as any).Tesseract;
  if (!T) throw new Error('Không khởi tạo được Tesseract OCR');
  return T;
}

export function isHeicFile(file: File | Blob): boolean {
  const name = 'name' in file ? (file as File).name : '';
  return /hei[cf]$/i.test(file.type || '') || /\.hei[cf]$/i.test(name);
}

async function canvasToJpegBlob(bm: ImageBitmap, maxSize = 1800): Promise<Blob> {
  const scale = Math.min(1, maxSize / Math.max(bm.width, bm.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bm.width * scale));
  canvas.height = Math.max(1, Math.round(bm.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas không khả dụng');
  ctx.drawImage(bm, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Không nén được ảnh'))),
      'image/jpeg',
      0.9
    );
  });
}

export async function prepareImageBlob(file: File | Blob): Promise<Blob> {
  if (isHeicFile(file)) {
    try {
      return await canvasToJpegBlob(await createImageBitmap(file));
    } catch {
      await loadScript(HEIC2ANY_CDN);
      const heic2any = (window as any).heic2any;
      const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 });
      return Array.isArray(converted) ? converted[0] : converted;
    }
  }
  if (file.size > 1.5e6) {
    try {
      return await canvasToJpegBlob(await createImageBitmap(file));
    } catch {
      return file;
    }
  }
  return file;
}

export async function recognizeImageOffline(
  blob: Blob,
  onProgress?: (msg: string) => void
): Promise<string> {
  onProgress?.('Đang tải bộ nhận dạng tiếng Việt (Tesseract OCR)…');
  const Tesseract = await ensureTesseract();
  const worker = await Tesseract.createWorker('vie', 1, {
    langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/vie/4.0.0_best_int',
    corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0',
  });
  try {
    onProgress?.('Đang nhận dạng chữ trong ảnh…');
    const result = await worker.recognize(blob);
    return (result?.data?.text || '').trim();
  } finally {
    await worker.terminate();
  }
}

function makeChunkBuilder(collectionId: string, fileId: string, fileName: string) {
  const chunks: Chunk[] = [];

  const push = (loc: string, rawText: string) => {
    const text = rawText.replace(/[ \t]+/g, ' ').trim();
    if (text.length <= 2) return;
    chunks.push({
      id: `${fileId}_c${chunks.length}`,
      collectionId,
      fileId,
      fileName,
      loc,
      text,
      norm: normalizeText(text),
      index: chunks.length,
    });
  };

  const addText = (loc: string, rawText: string, maxLen = 420) => {
    let buffer = '';
    for (const line of rawText.split(/\n+/)) {
      if (buffer && buffer.length + line.length > maxLen) {
        push(loc, buffer);
        buffer = '';
      }
      buffer += (buffer ? '\n' : '') + line;
    }
    push(loc, buffer);
  };

  return { chunks, push, addText };
}

export async function parseUploadedFile(
  file: File,
  collectionId: string,
  onProgress?: (msg: string) => void
): Promise<{ docFile: DocFile; chunks: Chunk[]; blob?: Blob }> {
  const fileName = file.name;
  const ext = (fileName.toLowerCase().split('.').pop() || '').trim();
  const fileId = makeId('file');
  const { chunks, push, addText } = makeChunkBuilder(collectionId, fileId, fileName);
  let storedBlob: Blob | undefined;

  if (ext === 'pdf') {
    onProgress?.(`Đang mở PDF: ${fileName}…`);
    const pdfjsLib = await ensurePdfJs();
    const buf = await file.arrayBuffer();
    const doc = await pdfjsLib.getDocument({ data: buf }).promise;
    for (let i = 1; i <= doc.numPages; i++) {
      onProgress?.(`Đang đọc ${fileName}: trang ${i}/${doc.numPages}`);
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const pageText = tc.items
        .map((x: { str: string; hasEOL?: boolean }) => x.str + (x.hasEOL ? '\n' : ' '))
        .join('');
      addText(`Trang ${i}`, pageText);
    }
    storedBlob = file;
  } else if (ext === 'docx') {
    onProgress?.(`Đang đọc Word: ${fileName}…`);
    const res = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    res.value.split(/\n+/).forEach((p, i) => push(`Đoạn ${i + 1}`, p));
  } else if (['xlsx', 'xls', 'csv'].includes(ext)) {
    onProgress?.(`Đang đọc bảng tính: ${fileName}…`);
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    wb.SheetNames.forEach((sheetName) => {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], {
        header: 1,
        defval: '',
      });
      const header = (rows[0] || []) as unknown[];
      rows.forEach((row, i) => {
        if (!row.some((cell) => String(cell).trim())) return;
        const formatted =
          i > 0 && rows.length > 1
            ? row
                .map((cell, j) => {
                  const v = String(cell).trim();
                  if (!v) return '';
                  const h = String(header[j] || '').trim();
                  return h ? `${h}: ${v}` : v;
                })
                .filter(Boolean)
                .join(' | ')
            : row.map((c) => String(c).trim()).filter(Boolean).join(' | ');
        push(`Sheet "${sheetName}", dòng ${i + 1}`, formatted);
      });
    });
  } else if (ext === 'pptx') {
    onProgress?.(`Đang đọc PowerPoint: ${fileName}…`);
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const slidePaths = Object.keys(zip.files)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
      .sort((a, b) => Number(a.match(/\d+/)?.[0] || 0) - Number(b.match(/\d+/)?.[0] || 0));

    for (const p of slidePaths) {
      const slideNum = p.match(/\d+/)?.[0] || '?';
      onProgress?.(`Đang đọc ${fileName}: Slide ${slideNum}`);
      const xml = await zip.files[p].async('string');
      const slideText = xml
        .split('</a:p>')
        .map((para) =>
          [...para.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join('')
        )
        .filter(Boolean)
        .join('\n')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"');
      addText(`Slide ${slideNum}`, slideText);
    }
  } else if (['txt', 'md'].includes(ext)) {
    const text = await file.text();
    text.split(/\n{2,}/).forEach((block, i) => addText(`Đoạn ${i + 1}`, block));
  } else if (ext === 'json') {
    const raw = await file.text();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      parsed.forEach((item, i) => {
        if (typeof item === 'string') {
          addText(`Mục ${i + 1}`, item);
        } else if (item && typeof item === 'object') {
          const line = Object.entries(item)
            .map(([k, v]) => `${k}: ${String(v)}`)
            .join(' | ');
          push(`Mục ${i + 1}`, line);
        }
      });
    } else {
      addText('JSON', JSON.stringify(parsed, null, 2));
    }
  } else if (file.type.startsWith('image/') || isHeicFile(file)) {
    const prepared = await prepareImageBlob(file);
    const text = await recognizeImageOffline(prepared, onProgress);
    addText('Ảnh', text);
    storedBlob = prepared;
  } else {
    throw new Error(
      `Định dạng ".${ext}" chưa được hỗ trợ. Nếu là .doc/.ppt cũ, hãy lưu lại thành .docx/.pptx.`
    );
  }

  const docFile: DocFile = {
    id: fileId,
    collectionId,
    name: fileName,
    ext,
    sourceType: 'upload',
    chunkCount: chunks.length,
    sizeBytes: file.size,
    hasBlob: !!storedBlob,
    createdAt: Date.now(),
  };

  return { docFile, chunks, blob: storedBlob };
}

/**
 * Converts a Google Sheets URL into its public CSV export endpoint.
 */
export function convertGoogleSheetsUrl(url: string): string | null {
  const match = url.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!match) return null;
  const sheetId = match[1];
  const gidMatch = url.match(/[?&#]gid=(\d+)/);
  const gid = gidMatch ? gidMatch[1] : '0';
  return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`;
}

export async function importFromUrl(
  rawUrl: string,
  collectionId: string,
  customName?: string,
  onProgress?: (msg: string) => void
): Promise<{ docFile: DocFile; chunks: Chunk[] }> {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    throw new Error('Vui lòng nhập đường dẫn bắt đầu bằng http:// hoặc https://');
  }

  const gsheetCsv = convertGoogleSheetsUrl(trimmed);
  const fetchUrl = gsheetCsv || trimmed;
  const isGoogleSheet = Boolean(gsheetCsv);

  onProgress?.(isGoogleSheet ? 'Đang tải dữ liệu từ Google Sheets…' : 'Đang tải tài liệu từ link…');
  const res = await fetch(fetchUrl);
  if (!res.ok) {
    throw new Error(
      isGoogleSheet
        ? `Không tải được Google Sheets (HTTP ${res.status}). Hãy bật quyền chia sẻ "Bất kỳ ai có đường liên kết đều xem được".`
        : `Không tải được link (HTTP ${res.status}). Kiểm tra đường dẫn hoặc quyền CORS.`
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const urlPath = trimmed.split('?')[0];
  const guessedName =
    customName?.trim() ||
    (isGoogleSheet
      ? `Google-Sheets-${new Date().toLocaleDateString('vi-VN').replace(/\//g, '-')}.csv`
      : urlPath.split('/').pop() || 'tai-lieu-link.txt');

  const isCsv = isGoogleSheet || contentType.includes('csv') || guessedName.toLowerCase().endsWith('.csv');
  const isJson = contentType.includes('json') || guessedName.toLowerCase().endsWith('.json');
  const text = await res.text();

  const file = new File(
    [text],
    guessedName.endsWith('.csv') || guessedName.endsWith('.json') || guessedName.endsWith('.txt') || guessedName.endsWith('.md')
      ? guessedName
      : isCsv
      ? `${guessedName}.csv`
      : isJson
      ? `${guessedName}.json`
      : `${guessedName}.txt`,
    { type: isCsv ? 'text/csv' : isJson ? 'application/json' : 'text/plain' }
  );

  const { docFile, chunks } = await parseUploadedFile(file, collectionId, onProgress);
  docFile.sourceType = isGoogleSheet ? 'gsheets' : 'url';
  docFile.sourceUrl = trimmed;

  return { docFile, chunks };
}
