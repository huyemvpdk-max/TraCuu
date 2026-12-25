'use client';

import React, { useMemo, useState } from 'react';
import { Bookmark, Clock, RotateCw, Search, Trash2 } from 'lucide-react';
import { HistoryItem } from '@/types';
import { formatRelativeTime } from '@/lib/vietnamese';

interface HistoryTabProps {
  items: HistoryItem[];
  onRunQuery: (item: HistoryItem) => void;
  onToggleBookmark: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onClearUnbookmarked: () => void;
}

export default function HistoryTab({
  items,
  onRunQuery,
  onToggleBookmark,
  onDeleteItem,
  onClearUnbookmarked,
}: HistoryTabProps) {
  const [filter, setFilter] = useState<'all' | 'bookmarked'>('all');
  const [keyword, setKeyword] = useState('');

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'bookmarked' && !item.bookmarked) return false;
      if (kw) {
        return (
          item.query.toLowerCase().includes(kw) ||
          item.snippet.toLowerCase().includes(kw) ||
          item.sourceLabel.toLowerCase().includes(kw)
        );
      }
      return true;
    });
  }, [items, filter, keyword]);

  const bookmarkCount = items.filter((x) => x.bookmarked).length;

  return (
    <div>
      <div className="section-header">
        <div>
          <h1 className="page-title">Lịch sử & Đánh dấu</h1>
          <p className="page-desc">
            Xem lại các câu đã tra cứu hoặc truy cập nhanh những đáp án bạn đã đánh dấu.
          </p>
        </div>
        {items.some((x) => !x.bookmarked) && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClearUnbookmarked}>
            <Trash2 size={14} />
            Xóa lịch sử (giữ đã lưu)
          </button>
        )}
      </div>

      <div className="card">
        <div className="form-row" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`chip ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              <Clock size={13} />
              Tất cả ({items.length})
            </button>
            <button
              type="button"
              className={`chip ${filter === 'bookmarked' ? 'active' : ''}`}
              onClick={() => setFilter('bookmarked')}
            >
              <Bookmark size={13} />
              Đã đánh dấu ({bookmarkCount})
            </button>
          </div>
          <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
            <input
              type="search"
              className="input"
              style={{ paddingLeft: 34, paddingTop: 7, paddingBottom: 7, fontSize: 14 }}
              placeholder="Lọc trong lịch sử…"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
          </div>
        </div>

        {!filtered.length ? (
          <div className="empty-state">
            {filter === 'bookmarked' ? <Bookmark size={32} /> : <Clock size={32} />}
            <p>
              {filter === 'bookmarked'
                ? 'Bạn chưa đánh dấu đáp án nào. Bấm nút "Đánh dấu" ở kết quả tra cứu để lưu lại.'
                : 'Chưa có lịch sử tra cứu. Hãy thử tìm một câu hỏi ở tab Tra cứu.'}
            </p>
          </div>
        ) : (
          <div className="item-list">
            {filtered.map((item) => (
              <div key={item.id} className="item-row">
                <div
                  className="item-row-main"
                  style={{ cursor: 'pointer' }}
                  onClick={() => onRunQuery(item)}
                >
                  <div className="item-row-title">{item.query.split('\n')[0]}</div>
                  <div className="help-text" style={{ marginTop: 3 }}>
                    {item.choice ? `Gợi ý ${item.choice} · ` : ''}
                    {item.snippet.slice(0, 120)}
                    {item.snippet.length > 120 ? '…' : ''}
                  </div>
                  <div className="item-row-meta">
                    <span className={`badge ${item.mode === 'ai' ? 'badge-primary' : 'badge-neutral'}`}>
                      {item.mode === 'ai' ? 'AI' : 'Offline'}
                    </span>
                    <span>{item.sourceLabel}</span>
                    <span>· {formatRelativeTime(item.createdAt)}</span>
                  </div>
                </div>
                <div className="item-row-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label="Tra lại câu này"
                    onClick={() => onRunQuery(item)}
                  >
                    <RotateCw size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label={item.bookmarked ? 'Bỏ đánh dấu' : 'Đánh dấu'}
                    style={item.bookmarked ? { color: 'var(--warning)' } : undefined}
                    onClick={() => onToggleBookmark(item.id)}
                  >
                    <Bookmark size={15} fill={item.bookmarked ? 'currentColor' : 'none'} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label="Xóa mục lịch sử"
                    onClick={() => onDeleteItem(item.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
