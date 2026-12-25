import { Chunk, GeneratedQuizQuestion, ParsedQuestion, QuizOption, ScoredChunk, ScoredOption } from '@/types';
import { makeId, normalizeText, plainTokens, rawTokens } from './vietnamese';

const wordSetCache = new WeakMap<Chunk, { plain: Set<string>; exact: Set<string> }>();

function getWordSets(chunk: Chunk): { plain: Set<string>; exact: Set<string> } {
  let cached = wordSetCache.get(chunk);
  if (!cached) {
    const plain = new Set(chunk.norm.match(/[a-z0-9]+/g) || []);
    const exact = new Set(chunk.text.toLowerCase().normalize('NFC').match(/[\p{L}\p{N}]+/gu) || []);
    cached = { plain, exact };
    wordSetCache.set(chunk, cached);
  }
  return cached;
}

/**
 * Parses a question that may contain multiple-choice options A/B/C/D
 * either one per line or multiple on the same line.
 */
export function parseQuestion(raw: string): ParsedQuestion {
  const trimmed = raw.trim();
  const lines = trimmed.split(/\r?\n/);
  const opts: QuizOption[] = [];
  const stemLines: string[] = [];

  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!trimmedLine) continue;

    // Match single option per line: "A. text" / "A) text" / "A: text"
    const single = trimmedLine.match(/^([A-Da-d])\s*[\.\)\:]\s*(.+)$/);
    // Also detect inline options like "A. Huế   B. Hà Nội"
    const inlineMatches = [...trimmedLine.matchAll(/(?:^|\s)([A-Da-d])\s*[\.\)\:]\s+([^]*?)(?=(?:\s+[A-Da-d]\s*[\.\)\:]\s+)|$)/g)];

    if (inlineMatches.length >= 2) {
      const firstIndex = inlineMatches[0].index ?? 0;
      if (firstIndex > 0) {
        stemLines.push(trimmedLine.slice(0, firstIndex).trim());
      }
      for (const m of inlineMatches) {
        opts.push({ key: m[1].toUpperCase(), text: m[2].trim() });
      }
    } else if (single) {
      opts.push({ key: single[1].toUpperCase(), text: single[2].trim() });
    } else {
      stemLines.push(trimmedLine);
    }
  }

  return {
    stem: stemLines.join(' ').trim() || trimmed,
    options: opts,
    raw: trimmed,
  };
}

/**
 * TF-IDF inspired Vietnamese keyword search supporting exact diacritic boosts
 * and contiguous phrase bonuses.
 */
export function searchChunks(query: string, pool: Chunk[], limit = 6): ScoredChunk[] {
  const qTokens = rawTokens(query);
  if (!qTokens.length || !pool.length) return [];

  const qNormPhrase = normalizeText(query).trim();
  const nq = qTokens.map(normalizeText);

  const df = new Map<string, number>();
  for (const chunk of pool) {
    const { plain } = getWordSets(chunk);
    for (const w of plain) {
      df.set(w, (df.get(w) || 0) + 1);
    }
  }

  const N = pool.length;
  const idf = nq.map((w) => Math.log(1 + N / (1 + (df.get(w) || 0))));

  const scored: ScoredChunk[] = [];
  for (const chunk of pool) {
    const { plain, exact } = getWordSets(chunk);
    let score = 0;
    let hits = 0;

    qTokens.forEach((w, i) => {
      const hasPlain = plain.has(nq[i]);
      const hasDiacritic = nq[i] !== w;
      const hasExact = hasDiacritic && exact.has(w.normalize('NFC'));
      const weight = hasExact ? 1.35 : hasDiacritic ? (hasPlain ? 0.5 : 0) : hasPlain ? 1 : 0;
      if (weight > 0) {
        score += idf[i] * weight;
        hits += 1;
      }
    });

    if (hits > 0) {
      score *= 0.4 + 0.6 * (hits / qTokens.length);
      if (hits > 1 && qNormPhrase.length > 3 && chunk.norm.includes(qNormPhrase)) {
        score *= 2;
      }
      scored.push({ chunk, score });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Scores multiple-choice options offline against the top matching chunks.
 */
export function scoreQuizOptions(
  stem: string,
  options: QuizOption[],
  pool: Chunk[]
): { scoredOptions: ScoredOption[]; bestIndex: number; confidence: number; baseChunks: ScoredChunk[] } {
  let base = searchChunks(stem, pool, 6);
  if (!base.length) {
    base = searchChunks(options.map((o) => o.text).join(' '), pool, 6);
  }
  if (!base.length) {
    return { scoredOptions: [], bestIndex: -1, confidence: 0, baseChunks: [] };
  }

  const topScore = base[0].score || 1;
  const scoredOptions: ScoredOption[] = options.map((opt) => {
    const tokens = plainTokens(opt.text);
    const optNorm = normalizeText(opt.text).trim();
    let best = 0;
    let bestChunk = base[0].chunk;

    for (const r of base) {
      const cov = tokens.length
        ? tokens.filter((w) => r.chunk.norm.includes(w)).length / tokens.length
        : 0;
      const exactBonus = optNorm.length > 1 && r.chunk.norm.includes(optNorm) ? 0.6 : 0;
      const s = cov * 0.7 + exactBonus + (cov > 0 ? (r.score / topScore) * 0.3 : 0);
      if (s > best) {
        best = s;
        bestChunk = r.chunk;
      }
    }

    return { ...opt, score: best, chunk: bestChunk, tokens };
  });

  const maxVal = Math.max(...scoredOptions.map((o) => o.score));
  const bestIndex = scoredOptions.findIndex((o) => o.score === maxVal);

  return { scoredOptions, bestIndex, confidence: maxVal, baseChunks: base };
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Automatically builds interactive quiz questions from document chunks.
 * Supports:
 * 1. Explicit key-value rows (e.g., "Hàm: VLOOKUP | Công dụng: ...")
 * 2. Natural sentence cloze/blank questions for narrative study notes
 */
export function generateQuizQuestions(pool: Chunk[], count = 10): GeneratedQuizQuestion[] {
  const kvPairs: Array<{ label: string; key: string; value: string; chunk: Chunk }> = [];
  const sentenceItems: Array<{ stem: string; answer: string; chunk: Chunk }> = [];

  for (const chunk of pool) {
    const text = chunk.text.trim();
    if (text.length < 20) continue;

    // Case 1: Key-value table rows ("Col1: Val1 | Col2: Val2")
    if (text.includes('|') && text.includes(':')) {
      const parts = text
        .split('|')
        .map((p) => p.trim())
        .filter(Boolean);
      const parsed = parts
        .map((p) => {
          const idx = p.indexOf(':');
          if (idx <= 0 || idx > 28) return null;
          return { k: p.slice(0, idx).trim(), v: p.slice(idx + 1).trim() };
        })
        .filter((x): x is { k: string; v: string } => !!x && x.v.length >= 1 && x.v.length <= 160);

      if (parsed.length >= 2) {
        kvPairs.push({
          label: parsed[0].k,
          key: parsed[0].v,
          value: `${parsed[1].k}: ${parsed[1].v}`,
          chunk,
        });
        continue;
      }
    }

    // Case 2: Extract a clear date/number/proper-noun fact for cloze question
    const dateMatch = text.match(
      /ngày\s+\d{1,2}\s+tháng\s+\d{1,2}\s+năm\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{4}|\d[\d\.,]*\s*(?:km|m|%|tấn|năm|người)/i
    );
    if (dateMatch && dateMatch.index !== undefined) {
      const ans = dateMatch[0].trim();
      const firstSentence = text.split(/(?<=[.!?])\s+/)[0] || text;
      if (firstSentence.includes(ans) && firstSentence.length >= 25 && firstSentence.length <= 240) {
        sentenceItems.push({
          stem: firstSentence.replace(ans, '______'),
          answer: ans,
          chunk,
        });
        continue;
      }
    }

    // Case 3: "X là Y." pattern
    const laMatch = text.match(/^([^.,;!?]{4,60}?)\s+là\s+([^.,;!?]{2,45})[\.,;]?/);
    if (laMatch) {
      sentenceItems.push({
        stem: `${laMatch[1].trim()} là gì / ở đâu?`,
        answer: laMatch[2].trim(),
        chunk,
      });
    }
  }

  const questions: GeneratedQuizQuestion[] = [];
  const allKvKeys = [...new Set(kvPairs.map((x) => x.key))];
  const allAnswers = [...new Set(sentenceItems.map((x) => x.answer))];

  // Build from KV pairs first
  for (const item of shuffle(kvPairs)) {
    const distractors = shuffle(allKvKeys.filter((k) => k !== item.key)).slice(0, 3);
    if (distractors.length < 2) continue;
    const opts = shuffle([item.key, ...distractors]);
    const letters = ['A', 'B', 'C', 'D'];
    const options: QuizOption[] = opts.map((text, idx) => ({ key: letters[idx], text }));
    const correctKey = options.find((o) => o.text === item.key)?.key || 'A';

    questions.push({
      id: makeId('qz'),
      stem: `Nội dung sau mô tả ${item.label.toLowerCase()} nào?\n"${item.value}"`,
      options,
      correctKey,
      explanation: item.chunk.text,
      sourceLabel: `${item.chunk.fileName} › ${item.chunk.loc}`,
      chunkId: item.chunk.id,
      collectionId: item.chunk.collectionId,
    });
  }

  // Build from narrative facts
  for (const item of shuffle(sentenceItems)) {
    const distractors = shuffle(allAnswers.filter((a) => a !== item.answer)).slice(0, 3);
    if (distractors.length < 2) continue;
    const opts = shuffle([item.answer, ...distractors]);
    const letters = ['A', 'B', 'C', 'D'];
    const options: QuizOption[] = opts.map((text, idx) => ({ key: letters[idx], text }));
    const correctKey = options.find((o) => o.text === item.answer)?.key || 'A';

    questions.push({
      id: makeId('qz'),
      stem: item.stem,
      options,
      correctKey,
      explanation: item.chunk.text,
      sourceLabel: `${item.chunk.fileName} › ${item.chunk.loc}`,
      chunkId: item.chunk.id,
      collectionId: item.chunk.collectionId,
    });
  }

  return shuffle(questions).slice(0, count);
}
