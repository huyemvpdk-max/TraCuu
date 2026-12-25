'use client';

import React, { useRef, useState } from 'react';
import {
  Database,
  Eye,
  EyeOff,
  Monitor,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import { AppSettings, ThemePreference } from '@/types';

interface SettingsTabProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  stats: { collections: number; files: number; chunks: number; history: number };
  onResetBuiltIn: () => Promise<void>;
  onClearAll: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export default function SettingsTab({
  settings,
  onUpdateSettings,
  stats,
  onResetBuiltIn,
  onClearAll,
  onNotify,
}: SettingsTabProps) {
  const [showKey, setShowKey] = useState(false);
  const [keyDraft, setKeyDraft] = useState(settings.geminiApiKey);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({ ...settings, geminiApiKey: keyDraft.trim() });
    onNotify(keyDraft.trim() ? 'Đã lưu Gemini API key trên trình duyệt' : 'Đã xóa Gemini API key');
  };

  const setTheme = (theme: ThemePreference) => {
    onUpdateSettings({ ...settings, theme });
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h1 className="page-title">Cài đặt</h1>
          <p className="page-desc">
            Tùy chỉnh giao diện, kết nối Gemini AI tùy chọn và quản lý dữ liệu lưu trên máy.
          </p>
        </div>
      </div>

      {/* Appearance */}
      <div className="card">
        <div className="card-title">Giao diện</div>
        <div className="segmented" role="group" aria-label="Chế độ màu">
          <button
            type="button"
            className={settings.theme === 'system' ? 'active' : ''}
            onClick={() => setTheme('system')}
          >
            <Monitor size={15} />
            Hệ thống
          </button>
          <button
            type="button"
            className={settings.theme === 'light' ? 'active' : ''}
            onClick={() => setTheme('light')}
          >
            <Sun size={15} />
            Sáng
          </button>
          <button
            type="button"
            className={settings.theme === 'dark' ? 'active' : ''}
            onClick={() => setTheme('dark')}
          >
            <Moon size={15} />
            Tối
          </button>
        </div>
      </div>

      {/* Gemini API */}
      <div className="card">
        <div className="card-title">
          <Sparkles size={17} />
          Gemini AI (Tùy chọn)
        </div>
        <p className="help-text" style={{ marginBottom: 12 }}>
          Khi nhập Gemini API key, ứng dụng sẽ dùng AI để hiểu ý câu hỏi và đọc ảnh câu hỏi chính xác cao.
          Key chỉ được lưu cục bộ trong <code>localStorage</code> trên trình duyệt của bạn. Khi bỏ trống, app vẫn tìm kiếm từ khóa và OCR offline bình thường.
        </p>

        <form onSubmit={handleSaveKey}>
          <div className="form-group">
            <label htmlFor="gemini-key" className="form-label">
              Gemini API Key
            </label>
            <div className="form-row">
              <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
                <input
                  id="gemini-key"
                  type={showKey ? 'text' : 'password'}
                  className="input"
                  style={{ paddingRight: 40 }}
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="AIza..."
                  autoComplete="off"
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  style={{ position: 'absolute', right: 3, top: 3 }}
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? 'Ẩn key' : 'Hiện key'}
                >
                  {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <button type="submit" className="btn btn-primary">
                Lưu key
              </button>
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="gemini-model" className="form-label">
              Model Gemini
            </label>
            <select
              id="gemini-model"
              className="select"
              value={settings.geminiModel}
              onChange={(e) => onUpdateSettings({ ...settings, geminiModel: e.target.value })}
            >
              <option value="gemini-3.5-flash-lite">
                gemini-3.5-flash-lite (Khuyên dùng · Nhanh nhất, đọc ảnh &amp; PDF)
              </option>
              <option value="gemini-3.1-flash-lite">
                gemini-3.1-flash-lite (Rút gọn · Chi phí thấp)
              </option>
              <option value="gemini-3.8-flash">
                gemini-3.8-flash (Cân bằng · Thay cho 2.5 Pro)
              </option>
              <option value="gemini-4-hydrogen">
                gemini-4-hydrogen (Gemini 4 · Suy luận phức tạp)
              </option>
            </select>
          </div>

          <label className="toggle-label">
            <input
              type="checkbox"
              checked={settings.useAiWhenAvailable}
              onChange={(e) =>
                onUpdateSettings({ ...settings, useAiWhenAvailable: e.target.checked })
              }
            />
            Tự động ưu tiên AI khi đã cấu hình API key
          </label>
        </form>
      </div>

      {/* Data */}
      <div className="card">
        <div className="card-title">
          <Database size={17} />
          Dữ liệu lưu trên thiết bị
        </div>
        <div className="stats-grid">
          <div className="stat-box">
            <div className="stat-val">{stats.collections}</div>
            <div className="stat-lbl">Bộ đề</div>
          </div>
          <div className="stat-box">
            <div className="stat-val">{stats.files}</div>
            <div className="stat-lbl">Tài liệu</div>
          </div>
          <div className="stat-box">
            <div className="stat-val">{stats.chunks}</div>
            <div className="stat-lbl">Đoạn nội dung</div>
          </div>
        </div>

        <div className="search-tools">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={async () => {
              await onResetBuiltIn();
              onNotify('Đã khôi phục 2 bộ đề mẫu tích hợp sẵn');
            }}
          >
            <RotateCcw size={14} />
            Khôi phục dữ liệu mẫu
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => dialogRef.current?.showModal()}
          >
            <Trash2 size={14} />
            Xóa toàn bộ dữ liệu
          </button>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        className="app-dialog"
        aria-labelledby="clear-all-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <h2 id="clear-all-title">Xóa toàn bộ dữ liệu?</h2>
        <p>
          Tất cả bộ đề, tài liệu đã tải lên, file PDF đệm và lịch sử tra cứu trên thiết bị này sẽ bị xóa vĩnh viễn.
        </p>
        <form method="dialog" className="dialog-actions">
          <button type="submit" className="btn btn-secondary" value="cancel" autoFocus>
            Hủy
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={async () => {
              await onClearAll();
              dialogRef.current?.close();
              onNotify('Đã xóa toàn bộ dữ liệu trên thiết bị');
            }}
          >
            Xóa hết
          </button>
        </form>
      </dialog>
    </div>
  );
}
