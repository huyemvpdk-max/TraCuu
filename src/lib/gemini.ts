import { AiAnswerResult, Chunk, QuizOption } from '@/types';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

async function callGemini(
  apiKey: string,
  model: string,
  parts: Array<Record<string, unknown>>,
  jsonMode = false
): Promise<string> {
  const endpoint = `${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(
    apiKey.trim()
  )}`;

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.2,
      ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 400 || res.status === 403) {
      throw new Error('Gemini API key không hợp lệ hoặc hết quyền truy cập.');
    }
    if (res.status === 429) {
      throw new Error('Gemini API đã vượt giới hạn lượt gọi. Vui lòng thử lại sau.');
    }
    throw new Error(`Lỗi Gemini API (HTTP ${res.status}): ${errText.slice(0, 120)}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Gemini không trả về nội dung.');
  }
  return text.trim();
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  return JSON.parse(cleaned) as Record<string, unknown>;
}

export async function expandKeywordsWithGemini(
  apiKey: string,
  model: string,
  question: string,
  optionsText: string
): Promise<string> {
  const prompt = `Câu hỏi: ${question}
${optionsText}
Viết 8-12 từ khóa hoặc cụm từ đồng nghĩa/liên quan (tiếng Việt, có thể kèm tiếng Anh) mà đoạn tài liệu chứa câu trả lời nhiều khả năng dùng. Chỉ trả về các từ khóa, cách nhau bằng dấu phẩy.`;

  return callGemini(apiKey, model, [{ text: prompt }], false);
}

export async function answerWithGemini(
  apiKey: string,
  model: string,
  stem: string,
  options: QuizOption[],
  topChunks: Chunk[]
): Promise<AiAnswerResult> {
  const isQuiz = options.length >= 2;
  const optionsText = isQuiz ? options.map((o) => `${o.key}. ${o.text}`).join('\n') : '';
  const docsText = topChunks
    .map((c, i) => `[${i + 1}] (${c.fileName} › ${c.loc})\n${c.text.slice(0, 750)}`)
    .join('\n\n');

  const prompt = `Bạn là trợ lý tra cứu tài liệu chính xác. CHỈ dùng các đoạn tài liệu dưới đây để trả lời, KHÔNG bịa thêm thông tin ngoài tài liệu.

TÀI LIỆU:
${docsText}

CÂU HỎI: ${stem}
${isQuiz ? `ĐÁP ÁN:\n${optionsText}\nHãy chọn đúng MỘT chữ cái đáp án.` : ''}

Chỉ trả về MỘT đối tượng JSON hợp lệ:
{
  "answer": "câu trả lời ngắn gọn, rõ ràng bằng tiếng Việt",
  "choice": "chữ cái đáp án (A/B/C/D) nếu là trắc nghiệm, ngược lại để rỗng",
  "sources": [số thứ tự đoạn căn cứ chính, tối đa 2],
  "quote": "trích nguyên văn ngắn dưới 25 từ từ đoạn căn cứ",
  "confidence": "cao" hoặc "trung bình" hoặc "thấp",
  "found": true hoặc false
}
Nếu tài liệu không đủ thông tin thì đặt found=false và nói rõ trong answer.`;

  const raw = await callGemini(apiKey, model, [{ text: prompt }], true);
  const parsed = extractJsonObject(raw);

  const rawSources = Array.isArray(parsed.sources) ? parsed.sources : [];
  const validIndices = [...new Set(rawSources.map(Number).filter((n) => n >= 1 && n <= topChunks.length))];

  const conf = String(parsed.confidence || 'trung bình').toLowerCase();
  const normalizedConf: AiAnswerResult['confidence'] =
    conf === 'cao' ? 'cao' : conf === 'thấp' ? 'thấp' : 'trung bình';

  return {
    answer: String(parsed.answer || '').trim(),
    choice: String(parsed.choice || '').trim().toUpperCase(),
    sourceIndices: validIndices.length ? validIndices : [1],
    quote: String(parsed.quote || '').trim(),
    confidence: normalizedConf,
    found: parsed.found !== false,
  };
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Không đọc được dữ liệu ảnh'));
    reader.readAsDataURL(blob);
  });
}

export async function readQuestionImageWithGemini(
  apiKey: string,
  model: string,
  blob: Blob
): Promise<{ question: string; options: QuizOption[] }> {
  const base64 = await blobToBase64(blob);
  const mimeType = blob.type || 'image/jpeg';

  const prompt = `Đây là ảnh chụp một câu hỏi (có thể là câu trắc nghiệm A/B/C/D).
Hãy chép lại NGUYÊN VĂN chữ trong ảnh bằng tiếng Việt có dấu, KHÔNG tự trả lời câu hỏi.
Chỉ trả về JSON hợp lệ:
{"question": "nội dung câu hỏi", "options": [{"key": "A", "text": "nội dung đáp án A"}]}
(Nếu không phải câu trắc nghiệm thì để "options": []).`;

  const raw = await callGemini(
    apiKey,
    model,
    [
      { text: prompt },
      { inlineData: { mimeType, data: base64 } },
    ],
    true
  );

  const parsed = extractJsonObject(raw);
  const rawOptions = Array.isArray(parsed.options) ? parsed.options : [];
  const options: QuizOption[] = rawOptions
    .map((o: any) => ({
      key: String(o?.key || o?.k || '').trim().toUpperCase(),
      text: String(o?.text || o?.t || '').trim(),
    }))
    .filter((o) => o.key && o.text);

  return {
    question: String(parsed.question || '').trim(),
    options,
  };
}
