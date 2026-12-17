"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ClipboardPaste,
  Globe,
  LoaderCircle,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

type PreviewItem = {
  part: 1 | 2 | 3;
  topic: string;
  prompt: string;
  cueCardBullets: string[];
};

type Props = {
  open: boolean;
  defaultPart: 1 | 2 | 3;
  existingTopics: string[];
  onClose: () => void;
  onSaved: (summary: { created: number; skipped: number }) => void;
};

type Tab = "manual" | "paste" | "crawl";

export default function QuestionImporterModal({
  open,
  defaultPart,
  existingTopics,
  onClose,
  onSaved,
}: Props) {
  const [tab, setTab] = useState<Tab>("manual");
  const [part, setPart] = useState<1 | 2 | 3>(defaultPart);
  const [source, setSource] = useState<"custom" | "forecast">("custom");
  const [topic, setTopic] = useState("");
  const [promptText, setPromptText] = useState("");
  const [bulletsText, setBulletsText] = useState("");

  const [rawPaste, setRawPaste] = useState("");
  const [crawlUrl, setCrawlUrl] = useState("https://");
  const [useAi, setUseAi] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewItem[]>([]);

  if (!open) return null;

  async function handleManualSave() {
    const cleanTopic = topic.trim();
    const lines = promptText
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-•*\d.)\s]+/, "").trim())
      .filter(Boolean);

    if (!cleanTopic) {
      setError("Vui lòng nhập tên chủ đề (Topic).");
      return;
    }
    if (!lines.length) {
      setError("Vui lòng nhập ít nhất 1 câu hỏi.");
      return;
    }

    const bullets =
      part === 2
        ? bulletsText
            .split(/\r?\n/)
            .map((l) => l.replace(/^[-•*\s]+/, "").trim())
            .filter(Boolean)
        : [];

    const questions =
      part === 2
        ? [{ part, topic: cleanTopic, prompt: lines[0], cueCardBullets: bullets, source }]
        : lines.map((line) => ({
            part,
            topic: cleanTopic,
            prompt: line,
            cueCardBullets: [],
            source,
          }));

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questions }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể lưu câu hỏi.");
      setPromptText("");
      setBulletsText("");
      onSaved({ created: data.created || 0, skipped: data.skipped || 0 });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lưu câu hỏi thất bại.");
    } finally {
      setBusy(false);
    }
  }

  async function handleExtract(mode: "url" | "text") {
    setBusy(true);
    setError(null);
    setNotice(null);
    setPreview([]);
    try {
      const res = await fetch("/api/questions/crawl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          url: mode === "url" ? crawlUrl.trim() : undefined,
          rawText: mode === "text" ? rawPaste : undefined,
          defaultPart: part,
          useAi,
          save: false,
          source: "forecast",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể tách câu hỏi.");
        return;
      }
      setPreview(Array.isArray(data.items) ? data.items : []);
      if (data.warning) setNotice(data.warning);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi kết nối khi phân tích.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePreview() {
    if (!preview.length) return;
    setBusy(true);
    setError(null);
    try {
      let totalCreated = 0;
      let totalSkipped = 0;
      const chunkSize = 250;
      for (let i = 0; i < preview.length; i += chunkSize) {
        const batch = preview.slice(i, i + chunkSize).map((item) => ({
          part: item.part,
          topic: (item.topic || "General").trim().slice(0, 280),
          prompt: (item.prompt || "").trim().slice(0, 1900),
          cueCardBullets: Array.isArray(item.cueCardBullets)
            ? item.cueCardBullets.map((b) => String(b).trim()).filter(Boolean)
            : [],
          source: "forecast" as const,
        }));
        const res = await fetch("/api/questions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questions: batch }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Không thể lưu danh sách Forecast.");
        totalCreated += Number(data.created || 0);
        totalSkipped += Number(data.skipped || 0);
      }
      setPreview([]);
      setRawPaste("");
      onSaved({ created: totalCreated, skipped: totalSkipped });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lưu danh sách thất bại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Nạp câu hỏi & Crawl Forecast"
    >
      <div className="bento-card flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b-2 border-obsidian/15 bg-paper px-6 py-4">
          <div>
            <p className="font-mono text-[11px] font-black uppercase tracking-wider text-coral-600">
              QUESTION BANK IMPORTER
            </p>
            <h2 className="text-xl font-black tracking-tight text-obsidian">
              Nạp câu hỏi thêm & Crawl Forecast
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-xl border-2 border-obsidian bg-white p-2 text-obsidian hover:bg-coral-50"
          >
            <X size={18} strokeWidth={2.5} />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 border-b-2 border-obsidian/10 bg-white px-6 py-3">
          {(
            [
              ["manual", "Thêm câu thủ công", Plus],
              ["paste", "Dán nội dung từ web (luyennoi.com...)", ClipboardPaste],
              ["crawl", "Crawl URL Forecast công khai", Globe],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => {
                setTab(key);
                setError(null);
                setNotice(null);
              }}
              className={
                "inline-flex items-center gap-1.5 rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold " +
                (tab === key
                  ? "border-obsidian bg-obsidian text-white"
                  : "border-obsidian/20 bg-paper text-obsidian hover:border-obsidian")
              }
            >
              <Icon size={14} strokeWidth={2.5} />
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {error && (
            <div className="mb-4 rounded-2xl border-2 border-coral-500 bg-coral-50 p-3.5 text-xs font-semibold leading-5 text-coral-800">
              <p>{error}</p>
              {tab === "crawl" && (
                <button
                  onClick={() => {
                    setTab("paste");
                    setError(null);
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg border-2 border-obsidian bg-white px-3 py-1.5 text-xs font-black text-obsidian hover:bg-amber-100"
                >
                  <ClipboardPaste size={13} /> Chuyển sang tab Dán nội dung ngay
                </button>
              )}
            </div>
          )}

          {notice && (
            <div className="mb-4 rounded-2xl border-2 border-amber-400 bg-amber-50 p-3 text-xs font-semibold text-obsidian">
              {notice}
            </div>
          )}

          {/* Part selector shared across tabs */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-black uppercase text-neutral-500">
                {tab === "manual" ? "Chọn Part:" : "Part mặc định:"}
              </span>
              {([1, 2, 3] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPart(p)}
                  className={
                    "rounded-lg border-2 px-3 py-1 font-mono text-xs font-black " +
                    (part === p
                      ? "border-obsidian bg-amber-300 text-obsidian"
                      : "border-obsidian/20 bg-white text-neutral-600 hover:border-obsidian")
                  }
                >
                  Part {p}
                </button>
              ))}
            </div>

            {tab === "manual" ? (
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-black uppercase text-neutral-500">Lưu vào:</span>
                {(
                  [
                    ["custom", "Câu Bạn thêm"],
                    ["forecast", "Kho Forecast"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setSource(val)}
                    className={
                      "rounded-lg border-2 px-3 py-1 text-xs font-extrabold " +
                      (source === val
                        ? "border-obsidian bg-obsidian text-white"
                        : "border-obsidian/20 bg-white text-neutral-600")
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-obsidian">
                <input
                  type="checkbox"
                  checked={useAi}
                  onChange={(e) => setUseAi(e.target.checked)}
                  className="h-4 w-4 accent-coral-500"
                />
                <Sparkles size={13} className="text-coral-500" />
                Dùng AI tách Topic &amp; Part thông minh
              </label>
            )}
          </div>

          {tab === "manual" && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-neutral-600">
                  Chủ đề (Topic)
                </label>
                <input
                  list="existing-topics-list"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Ví dụ: Work or studies, Tidiness, Travelling..."
                  className="mt-1.5 w-full rounded-xl border-2 border-obsidian bg-white px-3.5 py-2.5 text-sm font-semibold text-obsidian focus:outline-none focus:ring-2 focus:ring-coral-500"
                />
                <datalist id="existing-topics-list">
                  {existingTopics.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-neutral-600">
                  {part === 2
                    ? "Đề Cue Card (Describe ...)"
                    : "Danh sách câu hỏi (có thể nhập nhiều dòng, mỗi dòng 1 câu)"}
                </label>
                <textarea
                  rows={part === 2 ? 3 : 6}
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  placeholder={
                    part === 2
                      ? "Describe a piece of technology you find useful."
                      : "Were you a tidy person when you were a child?\nDo you think it is possible for people to be tidy all the time?\nDo you like to keep things tidy?"
                  }
                  className="mt-1.5 w-full rounded-xl border-2 border-obsidian bg-white p-3.5 text-sm font-medium text-obsidian focus:outline-none focus:ring-2 focus:ring-coral-500"
                />
              </div>

              {part === 2 && (
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-neutral-600">
                    Ý gợi ý Cue Card — You should say (mỗi ý 1 dòng)
                  </label>
                  <textarea
                    rows={4}
                    value={bulletsText}
                    onChange={(e) => setBulletsText(e.target.value)}
                    placeholder={"what it is\nwhen you started using it\nhow you use it\nand explain why it is useful"}
                    className="mt-1.5 w-full rounded-xl border-2 border-obsidian bg-white p-3.5 text-sm font-medium text-obsidian focus:outline-none focus:ring-2 focus:ring-coral-500"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-ghost rounded-xl px-4 py-2.5 text-xs font-extrabold"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleManualSave}
                  className="btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold"
                >
                  {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}
                  Lưu câu hỏi
                </button>
              </div>
            </div>
          )}

          {tab === "paste" && (
            <div className="space-y-4">
              <div className="rounded-2xl border-2 border-obsidian/15 bg-paper p-3.5 text-xs leading-5 text-neutral-700">
                <b>Cách lấy nhanh từ luyennoi.com hoặc bộ đề PDF/Web:</b> Mở trang Forecast trên trình duyệt →
                bôi đen danh sách Topic &amp; câu hỏi (hoặc <code>Ctrl+A</code> → <code>Ctrl+C</code>) → dán vào ô dưới đây.
                Hệ thống tự lọc bỏ nút bấm, tách đúng từng <b>Topic</b>, <b>Part</b> và ý gợi ý <b>Cue Card</b>.
              </div>

              <textarea
                rows={8}
                value={rawPaste}
                onChange={(e) => setRawPaste(e.target.value)}
                placeholder={
                  "Work or studies\nWhat do you enjoy most about study or work?\nWhat do you dislike most about study or work?\n\nTidiness\nWere you a tidy person when you were a child?\nDo you like to keep things tidy?"
                }
                className="w-full rounded-xl border-2 border-obsidian bg-white p-3.5 font-mono text-xs leading-6 text-obsidian focus:outline-none focus:ring-2 focus:ring-coral-500"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy || !rawPaste.trim()}
                  onClick={() => handleExtract("text")}
                  className="btn-dark inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold"
                >
                  {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  Phân tích &amp; Xem trước
                </button>
              </div>
            </div>
          )}

          {tab === "crawl" && (
            <div className="space-y-4">
              <div className="rounded-2xl border-2 border-obsidian/15 bg-paper p-3.5 text-xs leading-5 text-neutral-700">
                Nhập đường dẫn một trang <b>IELTS Speaking Forecast công khai</b> để tự động quét chủ đề và câu hỏi.
                <br />
                <span className="text-neutral-500">
                  (Lưu ý: các trang yêu cầu đăng nhập như <code>luyennoi.com</code> chặn bot server — hãy dùng tab{" "}
                  <b>Dán nội dung từ web</b> bên cạnh để copy trực tiếp từ trình duyệt của bạn).
                </span>
              </div>

              <div className="flex gap-2">
                <input
                  type="url"
                  value={crawlUrl}
                  onChange={(e) => setCrawlUrl(e.target.value)}
                  placeholder="https://example.com/ielts-speaking-forecast-2026"
                  className="flex-1 rounded-xl border-2 border-obsidian bg-white px-3.5 py-2.5 text-sm font-medium text-obsidian focus:outline-none focus:ring-2 focus:ring-coral-500"
                />
                <button
                  type="button"
                  disabled={busy || !crawlUrl.trim()}
                  onClick={() => handleExtract("url")}
                  className="btn-dark inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold"
                >
                  {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Globe size={14} />}
                  Quét URL
                </button>
              </div>
            </div>
          )}

          {/* Preview extracted items for Paste / Crawl */}
          {preview.length > 0 && (tab === "paste" || tab === "crawl") && (
            <div className="mt-5 rounded-2xl border-2 border-obsidian bg-paper p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-obsidian">
                  <CheckCircle2 size={15} className="text-mint-600" />
                  Đã tách được {preview.length} câu hỏi
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSavePreview}
                  className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold"
                >
                  {busy ? <LoaderCircle size={13} className="animate-spin" /> : <Plus size={13} />}
                  Lưu {preview.length} câu vào kho Forecast
                </button>
              </div>

              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
                {preview.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-3 rounded-xl border border-obsidian/20 bg-white p-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-amber-300 px-1.5 py-0.5 font-mono text-[10px] font-black text-obsidian">
                          P{item.part}
                        </span>
                        <span className="font-bold text-coral-600">{item.topic}</span>
                      </div>
                      <p className="mt-1 font-semibold text-obsidian">{item.prompt}</p>
                      {item.cueCardBullets.length > 0 && (
                        <ul className="mt-1 list-disc pl-4 text-[11px] text-neutral-600">
                          {item.cueCardBullets.map((b, bi) => (
                            <li key={bi}>{b}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreview((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Xóa câu này khỏi danh sách xem trước"
                      className="rounded-lg p-1.5 text-neutral-400 hover:bg-coral-50 hover:text-coral-600"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
