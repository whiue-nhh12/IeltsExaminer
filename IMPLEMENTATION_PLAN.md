# Kế Hoạch Xây Dựng Web Chấm Điểm IELTS Speaking Bằng AI (IELTS Speaking AI Grader)

## 1. Mục Tiêu Dự Án (Goal Description)
Xây dựng một ứng dụng web luyện thi và **chấm điểm IELTS Speaking chuyên sâu** theo đúng 4 tiêu chí chuẩn của Hội đồng Anh / IDP:
1. **Fluency & Coherence (FC)** — Độ trôi chảy và mạch lạc
2. **Lexical Resource (LR)** — Vốn từ vựng, collocation, paraphrase
3. **Grammatical Range & Accuracy (GRA)** — Đa dạng cấu trúc và độ chính xác ngữ pháp
4. **Pronunciation (PR)** — Phát âm từng âm vị (IPA), trọng âm, ngữ điệu (Prosody)

Hệ thống hỗ trợ đầy đủ **3 Part chuẩn IELTS** (Part 1, Part 2 có 1 phút chuẩn bị + ghi chú + 2 phút nói, Part 3 hỏi đáp nối tiếp) và chế độ **Luyện lẻ từng câu hỏi**, kết hợp lưu lịch sử bài thi và biểu đồ tiến độ học tập.

---

## 2. Phân Tích Lựa Chọn AI Tối Ưu Chi Phí & Hiệu Năng

> [!TIP]
> **Câu hỏi thường gặp: Các web IELTS Speaking hiện nay (Prep, Elsa, SmallTalk2Me, Stimuler...) chọn AI nào để vừa chấm chuẩn vừa rẻ?**
> Không có 1 model duy nhất nào vừa rẻ vừa chấm được âm vị IPA chính xác tuyệt đối. Các nền tảng thực tế dùng **kiến trúc Hybrid 3 tầng** để tối ưu cả độ chính xác lẫn chi phí (~**$0.02 – $0.05 / bài thi full 12 phút**, tức chỉ khoảng **500đ – 1.200đ / bài**):

| Thành phần | Lựa chọn tối ưu | Vai trò | Chi phí ước tính | Ghi chú hiệu năng |
| :--- | :--- | :--- | :--- | :--- |
| **Tầng 1: Chấm phát âm IPA & Prosody** | **Azure AI Speech (Pronunciation Assessment)** | Chấm điểm từng từ & từng âm vị (IPA), phát hiện thiếu âm cuối (`/s/`, `/t/`, `/ed/`), ngắt nghỉ sai, ngữ điệu đơn điệu | **Miễn phí 5 giờ audio/tháng** (Free F0), sau đó ~$1/giờ (~$0.016/phút) | Rẻ hơn Speechace gấp 3–5 lần, độ chính xác âm vị chuẩn công nghiệp |
| **Tầng 2: Tính chỉ số Fluency & CEFR** | **Code nội bộ (TypeScript)** | Tính WPM, Articulation Rate, đếm pause >1s, filler words (`um`, `uh`, `like`), lặp từ, phân loại từ vựng A1–C2 | **$0 (Miễn phí 100%)** | Loại bỏ hoàn toàn lỗi LLM "bịa số liệu" (hallucination) |
| **Tầng 3: Giám khảo IELTS & Sửa bài** | **Gemini (`gemini-4-hydrogen`)** *(tùy chọn nâng cấp `gemini-4-neon` cho chế độ chấm siêu sâu)* | Nghe trực tiếp audio + đọc dữ liệu Tầng 1 & 2 → Chấm 4 tiêu chí, giải thích lỗi chi tiết, sửa câu theo ngữ cảnh, viết bài mẫu Band 8.0+ | Rất thấp (~$0.005–$0.02 / bài tùy độ dài audio & output JSON) | Hiểu trực tiếp audio (ngữ điệu, ngập ngừng), hỗ trợ JSON Schema chặt chẽ |
| **Giọng giám khảo đọc câu hỏi (TTS)** | **Web Speech API** (mặc định) hoặc **Azure Neural TTS / `gemini-3.8-flash-lite-tts`** | Đọc câu hỏi giọng Anh-Anh / Anh-Úc / Anh-Mỹ | **$0** (Web Speech / Azure Free 500k ký tự/tháng) | Giảm tối đa chi phí khi mới vận hành |

### Chiến lược 2 chế độ vận hành (Cost-Safe Fallback)
- **Full Hybrid Mode (Khuyến nghị):** Có cả `AZURE_SPEECH_KEY` và `GEMINI_API_KEY` → Chấm đầy đủ âm vị IPA từng từ + Prosody + Giám khảo Gemini.
- **Single-API Mode (Tiết kiệm / Dev nhanh):** Chỉ cần `GEMINI_API_KEY` → Gemini nghe trực tiếp file audio để vừa gỡ băng (verbatim transcript kèm `um/uh`), vừa đánh giá phát âm tổng thể và 4 tiêu chí. Người dùng vẫn chạy được ngay lập tức mà không bị chặn nếu chưa tạo tài khoản Azure.

---

## 3. Kiến Trúc Tổng Thể Hệ Thống Chấm Điểm (Core Grading Engine)

```mermaid
flowchart TD
    A["Trình duyệt: Ghi âm giọng nói\n(AudioWorklet -> PCM 16kHz WAV + WebM)"] --> B["API /api/attempts/[id]/grade"]
    
    B --> C1["Tầng 1: Azure Speech\nPronunciation Assessment"]
    B --> C2["Lưu Audio Local / S3\n(Phát lại & Highlight)"]
    
    C1 -->|"Word timestamps + Phoneme IPA\n+ Prosody + Fluency"| D["Tầng 2: Deterministic Analyzer (TS)\n- WPM & Articulation Rate\n- Pause > 0.3s / > 1.0s\n- Filler words & Repetitions\n- CEFR Vocab Level (A1-C2)"]
    
    C1 --> E["Tầng 3: Gemini Examiner Engine\n(gemini-4-hydrogen + JSON Schema)"]
    D --> E
    A -->|"Audio gốc (Base64/File)"| E
    
    E --> F["Band Calibrator & Validator (Zod)\n- Kiểm tra luật trừ điểm (vd: Part 2 < 60s)\n- Tính Overall theo quy tắc làm tròn IELTS 0.5"]
    
    F --> G["Lưu Prisma DB (SQLite/PostgreSQL)"]
    G --> H["Trang Kết Quả Chấm Điểm Chi Tiết\n- Radar Chart 4 tiêu chí\n- Transcript tương tác bấm vào từng từ xem IPA\n- Inline Diff sửa lỗi Grammar/Vocab\n- Bài mẫu Band 8.0+ giữ nguyên ý gốc"]
```

---

## 4. Chi Tiết Chuyên Sâu Khả Năng Chấm Điểm Speaking

Đây là phần cốt lõi tạo nên sự khác biệt so với các bản demo gọi ChatGPT thông thường:

### 4.1. Chuẩn hóa Audio đầu vào (Quan trọng nhất để chấm phát âm chuẩn)
- Trình duyệt mặc định ghi âm `audio/webm;codecs=opus`, nhưng **Azure Pronunciation Assessment** yêu cầu `PCM 16kHz, 16-bit, Mono WAV` để đạt độ chính xác cao nhất.
- **Giải pháp:** Dùng `Web Audio API` (ghi âm trực tiếp hoặc decode `AudioBuffer` và resample sang 16kHz Mono WAV ngay trên client trước khi upload) → Không cần cài `ffmpeg` trên server, chạy mượt trên cả Windows lẫn Vercel/Cloud.
- Hiển thị **Audio Waveform thời gian thực**, cảnh báo nếu mic quá nhỏ / quá ồn hoặc người nói im lặng quá lâu.

### 4.2. Chi tiết 4 Tiêu Chí Chấm Điểm & Cơ Chế Chống "Ảo Điểm" (Band Calibration)
Thay vì chỉ hỏi AI "hãy chấm điểm IELTS bài này", prompt và pipeline sẽ ép chấm theo **Official IELTS Public Band Descriptors**:

1. **Fluency & Coherence (FC):**
   - Dữ liệu cứng truyền vào từ Tầng 2:
     - `speakingDurationSec`: thời lượng nói thực tế.
     - `wpm` (Words Per Minute) & `articulationRate` (không tính khoảng lặng).
     - `longPausesCount` (số lần ngưng > 1.0s) & `fillerCount` (`um`, `uh`, `er`, `like`, `you know`).
   - **Luật hiệu chỉnh (Calibration Rules):**
     - Part 2 nói dưới **60 giây** → trần FC khó vượt quá Band 5.5–6.0.
     - Trả lời Part 1 quá cụt (1–3 từ) → cảnh báo thiếu mở rộng ý (lack of elaboration).
     - Lạc đề (off-topic) → đánh dấu cảnh báo và trừ điểm Coherence.
2. **Lexical Resource (LR):**
   - Tầng 2 quét nhanh danh sách từ vựng theo khung Oxford 3000/5000 (A1–C2) và tính chỉ số lặp từ (Lexical Diversity).
   - Gemini đánh giá: **Collocations tự nhiên**, **Idiomatic expressions** (dùng đúng ngữ cảnh hay gượng ép), **Paraphrasing** (có lặp lại nguyên câu hỏi không), **Word choice errors**.
   - Xuất ra bảng **Vocabulary Upgrades**: chỉ đích danh cụm từ cơ bản người dùng đã nói (vd: *"very good"*, *"many people"*) và gợi ý nâng cấp Band 7.5–8.5 đúng ngữ cảnh đó.
3. **Grammatical Range & Accuracy (GRA):**
   - Đánh giá tỷ lệ **câu đơn vs câu phức** (relative clauses, conditionals, passive voice, complex tenses, inversion).
   - Phân loại lỗi ngữ pháp theo mức độ ảnh hưởng: *Lỗi nhỏ không gây hiểu nhầm (slip)* vs *Lỗi hệ thống gây khó hiểu (systematic error)*.
   - **Inline Grammar Correction**: Trả về mảng các đoạn sai `{ original, corrected, errorType, explanationVi, bandImpact }`.
4. **Pronunciation (PR):**
   - Neo trực tiếp vào điểm số của **Azure Speech**:
     - `accuracyScore` (0–100) từng từ & từng âm vị (IPA).
     - `prosodyScore` (0–100): trọng âm câu, lên xuống giọng tự nhiên hay đều đều (monotone).
     - Phát hiện lỗi đặc trưng của người Việt học IELTS: **nuốt âm cuối (`/s/`, `/z/`, `/t/`, `/d/`, `/ed/`)**, nhầm `/θ/`–`/s/`, `/ʃ/`–`/s/`, thiếu nối âm (linking sounds).
   - Giao diện cho phép **bấm vào từng từ bị tô đỏ/vàng** trên transcript để xem:
     - Phiên âm chuẩn IPA vs âm vị bạn đọc sai.
     - Nghe lại đúng đoạn audio lúc bạn phát âm từ đó (seek theo `offsetMs` & `durationMs`) và nghe giọng mẫu chuẩn để so sánh!

### 4.3. Quy tắc tính điểm Overall chuẩn IELTS
```typescript
export function calculateIeltsOverall(fc: number, lr: number, gra: number, pr: number): number {
  const avg = (fc + lr + gra + pr) / 4;
  // Quy tắc IELTS: .25 làm tròn lên .5, .75 làm tròn lên số nguyên tiếp theo
  return Math.round(avg * 2) / 2;
}
```

### 4.4. Cấu trúc JSON Output chặt chẽ (Zod Schema)
Mọi kết quả chấm điểm từ Gemini đều được validate qua `zod` (tệp `src/lib/grading/schema.ts`), đảm bảo UI không bao giờ bị crash do AI trả sai định dạng:
- `scores`: `{ overall, fluencyCoherence, lexicalResource, grammaticalRange, pronunciation }`
- `criteriaFeedback`: nhận xét chi tiết + điểm mạnh + điểm cần cải thiện cho từng tiêu chí (song ngữ Anh/Việt tùy chọn).
- `fluencyMetrics`: `{ wpm, pauseCount, longPauseCount, fillerWords: string[], totalDurationSec }`
- `annotatedErrors`: danh sách lỗi cụ thể gắn trực tiếp với đoạn text (`grammar` | `vocabulary` | `coherence` | `pronunciation`).
- `vocabularyUpgrades`: danh sách gợi ý nâng cấp từ vựng + collocations theo chủ đề.
- `sampleAnswer`: bài trả lời mẫu Band 8.0+ **giữ nguyên ý tưởng gốc của người dùng** nhưng nâng cấp cách diễn đạt, kèm giải thích tại sao đạt Band 8.0+.
- `actionPlan`: 3 việc cụ thể nhất người dùng cần luyện ngay cho lần nói tiếp theo.

---

## 5. Thiết Kế Cơ Sở Dữ Liệu (Prisma Schema)

Sử dụng **SQLite** cho môi trường local (không cần cài đặt Docker/Postgres phức tạp, chạy ngay) và thiết kế schema tương thích 100% để chuyển sang **PostgreSQL / Supabase** khi deploy production.

```prisma
// prisma/schema.prisma
model User {
  id        String        @id @default(cuid())
  email     String        @unique
  name      String?
  targetBand Float        @default(7.0)
  sessions  TestSession[]
  createdAt DateTime      @default(now())
}

model Question {
  id           String    @id @default(cuid())
  part         Int       // 1, 2, 3
  topic        String    // e.g., "Work & Study", "Technology", "Hometown"
  prompt       String    // Nội dung câu hỏi chính
  cueCardBullets String? // JSON array cho Part 2 ("You should say: ...")
  followUps    String?   // JSON array gợi ý câu hỏi phụ Part 3
  difficulty   String    @default("medium")
  attempts     Attempt[]
}

model TestSession {
  id           String    @id @default(cuid())
  userId       String?
  user         User?     @relation(fields: [userId], references: [id])
  mode         String    // "FULL_TEST" | "PRACTICE_SINGLE"
  status       String    @default("IN_PROGRESS") // IN_PROGRESS | GRADING | COMPLETED
  overallBand  Float?
  fcBand       Float?
  lrBand       Float?
  graBand      Float?
  prBand       Float?
  summaryJson  String?   // Tổng hợp nhận xét toàn bài (cho Full Test)
  attempts     Attempt[]
  createdAt    DateTime  @default(now())
  completedAt  DateTime?
}

model Attempt {
  id                  String      @id @default(cuid())
  sessionId           String
  session             TestSession @relation(fields: [sessionId], references: [id], onDelete: Cascade)
  questionId          String?
  question            Question?   @relation(fields: [questionId], references: [id])
  part                Int
  questionText        String      // Snapshot đề bài (hỗ trợ cả câu hỏi động Part 3)
  audioUrl            String      // Đường dẫn file audio đã lưu
  durationSec         Float
  transcript          String?     // Verbatim transcript
  azureAssessmentJson String?     // Raw word/phoneme IPA & prosody từ Azure
  metricsJson         String?     // WPM, pauses, fillers, CEFR từ Tầng 2
  gradingResultJson   String?     // Kết quả JSON chuẩn từ Gemini Examiner
  overallBand         Float?
  createdAt           DateTime    @default(now())
}
```

---

## 6. Cấu Trúc Thư Mục & Các File Sẽ Xây Dựng (Proposed Changes)

Dự án khởi tạo tại `c:\CodeProjects\Ielts` sử dụng **Next.js (App Router, TypeScript)** + **Tailwind CSS** + **Prisma** + **@google/genai** + **microsoft-cognitiveservices-speech-sdk**.

### Nhóm 1: Khởi tạo dự án & Cấu hình
- #### [NEW] `package.json` / `next.config.ts` / `tsconfig.json`
  Khởi tạo Next.js App Router, Tailwind CSS, Zod, Lucide Icons, Recharts (vẽ Radar Chart 4 tiêu chí & biểu đồ tiến độ), Prisma, `@google/genai`, `microsoft-cognitiveservices-speech-sdk`.
- #### [NEW] `.env.example`
  Mẫu cấu hình biến môi trường: `DATABASE_URL`, `GEMINI_API_KEY`, `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`, `NEXT_PUBLIC_APP_URL`.
- #### [NEW] `prisma/schema.prisma` & `prisma/seed.ts`
  Định nghĩa bảng dữ liệu và bộ **ngân hàng đề IELTS Speaking thực tế** (30+ chủ đề phổ biến chia đều Part 1, Part 2 Cue Cards, Part 3).

---

### Nhóm 2: Lõi Xử Lý Audio & Chấm Điểm AI (`src/lib/`)
- #### [NEW] `src/lib/audio/wavEncoder.ts`
  Tiện ích chạy trên trình duyệt chuyển đổi audio ghi âm từ mic sang chuẩn **16kHz, 16-bit, Mono PCM WAV** (tối ưu cho Azure Speech) và tính biên độ sóng âm thời gian thực.
- #### [NEW] `src/lib/grading/azurePronunciation.ts`
  Tích hợp `microsoft-cognitiveservices-speech-sdk` ở chế độ `PronunciationAssessmentConfig` (Granularity: `Phoneme`, EnableMiscue: `true`, EnableProsodyAssessment: `true`), trích xuất điểm từng từ, từng âm vị IPA, `offsetMs`/`durationMs`, và tự động fallback nếu chưa cấu hình Azure key.
- #### [NEW] `src/lib/grading/fluencyAnalyzer.ts`
  Bộ phân tích định lượng (0 đồng): tính WPM, Articulation Rate, thống kê khoảng lặng (`0.3s–1s`, `>1s`), đếm filler words (`um`, `uh`, `like`, `you know`), phát hiện lặp từ liên tiếp và ước lượng phân bổ từ vựng theo CEFR.
- #### [NEW] `src/lib/grading/rubricPrompts.ts`
  Bộ System Prompt & Band Descriptors chuẩn IELTS Speaking (Part 1/2/3), chứa quy tắc hiệu chỉnh điểm (calibration), hướng dẫn phát hiện lỗi người học Việt Nam và yêu cầu trả về feedback cụ thể, không chung chung.
- #### [NEW] `src/lib/grading/geminiExaminer.ts`
  Gọi Gemini API qua SDK chính thức `@google/genai` (`client.interactions.create` với `model: "gemini-4-hydrogen"`), truyền đồng thời audio + kết quả Azure + chỉ số Fluency, parse & validate kết quả bằng Zod.
- #### [NEW] `src/lib/grading/orchestrator.ts`
  Điều phối toàn bộ pipeline 3 tầng (`Azure -> Fluency Analyzer -> Gemini -> IELTS Rounding -> Save DB`) và tính điểm tổng kết cho Full Test 3 Part.
- #### [NEW] `src/lib/grading/schema.ts`
  Định nghĩa đầy đủ TypeScript types & Zod schemas cho kết quả chấm điểm và quy tắc làm tròn IELTS (`calculateIeltsOverall`).

---

### Nhóm 3: API Routes (`src/app/api/`)
- #### [NEW] `src/app/api/questions/route.ts`
  Lấy danh sách câu hỏi theo Part/Topic hoặc tạo bộ đề Full Test ngẫu nhiên (Part 1 + Part 2 + Part 3 liên kết chủ đề).
- #### [NEW] `src/app/api/sessions/route.ts` & `src/app/api/sessions/[id]/route.ts`
  Tạo phiên thi mới, lấy lịch sử bài thi, chi tiết điểm số toàn phiên.
- #### [NEW] `src/app/api/attempts/grade/route.ts`
  Endpoint nhận `multipart/form-data` (file WAV + `sessionId` + `part` + `questionText`), lưu file audio, chạy `orchestrator.ts` và trả về JSON chấm điểm đầy đủ.
- #### [NEW] `src/app/api/part3/followup/route.ts`
  Dùng Gemini sinh câu hỏi nối tiếp Part 3 tự nhiên dựa trên câu trả lời trước đó của thí sinh (giống giám khảo thật).
- #### [NEW] `src/app/api/audio/[filename]/route.ts`
  Phục vụ phát lại file audio bài nói có hỗ trợ `Range` request (để bấm vào từ nào trên transcript là tua chính xác đến millisecond của từ đó!).

---

### Nhóm 4: Giao Diện Người Dùng (`src/app/` & `src/components/`)
- #### [NEW] `src/app/page.tsx` (Dashboard & Trang chủ)
  Chọn nhanh **Thi thử Full 3 Part** hoặc **Luyện lẻ theo Part/Topic**, xem Band trung bình gần đây, tiến độ 4 tiêu chí.
- #### [NEW] `src/app/practice/page.tsx` & `src/app/test/[sessionId]/page.tsx` (Phòng thi Speaking)
  - Giao diện phòng thi tối giản, tập trung, có đồng hồ đếm ngược chuẩn:
    - **Part 1:** 4–5 câu hỏi ngắn (30–45s/câu).
    - **Part 2:** Hiển thị Cue Card + **1 phút chuẩn bị** kèm ô ghi chú nhanh (Scratchpad) + **2 phút nói** (cảnh báo mốc 1 phút và 2 phút).
    - **Part 3:** 4–5 câu hỏi thảo luận sâu (có nút bật/tắt câu hỏi nối tiếp AI).
  - Component `AudioRecorder`: hiển thị sóng âm live, mức âm lượng mic, nút bắt đầu/dừng, nghe lại trước khi nộp.
  - Giám khảo đọc câu hỏi tự động (TTS) có nút nghe lại.
- #### [NEW] `src/app/results/[sessionId]/page.tsx` (Trang Báo Cáo Chấm Điểm — Trọng tâm UI)
  - **Scorecard Tổng Quan:** Band Overall lớn + 4 thẻ điểm FC / LR / GRA / PR + **Radar Chart**.
  - **Interactive Pronunciation Transcript:** Hiển thị bài nói với màu sắc theo độ chính xác phát âm (Xanh ≥80, Vàng 60–79, Đỏ <60). Click vào bất kỳ từ nào mở **Popover IPA**: xem từng âm vị bị sai, điểm số, bấm nghe lại chính đoạn mình nói và nghe phát âm chuẩn.
  - **Audio Player đồng bộ:** Tua tự động theo từ, hiển thị các mốc im lặng dài (hesitation markers).
  - **Tab Lỗi & Nâng Cấp (Grammar & Lexical Diff):** Hiển thị gạch đỏ lỗi sai → sửa xanh → gợi ý nâng cấp Band 8.0+ kèm giải thích tiếng Việt dễ hiểu.
  - **Tab Bài Mẫu Cá Nhân Hóa (Band 8.0+ Rewrite):** So sánh song song bài nói gốc của bạn và phiên bản Band 8.0+ giữ nguyên ý tưởng.
- #### [NEW] `src/app/history/page.tsx` (Lịch sử & Tiến độ)
  Danh sách các bài đã thi, biểu đồ đường (Line Chart) theo dõi sự cải thiện của từng tiêu chí theo thời gian.

---

## 7. Lưu Ý Cần Bạn Xác Nhận (User Review Required)

> [!IMPORTANT]
> 1. **API Keys cần chuẩn bị khi chạy thực tế:**
>    - `GEMINI_API_KEY` (bắt buộc — có Free Tier trên Google AI Studio để test ngay).
>    - `AZURE_SPEECH_KEY` & `AZURE_SPEECH_REGION` (khuyến nghị để bật chấm phát âm từng âm vị IPA — Azure có gói Free F0 miễn phí 5 giờ audio/tháng). Nếu bạn chưa tạo Azure key ngay lúc code, hệ thống vẫn chạy được chế độ **Gemini Direct Audio Fallback**.
> 2. **Xác thực người dùng (Auth):**
>    - Để bạn test luồng chấm điểm nhanh nhất mà không bị vướng màn hình đăng nhập rườm rà, giai đoạn 1 tôi đề xuất tạo sẵn 1 tài khoản mặc định (`Guest / Local User`) lưu thẳng vào SQLite qua Prisma, và chừa sẵn bảng `User` để gắn NextAuth/Clerk ở giai đoạn 2 nếu bạn muốn mở cho nhiều người dùng.

---

## 8. Kế Hoạch Kiểm Thử & Xác Minh (Verification Plan)

### Kiểm thử tự động (Automated Tests)
1. **Unit Tests (Vitest):**
   - Kiểm tra quy tắc làm tròn IELTS (`calculateIeltsOverall`): xác minh các mốc `.125 → .0`, `.25 → .5`, `.625 → .5`, `.75 → +1.0`.
   - Kiểm tra `fluencyAnalyzer.ts`: xác minh tính WPM, đếm pause >1s, phát hiện filler words với mock timestamps.
   - Kiểm tra `schema.ts` (Zod validation) với mock JSON output từ Gemini.
   - Lệnh chạy: `npm test`
2. **TypeScript & Build Check:**
   - Lệnh chạy: `npx tsc --noEmit` và `npm run build` đảm bảo không có lỗi type hay lỗi build.

### Kiểm thử thủ công (Manual Verification)
1. **Chạy server local (`npm run dev`):**
   - Kiểm tra tạo DB & seed bộ đề (`npx prisma db push && npx prisma db seed`).
2. **Test luồng Ghi âm & Chấm điểm thực tế:**
   - Vào chế độ Luyện lẻ Part 1 & Part 2, ghi âm thật qua mic (thử 1 bài nói tốt và 1 bài cố tình nói ngập ngừng, sai ngữ pháp, nói ngắn < 30s ở Part 2).
   - Xác minh:
     - File WAV 16kHz được gửi lên thành công và phát lại được.
     - Kết quả trả về đầy đủ 4 tiêu chí, điểm phản ánh đúng chất lượng bài nói.
     - Bấm vào từ trên transcript hiện popup IPA/lỗi phát âm và tua đúng vị trí audio.
     - Lịch sử bài thi được lưu lại và hiển thị đúng trong `/history`.
