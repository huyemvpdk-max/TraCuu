'use client';

import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Globe,
  Link2,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { Collection, DocFile } from '@/types';
import { importFromUrl, parseUploadedFile } from '@/lib/parsers';
import { formatBytes, makeId } from '@/lib/vietnamese';

const COLLECTION_COLORS = ['#2563eb', '#059669', '#d97706', '#dc2626', '#0891b2', '#4f46e5'];

interface DocsTabProps {
  collections: Collection[];
  files: DocFile[];
  onAddCollection: (col: Collection) => Promise<void>;
  onDeleteCollection: (colId: string) => Promise<void>;
  onAddFile: (file: DocFile, chunks: import('@/types').Chunk[], blob?: Blob) => Promise<void>;
  onDeleteFile: (fileId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export default function DocsTab({
  collections,
  files,
  onAddCollection,
  onDeleteCollection,
  onAddFile,
  onDeleteFile,
  onNotify,
}: DocsTabProps) {
  const [targetCollectionId, setTargetCollectionId] = useState<string>(collections[0]?.id || '');
  const [newColName, setNewColName] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [urlName, setUrlName] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [busyMsg, setBusyMsg] = useState('');
  const [confirmState, setConfirmState] = useState<{
    type: 'file' | 'collection';
    id: string;
    label: string;
  } | null>(null);

  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const effectiveTargetId = collections.some((c) => c.id === targetCollectionId)
    ? targetCollectionId
    : collections[0]?.id || '';

  const openConfirm = (state: { type: 'file' | 'collection'; id: string; label: string }) => {
    setConfirmState(state);
    dialogRef.current?.showModal();
  };

  const handleConfirmDelete = async () => {
    if (!confirmState) return;
    if (confirmState.type === 'file') {
      await onDeleteFile(confirmState.id);
      onNotify(`Đã xóa file "${confirmState.label}"`);
    } else {
      await onDeleteCollection(confirmState.id);
      onNotify(`Đã xóa bộ đề "${confirmState.label}"`);
    }
    setConfirmState(null);
    dialogRef.current?.close();
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newColName.trim();
    if (!name) return;
    const col: Collection = {
      id: makeId('col'),
      name,
      color: COLLECTION_COLORS[collections.length % COLLECTION_COLORS.length],
      createdAt: Date.now(),
    };
    await onAddCollection(col);
    setTargetCollectionId(col.id);
    setNewColName('');
    onNotify(`Đã tạo bộ đề "${name}"`);
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const arr = [...fileList];
    if (!arr.length) return;
    if (!effectiveTargetId) {
      onNotify('Hãy tạo ít nhất một bộ đề trước khi nạp file');
      return;
    }

    let okCount = 0;
    for (const f of arr) {
      try {
        setBusyMsg(`Đang xử lý ${f.name}…`);
        const parsed = await parseUploadedFile(f, effectiveTargetId, (m) => setBusyMsg(m));
        await onAddFile(parsed.docFile, parsed.chunks, parsed.blob);
        okCount += 1;
        if (!parsed.chunks.length) {
          onNotify(`⚠️ ${f.name}: không đọc được chữ (có thể là PDF scan).`);
        }
      } catch (e) {
        onNotify(`❌ ${f.name}: ${e instanceof Error ? e.message : 'Lỗi đọc file'}`);
      }
    }
    setBusyMsg('');
    if (okCount > 0) {
      onNotify(`Đã nạp thành công ${okCount} file`);
    }
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    if (!effectiveTargetId) {
      onNotify('Hãy tạo ít nhất một bộ đề trước khi tải link');
      return;
    }
    try {
      setBusyMsg('Đang tải dữ liệu từ link…');
      const imported = await importFromUrl(urlInput, effectiveTargetId, urlName, (m) =>
        setBusyMsg(m)
      );
      await onAddFile(imported.docFile, imported.chunks);
      setUrlInput('');
      setUrlName('');
      onNotify(`Đã tải "${imported.docFile.name}" (${imported.chunks.length} đoạn)`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không tải được dữ liệu từ link');
    } finally {
      setBusyMsg('');
    }
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h1 className="page-title">Tài liệu & Bộ đề</h1>
          <p className="page-desc">
            Quản lý nhiều bộ đề, nạp file hỗn hợp từ máy hoặc tải trực tiếp từ Google Sheets / URL công khai.
          </p>
        </div>
      </div>

      {/* Create & manage collections */}
      <div className="card">
        <div className="card-title">
          <FolderPlus size={17} />
          Bộ đề / Môn học ({collections.length})
        </div>
        <form className="form-row" onSubmit={handleCreateCollection} style={{ marginBottom: 12 }}>
          <input
            type="text"
            className="input"
            style={{ flex: 1, minWidth: 180 }}
            value={newColName}
            onChange={(e) => setNewColName(e.target.value)}
            placeholder="Tên bộ đề mới (VD: Pháp luật, Tiếng Anh B1…)"
          />
          <button type="submit" className="btn btn-primary" disabled={!newColName.trim()}>
            <Plus size={16} />
            Tạo bộ đề
          </button>
        </form>

        <div className="chip-row" style={{ flexWrap: 'wrap', overflow: 'visible' }}>
          {collections.map((c) => {
            const fileCount = files.filter((f) => f.collectionId === c.id).length;
            return (
              <div
                key={c.id}
                className="chip"
                style={{ cursor: 'default', paddingRight: 6 }}
              >
                <span className="dot" style={{ background: c.color }} />
                <span>
                  {c.name} · {fileCount} file
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  style={{ width: 24, minHeight: 24, borderRadius: 99 }}
                  aria-label={`Xóa bộ đề ${c.name}`}
                  onClick={() => openConfirm({ type: 'collection', id: c.id, label: c.name })}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Upload files */}
      <div className="card">
        <div className="section-header" style={{ marginBottom: 10 }}>
          <div className="card-title" style={{ margin: 0 }}>
            <Upload size={17} />
            Nạp tài liệu từ máy
          </div>
          {collections.length > 0 && (
            <select
              className="select"
              style={{ width: 'auto', minWidth: 170, padding: '6px 10px', fontSize: 13.5 }}
              value={effectiveTargetId}
              onChange={(e) => setTargetCollectionId(e.target.value)}
              aria-label="Chọn bộ đề nhận file"
            >
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  Vào: {c.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <label
          className={`dropzone ${dragActive ? 'active' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            handleFiles(e.dataTransfer.files);
          }}
        >
          <input
            type="file"
            multiple
            hidden
            accept=".pdf,.docx,.xlsx,.xls,.csv,.pptx,.txt,.md,.json,image/*,.heic,.heif"
            onChange={(e) => {
              if (e.target.files) handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <Upload size={26} />
          <div style={{ fontWeight: 700 }}>Chạm để chọn file hoặc kéo thả vào đây</div>
          <div className="help-text">
            PDF · Word (.docx) · Excel/CSV · PowerPoint (.pptx) · TXT/MD/JSON · Ảnh (OCR tiếng Việt)
          </div>
        </label>

        {busyMsg && (
          <div className="help-text" style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Loader2 size={14} className="spin" />
            {busyMsg}
          </div>
        )}
      </div>

      {/* Import from Google Sheets / URL */}
      <div className="card">
        <div className="card-title">
          <Link2 size={17} />
          Tải từ Google Sheets hoặc Link công khai
        </div>
        <form onSubmit={handleImportUrl} className="form-group" style={{ marginBottom: 0 }}>
          <input
            type="url"
            className="input"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Dán link Google Sheets (chia sẻ xem) hoặc link file .csv / .txt / .md / .json…"
          />
          <div className="form-row">
            <input
              type="text"
              className="input"
              style={{ flex: 1, minWidth: 160 }}
              value={urlName}
              onChange={(e) => setUrlName(e.target.value)}
              placeholder="Tên gợi nhớ (tùy chọn)"
            />
            <button
              type="submit"
              className="btn btn-secondary"
              disabled={!urlInput.trim() || Boolean(busyMsg)}
            >
              <Globe size={15} />
              Tải về bộ đề
            </button>
          </div>
          <p className="help-text">
            Với Google Sheets, chỉ cần bật quyền &ldquo;Bất kỳ ai có đường liên kết đều xem được&rdquo; — app sẽ tự chuyển sang CSV để nạp từng dòng.
          </p>
        </form>
      </div>

      {/* File List */}
      <div className="card">
        <div className="card-title">
          <FileText size={17} />
          Danh sách tài liệu đã lưu ({files.length})
        </div>

        {!files.length ? (
          <div className="empty-state">
            <FileText size={32} />
            <p>Chưa có file nào. Hãy nạp file PDF, Word, Excel hoặc tải từ Google Sheets ở trên.</p>
          </div>
        ) : (
          <div className="item-list">
            {files.map((f) => {
              const col = collections.find((c) => c.id === f.collectionId);
              const isSheet = ['xlsx', 'xls', 'csv'].includes(f.ext) || f.sourceType === 'gsheets';
              return (
                <div key={f.id} className="item-row">
                  <div className="item-row-main">
                    <div className="item-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {isSheet ? (
                        <FileSpreadsheet size={15} color="var(--success)" />
                      ) : (
                        <FileText size={15} color="var(--primary)" />
                      )}
                      <span>{f.name}</span>
                    </div>
                    <div className="item-row-meta">
                      {col && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <span className="dot" style={{ background: col.color }} />
                          {col.name}
                        </span>
                      )}
                      <span>{f.chunkCount} đoạn</span>
                      {f.sizeBytes ? <span>{formatBytes(f.sizeBytes)}</span> : null}
                      {f.sourceType === 'builtin' && <span className="badge badge-neutral">Mẫu</span>}
                      {f.sourceType === 'gsheets' && <span className="badge badge-success">Google Sheets</span>}
                      {f.sourceType === 'url' && <span className="badge badge-primary">Link</span>}
                    </div>
                  </div>
                  <div className="item-row-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      aria-label={`Xóa file ${f.name}`}
                      onClick={() => openConfirm({ type: 'file', id: f.id, label: f.name })}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Native confirmation modal */}
      <dialog
        ref={dialogRef}
        className="app-dialog"
        aria-labelledby="confirm-delete-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <h2 id="confirm-delete-title">
          {confirmState?.type === 'collection' ? 'Xóa bộ đề?' : 'Xóa tài liệu?'}
        </h2>
        <p>
          {confirmState?.type === 'collection'
            ? `Toàn bộ file và nội dung bên trong "${confirmState.label}" sẽ bị xóa khỏi thiết bị.`
            : `File "${confirmState?.label}" và các đoạn nội dung đã tách sẽ bị xóa khỏi thiết bị.`}
        </p>
        <form method="dialog" className="dialog-actions">
          <button type="submit" className="btn btn-secondary" value="cancel" autoFocus>
            Hủy
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleConfirmDelete}
          >
            Xóa
          </button>
        </form>
      </dialog>
    </div>
  );
}
