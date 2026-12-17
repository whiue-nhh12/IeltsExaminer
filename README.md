# IELTS Examiner (Speaking & Reading C1–C2)

Ứng dụng luyện thi **IELTS Speaking & Academic Reading** chạy local:
- **Chấm IELTS Speaking 4 tiêu chí** (FC, LR, GRA, PR), sửa lỗi chi tiết bằng tiếng Việt và viết bài mẫu **Band 7.5** kèm danh sách **Collocations** đáng học.
- **Chấm phát âm từng âm vị IPA & độ trôi chảy** hoàn toàn local bằng **OpenPronounce** (chạy trên GPU NVIDIA CUDA hoặc CPU, không cần tài khoản Azure).
- **Chuyển giọng nói thành chữ & chấm siêu tốc** qua **Groq** (`whisper-large-v3-turbo` + `openai/gpt-oss-120b` / `openai/gpt-oss-20b` / `qwen/qwen3.8-27b`), có tự động dự phòng sang **Gemini** nếu cấu hình.
- **Kho đề theo Part & Chủ đề (Topic)**, hỗ trợ nhập/crawl đề Forecast, **Chế độ Thử lại (Retry)** ngay sau nhận xét, **Sổ từ vựng Speaking theo chủ đề**, và **AI sinh từ vựng IELTS Reading C1–C2**.

---

## 1. Yêu cầu môi trường (Requirements)

- **Node.js:** `20.0` trở lên (khuyên dùng `20 LTS` hoặc `22+`) — đi kèm `npm`.
- **Python:** `3.10` – `3.13` (dùng cho dịch vụ chấm phát âm IPA `pronunciation-service`).
- **Phần cứng:**
  - Chạy tốt trên máy có **NVIDIA GPU** (từ 4–8 GB VRAM trở lên, CUDA 12.x) hoặc **CPU thường** (OpenPronounce tự chạy CPU nếu không có GPU).
  - Nếu không muốn chạy `pronunciation-service`, có thể đặt `PRONUNCIATION_API_URL="off"` trong `.env` (chỉ mất bảng soi IPA chi tiết từng từ).
- **API Key (miễn phí):**
  - **Groq API Key** *(khuyên dùng — miễn phí & nhanh ~3–5s)*: lấy tại [console.groq.com/keys](https://console.groq.com/keys).
  - **Gemini API Key** *(tuỳ chọn dự phòng)*: lấy tại [aistudio.google.com](https://aistudio.google.com/).

---

## 2. Cài đặt nhanh (1 lệnh)

### Windows (PowerShell)
```powershell
git clone https://github.com/whiue-nhh12/IeltsExaminer.git
cd IeltsExaminer
.\setup.ps1
```

### macOS / Linux
```bash
git clone https://github.com/whiue-nhh12/IeltsExaminer.git
cd IeltsExaminer
bash setup.sh
```

Script sẽ tự động tạo `.env`, cài package Node.js (`package.json`), khởi tạo SQLite + seed bộ đề mẫu, tạo `.venv` Python, tự nhận diện GPU NVIDIA để cài PyTorch CUDA (hoặc bản CPU) và cài `pronunciation-service/requirements.txt`.

---

## 3. Cài đặt thủ công (nếu không dùng script)

### Bước 1: Cài Frontend / Backend (Next.js + SQLite)
```bash
cp .env.example .env
npm install
npm run db:push
npm run db:seed
```

Mở file `.env` và điền API key của bạn:
```env
AI_PROVIDER="auto"
GROQ_API_KEY="gsk_..."
```

### Bước 2: Cài Local IPA Pronunciation Service (Python)
```bash
python -m venv pronunciation-service/.venv
```

Kích hoạt môi trường ảo và cài PyTorch + thư viện trong `pronunciation-service/requirements.txt`:

- **Windows (PowerShell) — Có GPU NVIDIA:**
  ```powershell
  pronunciation-service\.venv\Scripts\python.exe -m pip install torch --index-url https://download.pytorch.org/whl/cu126
  pronunciation-service\.venv\Scripts\python.exe -m pip install -r pronunciation-service\requirements.txt
  ```
- **Windows (PowerShell) — Chỉ có CPU (không GPU rời):**
  ```powershell
  pronunciation-service\.venv\Scripts\python.exe -m pip install torch --index-url https://download.pytorch.org/whl/cpu
  pronunciation-service\.venv\Scripts\python.exe -m pip install -r pronunciation-service\requirements.txt
  ```
- **macOS / Linux:**
  ```bash
  # Trên Linux không GPU thêm: --index-url https://download.pytorch.org/whl/cpu
  pronunciation-service/.venv/bin/python -m pip install -r pronunciation-service/requirements.txt
  ```

*(Lần chạy đầu tiên của `pronunciation-service`, OpenPronounce sẽ tự tải model Wav2Vec2 ~1.2 GB từ Hugging Face về cache trên máy).*

---

## 4. Chạy ứng dụng

Mở **2 cửa sổ terminal** tại thư mục gốc dự án:

- **Terminal 1 (Chạy AI chấm IPA local):**
  - Windows: `npm run pronunciation`
  - macOS / Linux: `pronunciation-service/.venv/bin/python pronunciation-service/server.py`
  *(Chờ hiện dòng `[OpenPronounce] INFO: Preload complete` là GPU/CPU đã sẵn sàng).*

- **Terminal 2 (Chạy web Next.js):**
  ```bash
  npm run dev
  ```

Sau đó mở trình duyệt tại: **http://localhost:3000**

---

## 5. Kiểm tra nhanh
```bash
npm test       # Chạy unit tests (Vitest)
npm run build  # Build bản production
```
