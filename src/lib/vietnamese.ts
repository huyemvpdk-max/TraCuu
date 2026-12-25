export const STOP_PLAIN = new Set(
  'la va cua co cho the nao gi khong duoc nhung mot cac nhu tai voi trong de khi ma thi se da bi do den tu theo can ra ve nay do nhung'.split(
    ' '
  )
);

export const STOP_DIACRITIC = new Set(
  'là và của có cho thế nào gì không được những một các như tại với trong để khi mà thì sẽ đã bị do đến từ theo cần ra về này đó nhưng'.split(
    ' '
  )
);

export function escapeHtml(str: string): string {
  return str.replace(/[&<>"]/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return ch;
    }
  });
}

/**
 * Normalizes Vietnamese text to lowercase ASCII without diacritics,
 * preserving character length so index ranges stay aligned.
 */
export function normalizeText(str: string): string {
  let out = '';
  for (const ch of str) {
    let n = ch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (ch === 'đ' || ch === 'Đ') n = 'd';
    out += n.length === ch.length ? n : (n[0] || ' ') + ' '.repeat(Math.max(0, ch.length - 1));
  }
  return out;
}

export function isStopWord(word: string): boolean {
  return normalizeText(word) === word
    ? STOP_PLAIN.has(word)
    : STOP_DIACRITIC.has(word.normalize('NFC'));
}

/**
 * Returns unique non-stopword tokens keeping original Vietnamese diacritics.
 */
export function rawTokens(str: string): string[] {
  const matches = str.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return [
    ...new Set(
      matches
        .map((w) => w.normalize('NFC'))
        .filter((w) => {
          const n = normalizeText(w);
          return (n.length > 1 || /\d/.test(n)) && !isStopWord(w);
        })
    ),
  ];
}

/**
 * Returns unique normalized (diacritic-free) tokens.
 */
export function plainTokens(str: string): string[] {
  return [
    ...new Set(
      normalizeText(str)
        .split(/[^a-z0-9]+/)
        .filter((w) => (w.length > 1 || /\d/.test(w)) && !STOP_PLAIN.has(w))
    ),
  ];
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isWordChar(ch: string | undefined): boolean {
  return !!ch && /[\p{L}\p{N}]/u.test(ch);
}

/**
 * Finds character ranges [start, end] matching the full phrase (including stopwords)
 * and/or individual query tokens inside text.
 */
export function findHighlightRanges(
  text: string,
  queryTokens: string[],
  fullPhrase?: string
): Array<[number, number]> {
  const phraseRanges: Array<[number, number]> = [];
  const trimmedPhrase = (fullPhrase || '').trim().replace(/\s+/g, ' ');

  if (trimmedPhrase.length >= 4 && /\s/.test(trimmedPhrase)) {
    const normPhrase = normalizeText(trimmedPhrase);
    const normText = normalizeText(text);
    const pattern = normPhrase
      .split(' ')
      .filter(Boolean)
      .map(escapeRegex)
      .join('\\s+');
    if (pattern) {
      const re = new RegExp(pattern, 'g');
      for (const m of normText.matchAll(re)) {
        const start = m.index ?? 0;
        const end = start + m[0].length;
        if (!isWordChar(text[start - 1]) && !isWordChar(text[end])) {
          phraseRanges.push([start, end]);
        }
      }
    }
  }

  let tokenRanges: Array<[number, number]> = [];
  if (queryTokens.length) {
    const targets = queryTokens.map((w) => {
      const nfc = w.normalize('NFC');
      const nrm = normalizeText(nfc);
      return { w: nfc, n: nrm, hasDiacritic: nrm !== nfc };
    });

    const hits: Array<[number, number]> = [];
    for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
      const idx = m.index ?? 0;
      const raw = m[0];
      const lo = raw.normalize('NFC').toLowerCase();
      const no = normalizeText(raw);
      if (targets.some((t) => (t.hasDiacritic ? lo === t.w : no === t.n))) {
        hits.push([idx, idx + raw.length]);
      }
    }

    // Merge adjacent hits separated only by spaces or simple punctuation
    const runs: Array<[number, number, number]> = [];
    let cur: [number, number, number] | null = null;
    for (const r of hits) {
      if (cur && /^[\s,\-–]*$/.test(text.slice(cur[1], r[0]))) {
        cur[1] = r[1];
        cur[2] += 1;
      } else {
        cur = [r[0], r[1], 1];
        runs.push(cur);
      }
    }
    const multi = runs.filter((r) => r[2] > 1);
    tokenRanges = (multi.length ? multi : runs).map((r) => [r[0], r[1]]);
  }

  const all = [...phraseRanges, ...tokenRanges].sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  if (!all.length) return [];

  // Merge overlapping or directly adjacent ranges
  const merged: Array<[number, number]> = [all[0]];
  for (let i = 1; i < all.length; i++) {
    const prev = merged[merged.length - 1];
    const next = all[i];
    if (next[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], next[1]);
    } else {
      merged.push([next[0], next[1]]);
    }
  }
  return merged;
}

export function highlightSegments(
  text: string,
  queryTokens: string[],
  fullPhrase?: string
): Array<{ text: string; hit: boolean }> {
  const ranges = findHighlightRanges(text, queryTokens, fullPhrase);
  if (!ranges.length) return [{ text, hit: false }];

  const parts: Array<{ text: string; hit: boolean }> = [];
  let pos = 0;
  for (const [start, end] of ranges) {
    if (end <= pos) continue;
    const s = Math.max(start, pos);
    if (s > pos) parts.push({ text: text.slice(pos, s), hit: false });
    parts.push({ text: text.slice(s, end), hit: true });
    pos = end;
  }
  if (pos < text.length) parts.push({ text: text.slice(pos), hit: false });
  return parts;
}

export function makeId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} ngày trước`;
  return new Date(timestamp).toLocaleDateString('vi-VN');
}
