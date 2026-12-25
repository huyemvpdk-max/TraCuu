'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  GraduationCap,
  Search,
  Settings,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  AppSettings,
  Chunk,
  Collection,
  DocFile,
  HistoryItem,
  LookupResult,
  TabId,
} from '@/types';
import {
  applyTheme,
  clearAllUserData,
  clearHistoryStore,
  DEFAULT_SETTINGS,
  deleteCollectionCascade,
  deleteFileCascade,
  deleteHistoryItem,
  loadAllData,
  loadSettings,
  resetToBuiltIn,
  saveCollection,
  saveFileWithChunks,
  saveHistoryItem,
  saveSettings,
} from '@/lib/db';
import { makeId } from '@/lib/vietnamese';
import SearchTab from './SearchTab';
import DocsTab from './DocsTab';
import HistoryTab from './HistoryTab';
import QuizTab from './QuizTab';
import SettingsTab from './SettingsTab';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ size?: number }> }> = [
  { id: 'search', label: 'Tra cứu', icon: Search },
  { id: 'docs', label: 'Tài liệu', icon: BookOpen },
  { id: 'history', label: 'Lịch sử', icon: Clock },
  { id: 'quiz', label: 'Ôn tập', icon: GraduationCap },
  { id: 'settings', label: 'Cài đặt', icon: Settings },
];

export default function TraCuuApp() {
  const [tab, setTab] = useState<TabId>('search');
  const [ready, setReady] = useState(false);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [files, setFiles] = useState<DocFile[]>([]);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [selectedCollectionId, setSelectedCollectionId] = useState('all');
  const [query, setQuery] = useState('');
  const [autoRunTick, setAutoRunTick] = useState(0);
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 3200);
  }, []);

  useEffect(() => {
    const s = loadSettings();
    setSettings(s);
    applyTheme(s.theme);

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'color-scheme') {
        const nextTheme = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'system';
        setSettings((prev) => ({ ...prev, theme: nextTheme }));
      }
    };
    window.addEventListener('storage', onStorage);

    loadAllData()
      .then((data) => {
        setCollections(data.collections);
        setFiles(data.files);
        setChunks(data.chunks);
        setHistory(data.history);
      })
      .finally(() => setReady(true));

    return () => {
      window.removeEventListener('storage', onStorage);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const bookmarkedIds = useMemo(
    () => new Set(history.filter((h) => h.bookmarked).map((h) => h.id)),
    [history]
  );

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleAddCollection = async (col: Collection) => {
    await saveCollection(col);
    setCollections((prev) => [...prev, col]);
  };

  const handleDeleteCollection = async (colId: string) => {
    await deleteCollectionCascade(colId, files, chunks);
    setCollections((prev) => prev.filter((c) => c.id !== colId));
    setFiles((prev) => prev.filter((f) => f.collectionId !== colId));
    setChunks((prev) => prev.filter((ch) => ch.collectionId !== colId));
    if (selectedCollectionId === colId) setSelectedCollectionId('all');
  };

  const handleAddFile = async (file: DocFile, newChunks: Chunk[], blob?: Blob) => {
    await saveFileWithChunks(file, newChunks, blob);
    setFiles((prev) => [file, ...prev]);
    setChunks((prev) => [...prev, ...newChunks]);
  };

  const handleDeleteFile = async (fileId: string) => {
    await deleteFileCascade(fileId, chunks);
    setFiles((prev) => prev.filter((f) => f.id !== fileId));
    setChunks((prev) => prev.filter((ch) => ch.fileId !== fileId));
  };

  const handleRecordHistory = (result: LookupResult, colId: string): string => {
    const firstChunk = result.chunks[0]?.chunk;
    const chosenOpt =
      result.kind === 'quiz' &&
      result.options &&
      result.selectedOptionIndex !== undefined &&
      result.selectedOptionIndex >= 0
        ? result.options[result.selectedOptionIndex]
        : undefined;

    const item: HistoryItem = {
      id: makeId('hist'),
      query: result.query,
      snippet: result.aiResult?.answer || firstChunk?.text || '',
      answer: result.aiResult?.answer,
      choice: chosenOpt?.key || result.aiResult?.choice || undefined,
      sourceLabel: firstChunk ? `${firstChunk.fileName} › ${firstChunk.loc}` : 'Không rõ nguồn',
      collectionId: colId,
      mode: result.mode,
      kind: result.kind,
      bookmarked: false,
      createdAt: Date.now(),
    };

    setHistory((prev) => [item, ...prev].slice(0, 120));
    saveHistoryItem(item).catch(() => {});
    return item.id;
  };

  const handleToggleBookmark = (id: string) => {
    setHistory((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, bookmarked: !item.bookmarked };
        saveHistoryItem(updated).catch(() => {});
        notify(updated.bookmarked ? 'Đã đánh dấu đáp án' : 'Đã bỏ đánh dấu');
        return updated;
      })
    );
  };

  const handleDeleteHistory = (id: string) => {
    setHistory((prev) => prev.filter((x) => x.id !== id));
    deleteHistoryItem(id).catch(() => {});
  };

  const handleClearUnbookmarked = () => {
    const current = history;
    setHistory((prev) => prev.filter((x) => x.bookmarked));
    clearHistoryStore(true, current).catch(() => {});
    notify('Đã xóa lịch sử chưa đánh dấu');
  };

  const handleRunFromHistory = (item: HistoryItem) => {
    setSelectedCollectionId(
      item.collectionId === 'all' || collections.some((c) => c.id === item.collectionId)
        ? item.collectionId
        : 'all'
    );
    setQuery(item.query);
    setTab('search');
    setAutoRunTick((t) => t + 1);
  };

  const handleResetBuiltIn = async () => {
    const seed = await resetToBuiltIn();
    setCollections((prev) => {
      const map = new Map(prev.map((c) => [c.id, c]));
      for (const c of seed.collections) map.set(c.id, c);
      return [...map.values()].sort((a, b) => a.createdAt - b.createdAt);
    });
    setFiles((prev) => {
      const map = new Map(prev.map((f) => [f.id, f]));
      for (const f of seed.files) map.set(f.id, f);
      return [...map.values()].sort((a, b) => b.createdAt - a.createdAt);
    });
    setChunks((prev) => {
      const map = new Map(prev.map((ch) => [ch.id, ch]));
      for (const ch of seed.chunks) map.set(ch.id, ch);
      return [...map.values()];
    });
  };

  const handleClearAll = async () => {
    await clearAllUserData();
    setCollections([]);
    setFiles([]);
    setChunks([]);
    setHistory([]);
    setSelectedCollectionId('all');
  };

  const aiEnabled = Boolean(settings.geminiApiKey.trim()) && settings.useAiWhenAvailable;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="brand" onClick={() => setTab('search')}>
            <span className="brand-icon" aria-hidden="true">
              <Search size={19} strokeWidth={2.5} />
            </span>
            <span className="brand-text">
              <span className="brand-title">TraCứu</span>
              <span className="brand-sub">Tìm đáp án nhanh</span>
            </span>
          </button>

          <nav className="desktop-nav" aria-label="Điều hướng chính">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`nav-tab ${tab === id ? 'active' : ''}`}
                onClick={() => setTab(id)}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </nav>

          <div className="topbar-right">
            <button
              type="button"
              className={`mode-badge ${aiEnabled ? 'ai' : ''}`}
              onClick={() => setTab('settings')}
              title="Bấm để cấu hình Gemini AI"
            >
              {aiEnabled ? <Sparkles size={13} /> : <Zap size={13} />}
              {aiEnabled ? 'AI sẵn sàng' : 'Offline'}
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        {!ready ? (
          <div className="card">
            <div className="empty-state">
              <p>Đang tải kho tài liệu trên thiết bị…</p>
            </div>
          </div>
        ) : (
          <>
            {tab === 'search' && (
              <SearchTab
                collections={collections}
                chunks={chunks}
                selectedCollectionId={selectedCollectionId}
                onSelectCollection={setSelectedCollectionId}
                settings={settings}
                query={query}
                onQueryChange={setQuery}
                autoRunTick={autoRunTick}
                onRecordHistory={handleRecordHistory}
                onToggleBookmarkById={handleToggleBookmark}
                bookmarkedIds={bookmarkedIds}
                onGoToDocs={() => setTab('docs')}
                onNotify={notify}
              />
            )}
            {tab === 'docs' && (
              <DocsTab
                collections={collections}
                files={files}
                onAddCollection={handleAddCollection}
                onDeleteCollection={handleDeleteCollection}
                onAddFile={handleAddFile}
                onDeleteFile={handleDeleteFile}
                onNotify={notify}
              />
            )}
            {tab === 'history' && (
              <HistoryTab
                items={history}
                onRunQuery={handleRunFromHistory}
                onToggleBookmark={handleToggleBookmark}
                onDeleteItem={handleDeleteHistory}
                onClearUnbookmarked={handleClearUnbookmarked}
              />
            )}
            {tab === 'quiz' && (
              <QuizTab collections={collections} chunks={chunks} onNotify={notify} />
            )}
            {tab === 'settings' && (
              <SettingsTab
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                stats={{
                  collections: collections.length,
                  files: files.length,
                  chunks: chunks.length,
                  history: history.length,
                }}
                onResetBuiltIn={handleResetBuiltIn}
                onClearAll={handleClearAll}
                onNotify={notify}
              />
            )}
          </>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Điều hướng di động">
        <div className="bottom-nav-inner">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`bottom-tab ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              <Icon size={20} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
