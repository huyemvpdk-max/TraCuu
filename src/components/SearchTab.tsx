'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  AppSettings,
  Chunk,
  Collection,
  LookupResult,
} from '@/types';
import {
  answerWithGemini,
  expandKeywordsWithGemini,
  readQuestionImageWithGemini,
} from '@/lib/gemini';
import { isHeicFile, prepareImageBlob, recognizeImageOffline } from '@/lib/parsers';
import { parseQuestion, scoreQuizOptions, searchChunks } from '@/lib/search';
import { highlightSegments, rawTokens } from '@/lib/vietnamese';
import EvidenceSnapshot from './EvidenceSnapshot';

interface SearchTabProps {
  collections: Collection[];
  chunks: Chunk[];
  selectedCollectionId: string;
  onSelectCollection: (id: string) => void;
  settings: AppSettings;
  query: string;
  onQueryChange: (q: string) => void;
  autoRunTick: number;
  onRecordHistory: (result: LookupResult, collectionId: string) => string;
  onToggleBookmarkById: (historyId: string) => void;
  bookmarkedIds: Set<string>;
  onGoToDocs: () => void;
  onNotify: (msg: string) => void;
}

function HighlightedText({
  text,
  tokens,
  fullPhrase,
}: {
  text: string;
  tokens: string[];
  fullPhrase?: string;
}) {
  const segs = useMemo(() => highlightSegments(text, tokens, fullPhrase), [text, tokens, fullPhrase]);
  return (
    <>
      {segs.map((s, i) => (s.hit ? <mark key={i}>{s.text}</mark> : <React.Fragment key={i}>{s.text}</React.Fragment>))}
    </>
  );
}

export default function SearchTab({
  collections,
  chunks,
  selectedCollectionId,
  onSelectCollection,
  settings,
  query,
  onQueryChange,
  autoRunTick,
  onRecordHistory,
  onToggleBookmarkById,
  bookmarkedIds,
  onGoToDocs,
  onNotify,
}: SearchTabProps) {
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [result, setResult] = useState<LookupResult | null>(null);
  const [activeChunkIdx, setActiveChunkIdx] = useState(0);
  const [lastHistoryId, setLastHistoryId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [useAiToggle, setUseAiToggle] = useState(true);

  const hasGeminiKey = Boolean(settings.geminiApiKey.trim());
  const aiReady = hasGeminiKey && settings.useAiWhenAvailable && useAiToggle;

  const scopedChunks = useMemo(() => {
    if (selectedCollectionId === 'all') return chunks;
    return chunks.filter((c) => c.collectionId === selectedCollectionId);
  }, [chunks, selectedCollectionId]);

  const chunkIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    chunks.forEach((c, i) => map.set(c.id, i));
    return map;
  }, [chunks]);

  const executeLookup = async (rawInput?: string) => {
    const q = (rawInput ?? query).trim();
    if (!q) return;

    if (!scopedChunks.length) {
      onNotify('Chưa có tài liệu trong bộ đề đang chọn');
      setResult({
        mode: 'offline',
        kind: 'plain',
        query: q,
        stem: q,
        chunks: [],
        queryTokens: rawTokens(q),
        warning: 'Chưa có tài liệu nào trong bộ đề này. Hãy chuyển sang tab Tài liệu để nạp file hoặc chọn Tất cả.',
        timestamp: Date.now(),
      });
      return;
    }

    setLoading(true);
    setStatusMsg('');
    setActiveChunkIdx(0);

    const parsed = parseQuestion(q);
    const isQuiz = parsed.options.length >= 2;
    const baseTokens = rawTokens(parsed.stem);

    const runOffline = (warning?: string): LookupResult => {
      if (isQuiz) {
        const { scoredOptions, bestIndex, confidence, baseChunks } = scoreQuizOptions(
          parsed.stem,
          parsed.options,
          scopedChunks
        );
        if (!scoredOptions.length) {
          return {
            mode: 'offline',
            kind: 'quiz',
            query: q,
            stem: parsed.stem,
            chunks: [],
            queryTokens: baseTokens,
            warning: warning || 'Không tìm thấy căn cứ trong tài liệu cho câu hỏi này.',
            timestamp: Date.now(),
          };
        }
        const orderedChunks = [
          { chunk: scoredOptions[bestIndex].chunk, score: scoredOptions[bestIndex].score },
          ...baseChunks.filter((b) => b.chunk.id !== scoredOptions[bestIndex].chunk.id),
        ];
        return {
          mode: 'offline',
          kind: 'quiz',
          query: q,
          stem: parsed.stem,
          options: scoredOptions,
          selectedOptionIndex: bestIndex,
          chunks: orderedChunks,
          queryTokens: [...baseTokens, ...scoredOptions[bestIndex].tokens],
          warning:
            warning ||
            (confidence < 0.7 ? 'Độ khớp chưa cao — bạn nên kiểm tra lại trích dẫn nguồn bên dưới.' : undefined),
          timestamp: Date.now(),
        };
      }

      const found = searchChunks(q, scopedChunks, 6);
      return {
        mode: 'offline',
        kind: 'plain',
        query: q,
        stem: q,
        chunks: found,
        queryTokens: baseTokens,
        warning:
          warning || (!found.length ? 'Không tìm thấy nội dung khớp. Hãy thử từ khóa ngắn hơn.' : undefined),
        timestamp: Date.now(),
      };
    };

    try {
      let finalResult: LookupResult;

      if (aiReady) {
        setStatusMsg('Gemini AI đang hiểu ý câu hỏi và đối chiếu tài liệu…');
        const optionsText = isQuiz ? parsed.options.map((o) => `${o.key}. ${o.text}`).join('\n') : '';
        let expanded = '';

        if (searchChunks(parsed.stem, scopedChunks, 4).length < 4) {
          try {
            expanded = await expandKeywordsWithGemini(
              settings.geminiApiKey,
              settings.geminiModel,
              parsed.stem,
              optionsText
            );
          } catch {
            // proceed without expansion
          }
        }

        const scoreMap = new Map<Chunk, number>();
        for (const s of [`${parsed.stem} ${optionsText.replace(/\n/g, ' ')}`, parsed.stem, expanded]) {
          for (const r of searchChunks(s, scopedChunks, 8)) {
            scoreMap.set(r.chunk, (scoreMap.get(r.chunk) || 0) + r.score);
          }
        }
        const topChunks = [...scoreMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([chunk]) => chunk);

        if (!topChunks.length) {
          finalResult = runOffline();
        } else {
          const aiRes = await answerWithGemini(
            settings.geminiApiKey,
            settings.geminiModel,
            parsed.stem,
            parsed.options,
            topChunks
          );
          const cited = aiRes.sourceIndices.map((idx) => ({
            chunk: topChunks[idx - 1],
            score: 1,
          }));
          const bestOptIdx = isQuiz
            ? parsed.options.findIndex((o) => o.key === aiRes.choice.toUpperCase())
            : -1;

          finalResult = {
            mode: 'ai',
            kind: isQuiz ? 'quiz' : 'plain',
            query: q,
            stem: parsed.stem,
            options: isQuiz
              ? parsed.options.map((o) => ({
                  ...o,
                  score: o.key === aiRes.choice.toUpperCase() ? 1 : 0,
                  chunk: cited[0].chunk,
                  tokens: rawTokens(o.text),
                }))
              : undefined,
            selectedOptionIndex: bestOptIdx >= 0 ? bestOptIdx : undefined,
            aiResult: aiRes,
            chunks: cited,
            queryTokens: baseTokens,
            timestamp: Date.now(),
          };
        }
      } else {
        finalResult = runOffline();
      }

      setResult(finalResult);
      if (finalResult.chunks.length) {
        const hId = onRecordHistory(finalResult, selectedCollectionId);
        setLastHistoryId(hId);
      } else {
        setLastHistoryId(null);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Không gọi được Gemini AI';
      const fallback = runOffline(`${msg} — đã tự động chuyển sang tìm kiếm offline.`);
      setResult(fallback);
      if (fallback.chunks.length) {
        const hId = onRecordHistory(fallback, selectedCollectionId);
        setLastHistoryId(hId);
      }
    } finally {
      setLoading(false);
      setStatusMsg('');
    }
  };

  useEffect(() => {
    if (autoRunTick > 0 && query.trim()) {
      executeLookup(query);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRunTick]);

  const handleQuestionImage = async (file: File | Blob) => {
    setLoading(true);
    setStatusMsg('Đang xử lý ảnh câu hỏi…');
    try {
      const prepared = await prepareImageBlob(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const url = URL.createObjectURL(prepared);
      setPreviewUrl(url);

      let extractedText = '';
      if (hasGeminiKey && settings.useAiWhenAvailable) {
        setStatusMsg('Gemini AI đang đọc chữ từ ảnh câu hỏi…');
        const res = await readQuestionImageWithGemini(
          settings.geminiApiKey,
          settings.geminiModel,
          prepared
        );
        extractedText = [
          res.question,
          ...res.options.map((o) => `${o.key}. ${o.text}`),
        ]
          .filter(Boolean)
          .join('\n')
          .trim();
      } else {
        extractedText = await recognizeImageOffline(prepared, (m) => setStatusMsg(m));
      }

      if (!extractedText) {
        onNotify('Không nhận dạng được chữ trong ảnh. Hãy thử ảnh rõ nét hơn.');
        setLoading(false);
        setStatusMsg('');
        return;
      }

      onQueryChange(extractedText);
      await executeLookup(extractedText);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'Lỗi đọc ảnh câu hỏi');
      setLoading(false);
      setStatusMsg('');
    }
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const cd = e.clipboardData;
      if (!cd) return;
      const files = [...(cd.files || [])];
      const itemFiles = [...(cd.items || [])]
        .filter((it) => it.kind === 'file')
        .map((it) => it.getAsFile())
        .filter((f): f is File => Boolean(f));
      const img = [...files, ...itemFiles].find(
        (f) => f.type.startsWith('image/') || isHeicFile(f)
      );
      if (img) {
        e.preventDefault();
        handleQuestionImage(img);
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasGeminiKey, settings.geminiApiKey, settings.geminiModel, settings.useAiWhenAvailable, scopedChunks]);

  const handleReset = () => {
    onQueryChange('');
    setResult(null);
    setActiveChunkIdx(0);
    setLastHistoryId(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
  };

  const activeChunk = result?.chunks[activeChunkIdx]?.chunk;
  const activeGlobalIdx = activeChunk ? chunkIndexMap.get(activeChunk.id) ?? -1 : -1;
  const prevChunk = activeGlobalIdx > 0 ? chunks[activeGlobalIdx - 1] : undefined;
  const nextChunk = activeGlobalIdx >= 0 ? chunks[activeGlobalIdx + 1] : undefined;

  const isBookmarked = lastHistoryId ? bookmarkedIds.has(lastHistoryId) : false;

  const trySampleQuery = (sample: string) => {
    onQueryChange(sample);
    executeLookup(sample);
  };

  return (
    <div>
      {/* Collection filter chips */}
      <div className="chip-row" style={{ marginBottom: 12 }} role="tablist" aria-label="Lọc bộ đề">
        <button
          type="button"
          className={`chip ${selectedCollectionId === 'all' ? 'active' : ''}`}
          onClick={() => onSelectCollection('all')}
        >
          Tất cả ({chunks.length})
        </button>
        {collections.map((c) => {
          const count = chunks.filter((ch) => ch.collectionId === c.id).length;
          return (
            <button
              type="button"
              key={c.id}
              className={`chip ${selectedCollectionId === c.id ? 'active' : ''}`}
              onClick={() => onSelectCollection(c.id)}
            >
              <span className="dot" style={{ background: selectedCollectionId === c.id ? '#fff' : c.color }} />
              {c.name} ({count})
            </button>
          );
        })}
      </div>

      {/* Composer */}
      <div className="card">
        <label htmlFor="question-input" className="card-title">
          <Search size={17} />
          Nhập câu hỏi hoặc dán câu trắc nghiệm
        </label>
        <textarea
          id="question-input"
          className="textarea"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              executeLookup();
            }
          }}
          onDragOver={(e) => {
            if ([...e.dataTransfer.types].includes('Files')) e.preventDefault();
          }}
          onDrop={(e) => {
            const img = [...e.dataTransfer.files].find(
              (f) => f.type.startsWith('image/') || isHeicFile(f)
            );
            if (img) {
              e.preventDefault();
              handleQuestionImage(img);
            }
          }}
          placeholder={`Gõ từ khóa, câu hỏi, hoặc dán (Ctrl+V) ảnh câu hỏi…\nVí dụ trắc nghiệm:\nThủ đô của Việt Nam là?\nA. Huế   B. Hà Nội\nC. Đà Nẵng   D. Cần Thơ`}
        />

        {previewUrl && (
          <img src={previewUrl} alt="Ảnh câu hỏi vừa quét" className="img-preview" />
        )}

        <div className="search-actions">
          <div className="search-tools">
            <label className="btn btn-secondary btn-sm" title="Chụp ảnh câu hỏi bằng camera">
              <Camera size={15} />
              Chụp ảnh
              <input
                type="file"
                accept="image/*,.heic,.heif"
                capture="environment"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) handleQuestionImage(f);
                }}
              />
            </label>
            <label className="btn btn-secondary btn-sm" title="Chọn ảnh từ thư viện">
              <ImagePlus size={15} />
              Chọn ảnh
              <input
                type="file"
                accept="image/*,.heic,.heif"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) handleQuestionImage(f);
                }}
              />
            </label>
            {hasGeminiKey && (
              <label className="toggle-label">
                <input
                  type="checkbox"
                  checked={useAiToggle}
                  onChange={(e) => setUseAiToggle(e.target.checked)}
                />
                <Sparkles size={14} />
                Dùng Gemini AI
              </label>
            )}
          </div>

          <div className="search-tools">
            {(query || result) && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={handleReset}>
                <RotateCcw size={14} />
                Mới
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => executeLookup()}
              disabled={loading || !query.trim()}
            >
              {loading ? <Loader2 size={16} className="spin" /> : <Search size={16} />}
              Tìm đáp án
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="help-text" style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Loader2 size={14} className="spin" />
            {statusMsg}
          </div>
        )}

        {!result && !loading && (
          <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <div className="help-text" style={{ marginBottom: 8 }}>
              Thử nhanh câu hỏi mẫu:
            </div>
            <div className="chip-row">
              <button
                type="button"
                className="chip"
                onClick={() =>
                  trySampleQuery('Đỉnh núi nào cao nhất Việt Nam?\nA. Bà Đen\nB. Fansipan\nC. Langbiang\nD. Mẫu Sơn')
                }
              >
                Đỉnh núi cao nhất VN?
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => trySampleQuery('phím tắt bật bộ lọc nhanh Excel')}
              >
                Phím tắt bộ lọc Excel
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => trySampleQuery('Ngày Quốc khánh Việt Nam năm 1945')}
              >
                Ngày Quốc khánh 1945
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Results */}
      {result && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="answer-meta">
            <div className="search-tools">
              {result.mode === 'ai' ? (
                <span className="badge badge-primary">
                  <Sparkles size={12} /> Gemini AI
                </span>
              ) : (
                <span className="badge badge-neutral">
                  <Zap size={12} /> Tìm offline
                </span>
              )}
              {result.aiResult && (
                <span
                  className={`badge ${
                    result.aiResult.confidence === 'cao'
                      ? 'badge-success'
                      : result.aiResult.confidence === 'thấp'
                      ? 'badge-warning'
                      : 'badge-primary'
                  }`}
                >
                  Độ tin cậy: {result.aiResult.confidence}
                </span>
              )}
            </div>

            {lastHistoryId && (
              <button
                type="button"
                className={`btn btn-sm ${isBookmarked ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => onToggleBookmarkById(lastHistoryId)}
                style={isBookmarked ? { color: 'var(--warning-text)' } : undefined}
              >
                <Bookmark size={14} fill={isBookmarked ? 'currentColor' : 'none'} />
                {isBookmarked ? 'Đã lưu' : 'Đánh dấu'}
              </button>
            )}
          </div>

          {result.warning && (
            <div className={`answer-banner ${result.chunks.length ? 'warn' : 'error'}`}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{result.warning}</div>
              {!scopedChunks.length && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ marginTop: 8 }}
                  onClick={onGoToDocs}
                >
                  Mở tab Tài liệu
                </button>
              )}
            </div>
          )}

          {result.aiResult && (
            <div className={`answer-banner ${result.aiResult.found ? 'ai' : 'error'}`}>
              <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.5 }}>
                {result.aiResult.answer}
              </div>
              {result.aiResult.quote && (
                <div className="help-text" style={{ marginTop: 6, fontStyle: 'italic' }}>
                  Trích dẫn: “{result.aiResult.quote}”
                </div>
              )}
            </div>
          )}

          {/* MCQ Options */}
          {result.kind === 'quiz' && result.options && result.options.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontWeight: 700, fontSize: 15.5, marginBottom: 8 }}>{result.stem}</div>
              <div className="options-grid">
                {result.options.map((opt, idx) => {
                  const isCorrect = idx === result.selectedOptionIndex;
                  return (
                    <button
                      type="button"
                      key={opt.key + idx}
                      className={`option-card ${isCorrect ? 'correct' : ''}`}
                      onClick={() => {
                        const matchIdx = result.chunks.findIndex((c) => c.chunk.id === opt.chunk.id);
                        if (matchIdx >= 0) setActiveChunkIdx(matchIdx);
                      }}
                    >
                      <span className="option-key">{opt.key}</span>
                      <span style={{ flex: 1, fontSize: 14.5, fontWeight: 600 }}>
                        {opt.text}
                        {isCorrect && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              marginLeft: 8,
                              fontSize: 12,
                              color: 'var(--success-text)',
                              fontWeight: 700,
                            }}
                          >
                            <Check size={14} /> Gợi ý đúng
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Active Evidence Chunk */}
          {activeChunk && (
            <>
              <div className="answer-banner" style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 15, fontWeight: 500, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  <HighlightedText text={activeChunk.text} tokens={result.queryTokens} fullPhrase={result.stem} />
                </div>
                <div className="result-source">
                  <MapPin size={13} />
                  {activeChunk.fileName} › {activeChunk.loc}
                </div>
              </div>

              <details className="context-box">
                <summary>Xem ngữ cảnh xung quanh</summary>
                {prevChunk && prevChunk.fileId === activeChunk.fileId && (
                  <p className="context-para">
                    <strong>{prevChunk.loc}:</strong> {prevChunk.text}
                  </p>
                )}
                <p className="context-para main">
                  <strong>{activeChunk.loc}:</strong>{' '}
                  <HighlightedText text={activeChunk.text} tokens={result.queryTokens} fullPhrase={result.stem} />
                </p>
                {nextChunk && nextChunk.fileId === activeChunk.fileId && (
                  <p className="context-para">
                    <strong>{nextChunk.loc}:</strong> {nextChunk.text}
                  </p>
                )}
              </details>

              <EvidenceSnapshot
                chunk={activeChunk}
                prevChunk={prevChunk}
                nextChunk={nextChunk}
                queryTokens={result.queryTokens}
                fullPhrase={result.stem}
                onNotify={onNotify}
              />
            </>
          )}

          {/* Other matching chunks */}
          {result.chunks.length > 1 && (
            <div style={{ marginTop: 16 }}>
              <div className="card-title" style={{ fontSize: 14, marginBottom: 8 }}>
                Các vị trí liên quan khác ({result.chunks.length})
              </div>
              <div className="result-list">
                {result.chunks.map((r, i) => (
                  <button
                    type="button"
                    key={r.chunk.id}
                    className={`result-item ${i === activeChunkIdx ? 'active' : ''}`}
                    onClick={() => setActiveChunkIdx(i)}
                  >
                    <div style={{ fontSize: 13.5, lineHeight: 1.45 }}>
                      {r.chunk.text.slice(0, 140)}
                      {r.chunk.text.length > 140 ? '…' : ''}
                    </div>
                    <div className="result-source">
                      <MapPin size={12} />
                      {r.chunk.fileName} › {r.chunk.loc}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
