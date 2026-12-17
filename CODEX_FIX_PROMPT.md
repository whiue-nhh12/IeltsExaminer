# Yêu cầu rà soát và sửa lỗi cho Codex

Hãy tiếp tục từ trạng thái code hiện tại trong dự án IELTS Speaking AI Grader. Đọc code và lockfile trước khi sửa; một số mục trong `FIX_PLAN.md` đã được triển khai. Không áp dụng lại máy móc hoặc hoàn tác các sửa đổi đã có. Chỉ sửa các vấn đề còn tồn tại và xác nhận được từ code.

## Nguyên tắc

- Giữ Next.js App Router, Prisma, SQLite và Vitest hiện tại. Không đổi schema database hay nâng major dependency nếu không cần cho một lỗi đã xác nhận.
- Không xóa hoặc ghi đè `.env`, database, audio hay dữ liệu lịch sử. Không in API key hoặc nội dung bí mật ra log.
- Khi có lỗi lưu DB, chỉ xóa WAV nếu chắc chắn chưa có `Attempt` nào tham chiếu đến file đó. Nếu attempt đã lưu mà bước hoàn tất session lỗi, phải giữ file và làm luồng hoàn tất có thể retry an toàn.
- Dùng typings/runtime của đúng phiên bản package trong lockfile; không suy luận API chỉ từ ví dụ cũ hoặc từ SDK khác ngôn ngữ.
- Thêm test cho hành vi thay đổi. Không gọi Azure/Gemini có tính phí hoặc gửi audio người dùng thật trong lúc kiểm thử; dùng mock cho các tích hợp ngoài.

### Những tiền đề cần hiểu đúng

- Transcript không bị mất chỉ vì `ResultSchema` loại field lạ: code cũ vẫn đọc transcript từ JSON thô ở examiner. Đây là lỗi không nhất quán giữa response schema và result schema; vẫn cần schema riêng để kiểm tra hợp đồng dữ liệu.
- Các câu Part 3 trong ngân hàng seed có `id`. Câu follow-up AI mới có thể không có `id`, nhưng timer chỉ áp dụng cho Part 2. Reset theo index/part là cách ổn định hơn, không phải bằng chứng timer Part 3 bị lỗi.
- Danh sách từ CEFR trong dự án không phải Oxford 3000/5000. Không gắn tên Oxford cho danh sách tự tạo.

## 1. Sửa Azure Pronunciation Assessment
**File:** `src/lib/grading/azurePronunciation.ts`, `src/lib/grading/orchestrator.ts`

Trong lockfile hiện tại, `microsoft-cognitiveservices-speech-sdk` được resolve thành `1.53.0`. Typings và runtime của phiên bản này khai báo `enableProsodyAssessment` là setter và không khai báo `PronunciationAssessmentConfig.close()`. Code hiện gọi `pa.enableProsodyAssessment()` và `pa.close()`, có thể ném `TypeError`; lỗi trong `finish()` còn có thể khiến Promise không resolve.

- Kiểm tra lại phiên bản thực tế và sửa theo API đúng của package đã cài: với phiên bản hiện tại dùng `pa.enableProsodyAssessment = true` và bỏ `pa.close()`. Microsoft Learn hiện có ví dụ JavaScript dùng dạng method; nếu khác với package trong lockfile, kiểm tra typings và runtime đã resolve thay vì khẳng định một dạng áp dụng cho mọi phiên bản.
- Dọn `SpeechRecognizer` và `AudioConfig` đúng một lần, an toàn cả khi callback lỗi hoặc hủy. Không gọi method không có trong typings.
- Nếu Azure đã được cấu hình nhưng `assess()` lỗi, ghi cảnh báo ngắn để chẩn đoán; không log key, audio, transcript hay toàn bộ payload. Nếu Azure chưa cấu hình thì tiếp tục chế độ Gemini-only mà không báo lỗi giả.
- Có test/mocked check để xác nhận fallback khi Azure lỗi và chỉ hoàn tất Promise một lần.

## 2. Đồng bộ Gemini response, upload và prompt
**File:** `src/lib/grading/schema.ts`, `src/lib/grading/geminiExaminer.ts`, `src/lib/grading/rubricPrompts.ts`, `src/lib/grading/orchestrator.ts`

### Schema và chuẩn hóa

`ResultSchema` yêu cầu band theo nấc 0.5 và `actionPlan` từ 1 đến 5 mục. JSON Schema gửi cho Gemini hiện chỉ giới hạn band từ 0 đến 9 và chưa giới hạn số mục, nên Gemini có thể trả dữ liệu mà Zod từ chối.

- Làm cho response schema và Zod nhất quán. Không thêm `multipleOf`, numeric `enum` hay từ khóa JSON Schema khác nếu Gemini Interactions API hiện tại không hỗ trợ chúng.
- Trước khi parse nghiêm ngặt, chuẩn hóa các band chỉ khi đó là số hữu hạn trong khoảng 0–9; làm tròn đến nấc 0.5 và tính lại `overall` từ bốn tiêu chí. Giá trị thiếu, không phải số hoặc ngoài khoảng phải được retry có giới hạn hoặc trả lỗi chấm điểm rõ ràng, không tự bịa điểm.
- Giới hạn `actionPlan` tối đa 5 mục; nếu rỗng hoặc sai kiểu thì retry một lần có giới hạn hoặc trả lỗi rõ ràng. Không lưu kết quả thiếu nội dung. Chỉ thêm `minItems`/`maxItems` vào request schema nếu request đó đã được kiểm tra tương thích với Gemini Interactions API.
- Giữ `ResultSchema` nghiêm ngặt cho dữ liệu lưu và tạo schema response riêng có `transcript`. Test cả kết quả hợp lệ, band như `6.3`, điểm ngoài khoảng, action plan quá dài/rỗng và transcript.

### Trạng thái file Gemini

Gemini Files API có các trạng thái `PROCESSING`, `ACTIVE` và `FAILED`; file đang `PROCESSING` chưa dùng được để inference.

- Sau `ai.files.upload`, nếu trạng thái là `PROCESSING`, poll `ai.files.get({ name })` theo khoảng nghỉ và deadline hữu hạn. Tiếp tục khi `ACTIVE`; trả lỗi rõ ràng khi `FAILED` hoặc quá thời gian.
- Bọc toàn bộ phần sau upload trong `try/finally` để xóa file Gemini kể cả khi polling hoặc tạo interaction thất bại. Nếu upload chưa trả về file thì không gọi delete.
- Không thêm fallback base64 tự động cho audio lớn; chỉ cân nhắc nếu giới hạn kích thước, memory và cách gửi đã được kiểm tra.

### Payload Azure gửi cho Gemini

Không gửi toàn bộ `azure.raw` vào prompt: payload có thể chứa phoneme của mọi từ và làm prompt phình lớn. Giữ payload thô trong `Attempt.azureAssessmentJson` để trang kết quả hiển thị IPA, nhưng tạo `summarizeForExaminer()` để chỉ gửi điểm tổng hợp và tối đa 20 từ có `AccuracyScore < 75`, kèm lỗi và phoneme điểm thấp liên quan. Xử lý payload thiếu hoặc sai cấu trúc mà không làm hỏng chấm Gemini.

## 3. Audio và chỉ số fluency
**File:** `src/lib/audio/wavEncoder.ts`, `src/lib/grading/fluencyAnalyzer.ts`, `src/lib/grading/orchestrator.ts`

### Resample WAV

`wavEncoder.ts` hiện lấy mẫu bằng `Math.floor(i * ratio)`, tức bỏ mẫu khi hạ sample rate và không có bộ lọc anti-aliasing. Cải thiện resampling để giảm méo dải cao, nhưng giữ đầu ra mono PCM 16 kHz/16-bit với header WAV chính xác. Có thể dùng `OfflineAudioContext` nếu đã kiểm tra tương thích với trình duyệt mục tiêu. Đóng `AudioContext` trong `finally`, kể cả khi decode hoặc encode lỗi. Thêm test cho sample rate, số kênh, độ dài và header; không khẳng định một lỗi phát âm cụ thể đã được sửa nếu chưa đo.

### Fluency và dữ liệu pause

- Phân biệt “không có timestamp” với “có timestamp và không có pause”: truyền `null` khi Azure không cung cấp word timestamps, còn mảng rỗng chỉ dùng khi timestamps có sẵn nhưng không có khoảng ngắt. Trả `hasTimingMetrics` và giá trị pause dạng `null` khi không đo được; UI phải hiện N/A thay vì 0.
- Định nghĩa rõ WPM. Mặc định `wpm` là tốc độ từ được nói và tính cả filler; nếu cần tốc độ từ nội dung, thêm `contentWpm` loại filler và đặt nhãn rõ. Không âm thầm đổi nghĩa của `wordCount`/`wpm`.
- Giữ danh sách filler có độ chính xác hợp lý; không mặc định coi mọi từ `like` là filler vì từ này cũng có thể mang nghĩa thông thường.
- Bổ sung nhận diện cụm từ lặp liền kề, ví dụ `I think I think`, nhưng tránh đếm trùng các cụm chồng lấn. Giữ tương thích với trường `repeatedWords` hoặc thêm trường riêng.
- Bộ từ CEFR hiện là danh sách gọn do dự án tự quản, không phải Oxford 3000/5000. Hiển thị là ước lượng và độ phủ; không gắn nhãn Oxford nếu không thêm đúng bộ dữ liệu được phép sử dụng.

## 4. Luồng luyện tập, API và trang kết quả
**File:** `src/components/PracticeRoom.tsx`, `src/components/AudioRecorder.tsx`, `src/app/api/attempts/grade/route.ts`, `src/app/api/sessions/route.ts`, `src/app/results/[sessionId]/page.tsx`, `src/app/history/page.tsx`

- Trong `PracticeRoom.begin()`, kiểm tra `res.ok`, cấu trúc JSON và mảng câu hỏi cho cả hai request `/api/questions`; hiện lỗi 503 có thể bị xử lý như thể câu hỏi tồn tại.
- Khi timer Part 2 kết thúc mà chưa có file ghi âm, hiện nút thử lại có hành vi rõ ràng (ví dụ bắt đầu lượt nói mới với timer được reset). Không để người học ở trạng thái không thể ghi và không thể nộp. Vẫn dừng bản ghi đang chạy khi hết giờ, hỗ trợ retake và reset state theo index câu.
- Trong `AudioRecorder`, thu hồi object URL khi thay câu, retake và unmount; dừng media tracks, timer, animation frame và AudioContext khi cleanup. Không để cleanup làm callback `onReady` chạy hai lần.
- Ở `api/attempts/grade`, xử lý riêng lỗi trước và sau khi tạo `Attempt`: xóa WAV chỉ khi chưa được tham chiếu; nếu lưu attempt thành công thì giữ file. Bảo đảm retry/finalize không tạo attempt trùng hoặc báo thất bại cho một attempt đã lưu.
- `GET /api/sessions` chỉ phục vụ `/history`, nhưng hiện tải toàn bộ attempts cùng Azure JSON. Trả các trường lịch sử cần thiết và `_count.attempts`; cập nhật UI đọc count này để tránh truyền payload lớn.
- Trang kết quả cần trạng thái loading, lỗi/404 và nút quay lại; không để loading vô hạn nếu fetch thất bại hoặc session không tồn tại.
- Nếu `hasTimingMetrics` là false, hiện N/A cho pause. Bổ sung `strengths` trong feedback và `errorType`/`bandImpact` trong tab sửa lỗi nếu có dữ liệu.
- Tua tới từ cần dùng `Offset / 10_000_000`. Có thể tự dừng sau `Duration` của từ để người học nghe đoạn ngắn; xử lý click liên tục và cleanup timer. Audio control hiện có đã phát được toàn bộ câu trả lời nên không thêm nút phát toàn bài trùng chức năng. TTS cho từ là cải tiến tùy chọn và phải ghi rõ đây là giọng tổng hợp tham khảo.

## 5. Kiểm thử và báo cáo

- Bổ sung unit tests cho normalizer Gemini, action plan, trạng thái file/mock polling, Azure fallback, phân biệt thiếu timestamps với pause bằng 0, định nghĩa WPM, repeated phrases và resampling nếu có thể test ổn định.
- Chạy:
  ```powershell
  npm test
  npx tsc --noEmit
  npm run build
  ```
- Kiểm tra endpoint Full Test tạo đủ 4 câu Part 1, 1 cue card Part 2 và 3 câu Part 3 liên quan/fallback. Kiểm tra lỗi fetch hiển thị được trên giao diện.
- Không tuyên bố đã kiểm thử microphone hoặc Azure/Gemini thật nếu chỉ chạy unit tests/build. Cuối cùng báo cáo các file đã sửa, kiểm tra đã chạy, vấn đề còn lại và mọi giới hạn do không có credentials/trình duyệt.
