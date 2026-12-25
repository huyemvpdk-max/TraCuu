'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  GraduationCap,
  MapPin,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import { Chunk, Collection, GeneratedQuizQuestion } from '@/types';
import { generateQuizQuestions } from '@/lib/search';

interface QuizTabProps {
  collections: Collection[];
  chunks: Chunk[];
  onNotify: (msg: string) => void;
}

export default function QuizTab({ collections, chunks, onNotify }: QuizTabProps) {
  const [collectionId, setCollectionId] = useState('all');
  const [count, setCount] = useState(5);
  const [questions, setQuestions] = useState<GeneratedQuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [finished, setFinished] = useState(false);

  const pool = useMemo(() => {
    if (collectionId === 'all') return chunks;
    return chunks.filter((c) => c.collectionId === collectionId);
  }, [chunks, collectionId]);

  const startQuiz = (customList?: GeneratedQuizQuestion[]) => {
    const list = customList || generateQuizQuestions(pool, count);
    if (!list.length) {
      onNotify('Bộ đề này chưa đủ dữ liệu dạng dòng/câu rõ ràng để tự sinh câu hỏi trắc nghiệm.');
      return;
    }
    setQuestions(list);
    setCurrentIdx(0);
    setAnswers({});
    setFinished(false);
  };

  const currentQ = questions[currentIdx];
  const selectedKey = currentQ ? answers[currentQ.id] : undefined;
  const isAnswered = Boolean(selectedKey);

  const score = questions.reduce(
    (acc, q) => acc + (answers[q.id] === q.correctKey ? 1 : 0),
    0
  );
  const wrongQuestions = questions.filter((q) => answers[q.id] && answers[q.id] !== q.correctKey);

  if (!questions.length) {
    return (
      <div>
        <div className="section-header">
          <div>
            <h1 className="page-title">Ôn tập nhanh</h1>
            <p className="page-desc">
              Tự động sinh câu hỏi trắc nghiệm từ các tài liệu và bảng dữ liệu đã nạp để luyện nhớ.
            </p>
          </div>
        </div>

        <div className="card">
          <div className="form-group">
            <label htmlFor="quiz-collection" className="form-label">
              Chọn bộ đề ôn tập
            </label>
            <select
              id="quiz-collection"
              className="select"
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
            >
              <option value="all">Tất cả bộ đề ({chunks.length} đoạn)</option>
              {collections.map((c) => {
                const n = chunks.filter((ch) => ch.collectionId === c.id).length;
                return (
                  <option key={c.id} value={c.id}>
                    {c.name} ({n} đoạn)
                  </option>
                );
              })}
            </select>
          </div>

          <div className="form-group">
            <span className="form-label">Số lượng câu hỏi</span>
            <div className="search-tools">
              {[5, 10, 15, 20].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`chip ${count === n ? 'active' : ''}`}
                  onClick={() => setCount(n)}
                >
                  {n} câu
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="btn btn-primary" onClick={() => startQuiz()}>
            <GraduationCap size={17} />
            Bắt đầu làm bài
          </button>
        </div>
      </div>
    );
  }

  if (finished) {
    const percent = Math.round((score / questions.length) * 100);
    return (
      <div className="card">
        <div className="empty-state" style={{ padding: '24px 12px' }}>
          <Trophy size={42} color={percent >= 70 ? 'var(--success)' : 'var(--warning)'} />
          <h2 style={{ margin: 0, color: 'var(--text)', fontSize: 22 }}>
            Hoàn thành: {score}/{questions.length} câu ({percent}%)
          </h2>
          <p>
            {percent >= 80
              ? 'Rất tốt! Bạn nắm vững nội dung tài liệu rồi.'
              : percent >= 50
              ? 'Khá ổn! Hãy ôn lại một lượt các câu chưa đúng.'
              : 'Cần ôn thêm một chút nhé, thử làm lại bộ câu sai.'}
          </p>
          <div className="search-tools" style={{ marginTop: 8 }}>
            {wrongQuestions.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => startQuiz(wrongQuestions)}
              >
                <RotateCcw size={15} />
                Ôn lại {wrongQuestions.length} câu sai
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => startQuiz()}>
              Làm bộ mới
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setQuestions([])}>
              Đổi bộ đề
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="answer-meta" style={{ marginBottom: 10 }}>
        <span className="badge badge-primary">
          Câu {currentIdx + 1} / {questions.length}
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuestions([])}>
          Thoát
        </button>
      </div>

      <div className="progress-track" style={{ marginBottom: 16 }}>
        <div
          className="progress-fill"
          style={{ width: `${((currentIdx + (isAnswered ? 1 : 0)) / questions.length) * 100}%` }}
        />
      </div>

      <div
        style={{
          fontSize: 16.5,
          fontWeight: 700,
          lineHeight: 1.5,
          whiteSpace: 'pre-wrap',
          marginBottom: 14,
        }}
      >
        {currentQ.stem}
      </div>

      <div className="options-grid">
        {currentQ.options.map((opt) => {
          const chosen = selectedKey === opt.key;
          const isCorrect = opt.key === currentQ.correctKey;
          let cls = 'option-card';
          if (isAnswered) {
            if (isCorrect) cls += ' correct';
            else if (chosen) cls += ' wrong';
          }
          return (
            <button
              key={opt.key}
              type="button"
              className={cls}
              disabled={isAnswered}
              onClick={() => setAnswers((prev) => ({ ...prev, [currentQ.id]: opt.key }))}
            >
              <span className="option-key">{opt.key}</span>
              <span style={{ flex: 1, fontWeight: 600, fontSize: 14.5 }}>
                {opt.text}
                {isAnswered && isCorrect && (
                  <Check size={15} style={{ marginLeft: 6, verticalAlign: 'middle', color: 'var(--success)' }} />
                )}
                {isAnswered && chosen && !isCorrect && (
                  <X size={15} style={{ marginLeft: 6, verticalAlign: 'middle', color: 'var(--danger)' }} />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {isAnswered && (
        <>
          <div className={`answer-banner ${selectedKey === currentQ.correctKey ? '' : 'error'}`} style={{ marginTop: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>
              {selectedKey === currentQ.correctKey
                ? 'Chính xác!'
                : `Chưa đúng — đáp án đúng là ${currentQ.correctKey}.`}
            </div>
            <div style={{ fontSize: 13.5, lineHeight: 1.5 }}>{currentQ.explanation}</div>
            <div className="result-source">
              <MapPin size={12} />
              {currentQ.sourceLabel}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (currentIdx + 1 < questions.length) {
                  setCurrentIdx((i) => i + 1);
                } else {
                  setFinished(true);
                }
              }}
            >
              {currentIdx + 1 < questions.length ? 'Câu tiếp theo' : 'Xem kết quả'}
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
