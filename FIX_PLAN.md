# Kế Hoạch Sửa Lỗi & Hoàn Thiện Dự Án IELTS Speaking AI Grader

Tài liệu này tổng hợp các bước cần thực hiện để khắc phục lỗi trong mã nguồn hiện tại và hoàn thiện đầy đủ tính năng chấm điểm theo [IMPLEMENTATION_PLAN.md](file:///c:/CodeProjects/Ielts/IMPLEMENTATION_PLAN.md).

---

## Giai Đoạn 1: Chuẩn Bị Môi Trường Chạy

1. **Cài đặt Node.js (>= 20 LTS):**
   - Tải và cài đặt Node.js từ trang chủ hoặc trình quản lý gói (`winget install OpenJS.NodeJS.LTS`), sau đó mở lại terminal để nhận `node` và `npm` trong `PATH`.
2. **Cấu hình biến môi trường:**
   - Tạo file `.env` từ `.env.example` và điền `GEMINI_API_KEY` (bắt buộc).
   - Điền thêm `AZURE_SPEECH_KEY` và `AZURE_SPEECH_REGION` nếu muốn bật chấm phát âm từng âm vị IPA & Prosody.
3. **Cài đặt packages & khởi tạo SQLite Database:**
   ```powershell
   npm install
   npm run db:push
   npm run db:seed
   ```

---

## Giai Đoạn 2: Sửa Các Lỗi Nghiêm Trọng Trong Mã Nguồn

### 2.1. Sửa lỗi thiếu câu hỏi Part 3 khi thi Full Test
- **File:** `prisma/seed.ts`, `src/app/api/questions/route.ts`
- **Vấn đề:** 3 chủ đề Part 2 (`A memorable gift`, `A book or film`, `A goal`) trong `seed.ts` chưa có câu hỏi Part 3 tương ứng, dẫn đến `mode=full` bị thiếu toàn bộ Part 3 nếu random trúng các card này.
- **Hướng xử lý:**
  - Bổ sung mỗi chủ đề trên ít nhất 3 câu hỏi Part 3 vào `prisma/seed.ts`.
  - Ở `src/app/api/questions/route.ts`, thêm fallback lấy câu Part 3 khác nếu chủ đề của Part 2 chưa đủ câu, và hỗ trợ parse `cueCardBullets` an toàn cho cả chuỗi ngăn cách `; ` lẫn JSON array.

### 2.2. Sửa lỗi tua audio sai vị trí khi bấm vào từ trên Transcript
- **File:** `src/app/results/[sessionId]/page.tsx`
- **Vấn đề:** Hàm `seek(a, w)` đang dùng `ticks > 100000 ? ticks / 10000000 : ticks / 1000`. Những từ ở đầu câu có `Offset <= 100000` (dưới 0.01 giây) bị chia cho `1000` khiến audio nhảy sai tới 50–100 giây.
- **Hướng xử lý:** Quy đổi trực tiếp `Offset` của Azure từ `100ns ticks` sang giây bằng `ticks / 10_000_000`.

### 2.3. Sửa cách đọc file WAV cho Azure Speech SDK
- **File:** `src/lib/grading/azurePronunciation.ts`
- **Vấn đề:** `sdk.AudioConfig.fromWavFileInput(filePath)` đang truyền trực tiếp đường dẫn chuỗi `filePath`; ngoài ra nhánh `rec.canceled` trả `pauseGapsMs: []`.
- **Hướng xử lý:**
  - Đọc file thành `Buffer` bằng `fs/promises` (`await fs.readFile(filePath)`) trước khi truyền vào `sdk.AudioConfig.fromWavFileInput(buffer)`.
  - Tách hàm tính `pauseGapsMs` dùng chung cho cả `sessionStopped` và `canceled`.

### 2.4. Đồng bộ Schema & Structured Output cho Gemini Examiner
- **File:** `src/lib/grading/schema.ts`, `src/lib/grading/geminiExaminer.ts`
- **Vấn đề:** `geminiExaminer.ts` yêu cầu `transcript` trong JSON nhưng `ResultSchema` chưa khai báo field này, và chưa cấu hình `response_format` JSON Schema nên dễ gặp lỗi parse JSON.
- **Hướng xử lý:**
  - Thêm `transcript: z.string().optional()` (hoặc schema riêng cho response từ Gemini) vào `schema.ts`.
  - Thiết lập `response_format` JSON Schema chuẩn trong `ai.interactions.create(...)` và bổ sung fallback transcript an toàn.

### 2.5. Sửa đồng bộ Timer Part 2 & Memory Leak khi ghi âm
- **File:** `src/components/PracticeRoom.tsx`, `src/components/AudioRecorder.tsx`
- **Vấn đề:**
  - `PracticeRoom.tsx` reset trạng thái Part 2 theo `q?.id`, nhưng câu hỏi Part 3 do AI sinh ra không có `id`.
  - Khi hết 2 phút của Part 2, `AudioRecorder` bị `disabled` nhưng `MediaRecorder` đang chạy bên trong không tự dừng nếu người dùng bấm bắt đầu nói trễ hơn đồng hồ chuẩn bị.
  - `AudioRecorder.tsx` gọi `URL.createObjectURL(wav)` mà không gọi `URL.revokeObjectURL`.
- **Hướng xử lý:**
  - Đổi dependency `useEffect` reset pha theo `index` thay vì `q?.id`.
  - Truyền prop tín hiệu dừng (hoặc `forceStop`) từ `PracticeRoom` sang `AudioRecorder` khi `phase === "done"`.
  - Thu hồi object URL cũ mỗi khi ghi lại hoặc khi component unmount.

### 2.6. Dọn file audio lỗi & làm tròn điểm session
- **File:** `src/app/api/attempts/grade/route.ts`, `src/app/api/sessions/[id]/route.ts`
- **Hướng xử lý:**
  - Trong `catch` của `api/attempts/grade/route.ts`, xóa file `.wav` vừa ghi nếu `grade()` thất bại để tránh rác ổ đĩa.
  - Làm tròn `fcBand`, `lrBand`, `graBand`, `prBand` theo bước `0.5` nhất quán trước khi lưu vào `TestSession`.

---

## Giai Đoạn 3: Hoàn Thiện Tính Năng Chấm Điểm Chuyên Sâu

1. **Nâng cấp trang Kết Quả (`src/app/results/[sessionId]/page.tsx`):**
   - Hiển thị đầy đủ các chỉ số định lượng từ `metricsJson`: **WPM**, **Articulation Rate**, **số lần ngưng > 1s (`longPauseCount`)**, **filler words**, và **phân bổ từ vựng CEFR**.
   - Bổ sung **Radar Chart** (4 tiêu chí FC / LR / GRA / PR) bằng Recharts hoặc SVG sạch nhẹ.
   - Tổ chức lại giao diện theo Tab: *Tổng quan & Pronunciation Transcript* | *Sửa lỗi Grammar & Từ vựng* | *Bài mẫu Band 8.0+ & Kế hoạch luyện*.
2. **Nâng cấp bộ từ vựng & Rubric Prompts (`src/lib/grading/`):**
   - Tách prompt chi tiết ra `src/lib/grading/rubricPrompts.ts` theo đúng Official Band Descriptors và danh sách lỗi phổ biến của người Việt (nuốt âm cuối `/s/`, `/t/`, `/ed/`, nhầm `/θ/`–`/s/`).
   - Bổ sung danh sách từ vựng Oxford 3000/5000 gọn nhẹ hơn cho `fluencyAnalyzer.ts`.

---

## Giai Đoạn 4: Kiểm Thử & Xác Minh

1. **Thêm Unit Tests (Vitest):**
   - `overall()` trong `src/lib/grading/schema.ts` (các mốc `.125`, `.25`, `.625`, `.75`).
   - `analyze()` trong `src/lib/grading/fluencyAnalyzer.ts` (WPM, đếm khoảng lặng >1s, filler words, lặp từ).
   - `ResultSchema` parse dữ liệu mẫu.
2. **Kiểm tra Build & Type:**
   ```powershell
   npx tsc --noEmit
   npm run build
   npm test
   ```
3. **Kiểm thử thủ công trên trình duyệt (`npm run dev`):**
   - Test **Luyện lẻ Part 1 & Part 2** và **Full Test 3 Part** (gồm câu hỏi Part 3 AI follow-up).
   - Test bấm vào từ sai trên transcript xem popover IPA và kiểm tra thanh audio tua đúng vị trí từ đó.
   - Kiểm tra dữ liệu lưu trong `/history`.
