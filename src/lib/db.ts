import { AppSettings, Chunk, Collection, DocFile, HistoryItem } from '@/types';
import { getBuiltInData } from './sampleData';

const DB_NAME = 'tracuu_v2';
const DB_VERSION = 1;
const SETTINGS_KEY = 'tracuu_settings_v2';
const THEME_KEY = 'color-scheme';

const STORES = ['collections', 'files', 'chunks', 'blobs', 'history'] as const;
type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB không khả dụng'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name);
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

async function getAllEntries<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function putItem(storeName: StoreName, key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteItem(storeName: StoreName, key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getBlob(fileId: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const req = db.transaction('blobs', 'readonly').objectStore('blobs').get(fileId);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function putBlob(fileId: string, blob: Blob): Promise<void> {
  try {
    await putItem('blobs', fileId, blob);
  } catch {
    // Ignore quota errors gracefully; text chunks remain searchable
  }
}

export async function loadAllData(): Promise<{
  collections: Collection[];
  files: DocFile[];
  chunks: Chunk[];
  history: HistoryItem[];
}> {
  try {
    const [collections, files, chunks, history] = await Promise.all([
      getAllEntries<Collection>('collections'),
      getAllEntries<DocFile>('files'),
      getAllEntries<Chunk>('chunks'),
      getAllEntries<HistoryItem>('history'),
    ]);

    if (!collections.length && !files.length) {
      const seed = getBuiltInData();
      await seedBuiltInData(seed);
      return { ...seed, history: [] };
    }

    return {
      collections: collections.sort((a, b) => a.createdAt - b.createdAt),
      files: files.sort((a, b) => b.createdAt - a.createdAt),
      chunks: chunks.sort((a, b) => {
        if (a.fileId !== b.fileId) return a.fileId.localeCompare(b.fileId);
        return a.index - b.index;
      }),
      history: history.sort((a, b) => b.createdAt - a.createdAt),
    };
  } catch {
    const seed = getBuiltInData();
    return { ...seed, history: [] };
  }
}

async function seedBuiltInData(seed: ReturnType<typeof getBuiltInData>): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['collections', 'files', 'chunks'], 'readwrite');
    for (const c of seed.collections) tx.objectStore('collections').put(c, c.id);
    for (const f of seed.files) tx.objectStore('files').put(f, f.id);
    for (const ch of seed.chunks) tx.objectStore('chunks').put(ch, ch.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function resetToBuiltIn(): Promise<ReturnType<typeof getBuiltInData>> {
  const seed = getBuiltInData();
  await seedBuiltInData(seed);
  return seed;
}

export async function saveCollection(collection: Collection): Promise<void> {
  await putItem('collections', collection.id, collection);
}

export async function deleteCollectionCascade(
  collectionId: string,
  files: DocFile[],
  chunks: Chunk[]
): Promise<void> {
  const db = await openDb();
  const targetFiles = files.filter((f) => f.collectionId === collectionId);
  const targetChunks = chunks.filter((c) => c.collectionId === collectionId);

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['collections', 'files', 'chunks', 'blobs'], 'readwrite');
    tx.objectStore('collections').delete(collectionId);
    for (const f of targetFiles) {
      tx.objectStore('files').delete(f.id);
      tx.objectStore('blobs').delete(f.id);
    }
    for (const c of targetChunks) {
      tx.objectStore('chunks').delete(c.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveFileWithChunks(
  file: DocFile,
  chunks: Chunk[],
  blob?: Blob
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['files', 'chunks'], 'readwrite');
    tx.objectStore('files').put(file, file.id);
    for (const c of chunks) tx.objectStore('chunks').put(c, c.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  if (blob) {
    await putBlob(file.id, blob);
  }
}

export async function deleteFileCascade(fileId: string, chunks: Chunk[]): Promise<void> {
  const db = await openDb();
  const targetChunks = chunks.filter((c) => c.fileId === fileId);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['files', 'chunks', 'blobs'], 'readwrite');
    tx.objectStore('files').delete(fileId);
    tx.objectStore('blobs').delete(fileId);
    for (const c of targetChunks) tx.objectStore('chunks').delete(c.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveHistoryItem(item: HistoryItem): Promise<void> {
  await putItem('history', item.id, item);
}

export async function deleteHistoryItem(id: string): Promise<void> {
  await deleteItem('history', id);
}

export async function clearHistoryStore(keepBookmarked = true, current: HistoryItem[] = []): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('history', 'readwrite');
    const store = tx.objectStore('history');
    if (!keepBookmarked) {
      store.clear();
    } else {
      for (const item of current) {
        if (!item.bookmarked) store.delete(item.id);
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllUserData(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([...STORES], 'readwrite');
    for (const s of STORES) tx.objectStore(s).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const VALID_GEMINI_MODELS = new Set([
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
]);

const LEGACY_GEMINI_MODEL_MAP: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.8-flash',
};

export const DEFAULT_SETTINGS: AppSettings = {
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  useAiWhenAvailable: true,
  theme: 'system',
};

export function loadSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const rawModel = parsed.geminiModel || DEFAULT_SETTINGS.geminiModel;
    const mappedModel = LEGACY_GEMINI_MODEL_MAP[rawModel] || rawModel;
    const geminiModel = VALID_GEMINI_MODELS.has(mappedModel)
      ? mappedModel
      : DEFAULT_SETTINGS.geminiModel;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      geminiModel,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
  applyTheme(settings.theme);
}

export function applyTheme(theme: AppSettings['theme']): void {
  if (typeof document === 'undefined') return;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (theme === 'system') {
    if (meta) meta.content = 'light dark';
    try {
      localStorage.removeItem(THEME_KEY);
    } catch {
      // ignore
    }
  } else {
    if (meta) meta.content = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }
}
