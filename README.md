# TraCứu – Ứng dụng tra cứu nhanh đáp án từ tài liệu

Ứng dụng web **Next.js (React + TypeScript)** tối ưu cho cả điện thoại và máy tính, xuất tĩnh (`output: 'export'`) để triển khai nhanh lên **Firebase Hosting** hoặc **Vercel**.

## Tính năng chính

- **Tích hợp sẵn bộ đề mẫu** (`src/lib/sampleData.ts`) để mở app lên là tra cứu và ôn tập được ngay.
- **Đa dạng nguồn tài liệu**:
  - Nạp file từ máy: **PDF**, **Word (`.docx`)**, **Excel / CSV (`.xlsx`, `.xls`, `.csv`)**, **PowerPoint (`.pptx`)**, **TXT / MD / JSON**, và **Ảnh** (OCR tiếng Việt qua `Tesseract.js`).
  - Tải trực tiếp từ **Google Sheets** (chỉ cần chia sẻ quyền xem) hoặc **URL công khai** (`.csv`, `.txt`, `.md`, `.json`).
  - Phân loại theo nhiều **Bộ đề / Môn học**, xóa từng file riêng lẻ.
- **Tra cứu nhanh (Offline + Gemini AI tùy chọn)**:
  - Tìm kiếm từ khóa tiếng Việt **offline** siêu nhanh (chuẩn hóa dấu, stopword, chấm điểm TF-IDF).
  - Nhận diện câu hỏi trắc nghiệm `A. ... B. ... C. ... D. ...` (một hoặc nhiều đáp án trên mỗi dòng) và gợi ý đáp án đúng.
  - Nhập **Gemini API key** trong mục **Cài đặt** để AI hiểu ý câu hỏi và đọc ảnh câu hỏi chính xác hơn (key chỉ lưu trong `localStorage` của trình duyệt).
- **Chụp ảnh / Dán ảnh câu hỏi**:
  - Chụp trực tiếp bằng camera điện thoại, chọn ảnh (hỗ trợ `.heic`/`.heif`), kéo-thả hoặc dán `Ctrl+V`.
- **Ảnh bằng chứng vị trí nguồn**:
  - Tự vẽ ảnh trang PDF gốc (tô vàng từ khóa, khoanh vùng đáp án) hoặc thẻ ảnh văn bản kèm nút **Tải PNG** và **Chia sẻ**.
- **Lịch sử & Đánh dấu (Bookmark)**, **Ôn tập / Quiz nhanh** tự động sinh câu hỏi trắc nghiệm.
- **Giao diện tối giản, dễ đọc**: hỗ trợ **Hệ thống / Sáng / Tối**, thanh điều hướng dưới cùng tối ưu thao tác 1 tay trên điện thoại.

## Chạy thử trên máy

```bash
npm install
npm run dev
```

Mở `http://localhost:3000`.

## Build bản tĩnh

```bash
npm run build
```

Thư mục xuất ra là `out/`.

## Triển khai lên Vercel

1. Đẩy thư mục `tracuu-app` lên GitHub.
2. Vào Vercel → **Add New Project** → chọn repo → bấm **Deploy** (`vercel.json` đã được cấu hình sẵn).

## Triển khai lên Firebase Hosting

```bash
npm run build
npx firebase-tools login
npx firebase-tools init hosting   # chọn project của bạn, thư mục public là "out"
npx firebase-tools deploy --only hosting
```

## Tùy chỉnh bộ tài liệu tích hợp sẵn

Mở file `src/lib/sampleData.ts` và thêm các bộ đề, file hoặc dòng nội dung của riêng bạn. Khi người dùng mở app lần đầu (hoặc bấm **Khôi phục dữ liệu mẫu** trong Cài đặt), dữ liệu này sẽ tự động được nạp vào IndexedDB.
