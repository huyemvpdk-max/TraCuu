export interface Collection {
  id: string;
  name: string;
  description?: string;
  color: string;
  isBuiltIn?: boolean;
  createdAt: number;
}

export interface DocFile {
  id: string;
  collectionId: string;
  name: string;
  ext: string;
  sourceType: 'upload' | 'url' | 'gsheets' | 'builtin';
  sourceUrl?: string;
  chunkCount: number;
  sizeBytes?: number;
  hasBlob: boolean;
  createdAt: number;
}

export interface Chunk {
  id: string;
  collectionId: string;
  fileId: string;
  fileName: string;
  loc: string;
  text: string;
  /** Pre-normalized text (lowercase, no Vietnamese diacritics) */
  norm: string;
  index: number;
}

export interface QuizOption {
  key: string;
  text: string;
}

export interface ParsedQuestion {
  stem: string;
  options: QuizOption[];
  raw: string;
}

export interface ScoredChunk {
  chunk: Chunk;
  score: number;
}

export interface ScoredOption extends QuizOption {
  score: number;
  chunk: Chunk;
  tokens: string[];
}

export interface AiAnswerResult {
  answer: string;
  choice: string;
  sourceIndices: number[];
  quote: string;
  confidence: 'cao' | 'trung bình' | 'thấp';
  found: boolean;
}

export interface LookupResult {
  mode: 'ai' | 'offline';
  kind: 'plain' | 'quiz';
  query: string;
  stem: string;
  options?: ScoredOption[];
  selectedOptionIndex?: number;
  aiResult?: AiAnswerResult;
  chunks: ScoredChunk[];
  queryTokens: string[];
  warning?: string;
  timestamp: number;
}

export interface HistoryItem {
  id: string;
  query: string;
  snippet: string;
  answer?: string;
  choice?: string;
  sourceLabel: string;
  collectionId: string; // 'all' or specific id
  mode: 'ai' | 'offline';
  kind: 'plain' | 'quiz';
  bookmarked: boolean;
  createdAt: number;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface AppSettings {
  geminiApiKey: string;
  geminiModel: string;
  useAiWhenAvailable: boolean;
  theme: ThemePreference;
}

export interface GeneratedQuizQuestion {
  id: string;
  stem: string;
  options: QuizOption[];
  correctKey: string;
  explanation: string;
  sourceLabel: string;
  chunkId: string;
  collectionId: string;
}

export type TabId = 'search' | 'docs' | 'history' | 'quiz' | 'settings';
