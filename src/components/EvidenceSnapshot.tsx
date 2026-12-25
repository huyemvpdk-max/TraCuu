'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Download, FileUp, Image as ImageIcon, Loader2, Share2 } from 'lucide-react';
import { Chunk } from '@/types';
import { getBlob, putBlob } from '@/lib/db';
import {
  downloadCanvasPng,
  renderImageSnapshot,
  renderPdfSnapshot,
  renderTextSnapshot,
  shareCanvasPng,
} from '@/lib/snapshot';

interface EvidenceSnapshotProps {
  chunk: Chunk;
  prevChunk?: Chunk;
  nextChunk?: Chunk;
  queryTokens: string[];
  fullPhrase?: string;
  onNotify: (msg: string) => void;
}

export default function EvidenceSnapshot({
  chunk,
  prevChunk,
  nextChunk,
  queryTokens,
  fullPhrase,
  onNotify,
}: EvidenceSnapshotProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsPdfRelink, setNeedsPdfRelink] = useState(false);
  const [relinkTick, setRelinkTick] = useState(0);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function build() {
      setLoading(true);
      setError(null);
      setNeedsPdfRelink(false);

      try {
        const ext = chunk.fileName.toLowerCase().split('.').pop() || '';
        const blob = await getBlob(chunk.fileId);
        let canvas: HTMLCanvasElement;

        if (blob && ext === 'pdf') {
          canvas = await renderPdfSnapshot(blob, chunk, queryTokens, fullPhrase);
        } else if (blob && blob.type.startsWith('image/')) {
          canvas = await renderImageSnapshot(blob, chunk);
        } else {
          canvas = renderTextSnapshot(chunk, prevChunk, nextChunk, queryTokens, fullPhrase);
          if (!blob && ext === 'pdf') {
            setNeedsPdfRelink(true);
          }
        }

        if (cancelled) return;
        canvas.className = 'snapshot-canvas';
        canvasRef.current = canvas;
        if (containerRef.current) {
          containerRef.current.innerHTML = '';
          containerRef.current.appendChild(canvas);
        }
      } catch (e) {
        if (cancelled) return;
        try {
          const fallback = renderTextSnapshot(chunk, prevChunk, nextChunk, queryTokens, fullPhrase);
          fallback.className = 'snapshot-canvas';
          canvasRef.current = fallback;
          if (containerRef.current) {
            containerRef.current.innerHTML = '';
            containerRef.current.appendChild(fallback);
          }
          setError('Không vẽ được trang PDF gốc nên đang hiển thị thẻ văn bản.');
        } catch {
          setError(e instanceof Error ? e.message : 'Không tạo được hình ảnh vị trí nguồn.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    build();
    return () => {
      cancelled = true;
    };
  }, [chunk, prevChunk, nextChunk, queryTokens, fullPhrase, relinkTick]);

  const handleDownload = async () => {
    if (!canvasRef.current) return;
    await downloadCanvasPng(canvasRef.current, chunk);
    onNotify('Đã tải ảnh vị trí nguồn (PNG)');
  };

  const handleShare = async () => {
    if (!canvasRef.current) return;
    const shared = await shareCanvasPng(canvasRef.current, chunk);
    if (!shared) {
      await handleDownload();
    }
  };

  const handleRelinkPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await putBlob(chunk.fileId, file);
    setRelinkTick((n) => n + 1);
    onNotify('Đã liên kết file PDF gốc thành công');
  };

  return (
    <div className="snapshot-wrap">
      <div className="section-header" style={{ marginBottom: 10 }}>
        <div className="card-title" style={{ margin: 0, fontSize: 14 }}>
          <ImageIcon size={16} />
          Ảnh bằng chứng vị trí nguồn
        </div>
        <div className="search-tools">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleDownload}
            disabled={loading || !canvasRef.current}
          >
            <Download size={14} />
            Tải PNG
          </button>
          {canShare && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleShare}
              disabled={loading || !canvasRef.current}
            >
              <Share2 size={14} />
              Chia sẻ
            </button>
          )}
        </div>
      </div>

      {loading && (
        <div className="help-text" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 0' }}>
          <Loader2 size={15} className="spin" />
          Đang tạo hình ảnh vị trí tìm thấy…
        </div>
      )}

      {error && (
        <p className="help-text" style={{ color: 'var(--warning-text)', marginBottom: 8 }}>
          {error}
        </p>
      )}

      <div ref={containerRef} />

      {needsPdfRelink && (
        <div className="form-row" style={{ marginTop: 10 }}>
          <span className="help-text" style={{ flex: 1 }}>
            Chưa có file PDF gốc trong bộ nhớ đệm. Chọn lại file để xuất ảnh đúng trang PDF:
          </span>
          <label className="btn btn-secondary btn-sm">
            <FileUp size={14} />
            Chọn file PDF
            <input type="file" accept=".pdf" hidden onChange={handleRelinkPdf} />
          </label>
        </div>
      )}
    </div>
  );
}
