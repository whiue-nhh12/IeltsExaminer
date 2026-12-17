"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookMarked,
  BookOpenCheck,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  LoaderCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Volume2,
} from "lucide-react";

type ReadingItem = {
  id: string;
  word: string;
  pos: string;
  ipa: string;
  cefr: "C1" | "C2";
  topic: string;
  meaningVi: string;
  synonyms: string[];
  readingContext: string;
  mastered: boolean;
  createdAt: string;
};

type TopicSummary = {
  topic: string;
  count: number;
  masteredCount: number;
  isStarter: boolean;
};

function speakWord(text: string) {
  if (!text || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-GB";
  u.rate = 0.9;
  window.speechSynthesis.speak(u);
}

export default function ReadingVocabLab() {
  const [items, setItems] = useState<ReadingItem[]>([]);
  const [topics, setTopics] = useState<TopicSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [selectedTopic, setSelectedTopic] = useState<string>("Environment & Climate");
  const [selectedCefr, setSelectedCefr] = useState<"ALL" | "C1" | "C2">("ALL");
  const [hideMastered, setHideMastered] = useState(false);
  const [search, setSearch] = useState("");

  const [genLevel, setGenLevel] = useState<"MIXED" | "C1" | "C2">("MIXED");
  const [genCount, setGenCount] = useState<number>(8);
  const [generating, setGenerating] = useState(false);

  const [customTopicInput, setCustomTopicInput] = useState("");
  const [customTopics, setCustomTopics] = useState<string[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/reading-vocab");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tải kho từ vựng Reading.");
      setItems(Array.isArray(data.items) ? data.items : []);
      setTopics(Array.isArray(data.topics) ? data.topics : []);
      setTotalCount(Number(data.totalCount || 0));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải kho từ vựng Reading.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const mergedTopics = useMemo(() => {
    const existingNames = new Set(topics.map((t) => t.topic));
    const extra: TopicSummary[] = customTopics
      .filter((name) => !existingNames.has(name))
      .map((name) => ({ topic: name, count: 0, masteredCount: 0, isStarter: false }));
    return [...topics, ...extra];
  }, [topics, customTopics]);

  const groupedByTopic = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, ReadingItem[]>();

    for (const item of items) {
      if (selectedTopic !== "ALL" && item.topic !== selectedTopic) continue;
      if (selectedCefr !== "ALL" && item.cefr !== selectedCefr) continue;
      if (hideMastered && item.mastered) continue;
      if (q) {
        const hay = `${item.word} ${item.meaningVi} ${item.synonyms.join(" ")} ${item.readingContext} ${item.topic}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      if (!map.has(item.topic)) map.set(item.topic, []);
      map.get(item.topic)!.push(item);
    }

    return Array.from(map.entries()).map(([topic, list]) => ({ topic, items: list }));
  }, [items, selectedTopic, selectedCefr, hideMastered, search]);

  const activeGenTopic =
    selectedTopic !== "ALL" ? selectedTopic : mergedTopics[0]?.topic || "Environment & Climate";

  const masteredTotal = useMemo(() => items.filter((i) => i.mastered).length, [items]);

  async function handleGenerate() {
    if (generating) return;
    setGenerating(true);
    setError(null);
    setToast(null);
    try {
      const res = await fetch("/api/reading-vocab/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: activeGenTopic,
          count: genCount,
          cefrLevel: genLevel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể sinh từ vựng Reading.");

      await loadData();
      setToast(
        `AI đã sinh và khớp thêm ${data.created} từ C1–C2 mới vào chủ đề "${activeGenTopic}"` +
          (data.skipped ? ` (đã lọc ${data.skipped} từ trùng).` : ".")
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sinh từ vựng thất bại.");
    } finally {
      setGenerating(false);
    }
  }

  function handleAddCustomTopic(e: React.FormEvent) {
    e.preventDefault();
    const clean = customTopicInput.trim();
    if (!clean) return;
    setCustomTopics((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    setSelectedTopic(clean);
    setCustomTopicInput("");
  }

  async function toggleMastered(item: ReadingItem) {
    const nextVal = !item.mastered;
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, mastered: nextVal } : x)));
    try {
      const res = await fetch("/api/reading-vocab/" + item.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mastered: nextVal }),
      });
      if (!res.ok) throw new Error("Cập nhật thất bại");
      setTopics((prev) =>
        prev.map((t) =>
          t.topic === item.topic
            ? { ...t, masteredCount: Math.max(0, t.masteredCount + (nextVal ? 1 : -1)) }
            : t
        )
      );
    } catch {
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, mastered: !nextVal } : x)));
    }
  }

  async function handleDelete(item: ReadingItem) {
    if (!confirm(`Xóa "${item.word}" khỏi kho Reading?`)) return;
    try {
      const res = await fetch("/api/reading-vocab/" + item.id, { method: "DELETE" });
      if (!res.ok) throw new Error("Xóa thất bại");
      await loadData();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Không thể xóa.");
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 pb-20 pt-6 sm:px-6">
      {/* Mode Switcher */}
      <div className="mb-5 inline-flex flex-wrap gap-1.5 rounded-2xl border-2 border-obsidian bg-white p-1.5 shadow-[4px_4px_0px_#111318]">
        <Link
          href="/vocab"
          className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-neutral-600 hover:bg-paper hover:text-obsidian"
        >
          <BookMarked size={14} /> Sổ từ Speaking
        </Link>
        <Link
          href="/reading-vocab"
          className="inline-flex items-center gap-1.5 rounded-xl bg-obsidian px-4 py-2 text-xs font-extrabold text-white"
        >
          <BookOpenCheck size={14} /> Từ vựng Reading C1–C2
        </Link>
      </div>

      {/* Header */}
      <header className="bento-dark rounded-[28px] p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-300 px-3 py-1 font-mono text-[11px] font-black uppercase text-obsidian">
              <BookOpenCheck size={13} strokeWidth={2.5} /> IELTS ACADEMIC READING · C1–C2 LEXICON
            </span>
            <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
              Từ vựng Reading C1–C2 theo Chủ đề
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-neutral-300">
              AI chỉ chọn các từ học thuật tần suất cao hay gặp và hay bị paraphrase trong đề thi{" "}
              <b>IELTS Academic Reading</b> (kèm đồng nghĩa &amp; câu ngữ cảnh). Mỗi lần bấm sinh thêm sẽ tự động lọc trùng và ghép vào list hiện tại.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-center">
              <p className="font-mono text-2xl font-black tabular-nums text-white">{totalCount}</p>
              <p className="font-mono text-[10px] font-bold uppercase text-neutral-300">Từ Reading</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-center">
              <p className="font-mono text-2xl font-black tabular-nums text-mint-400">{masteredTotal}</p>
              <p className="font-mono text-[10px] font-bold uppercase text-neutral-300">Đã thuộc</p>
            </div>
          </div>
        </div>
      </header>

      {/* AI Generator Bar */}
      <section className="bento-card mt-6 rounded-3xl bg-amber-50/75 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="font-mono text-[11px] font-black uppercase tracking-wider text-coral-600">
              AI READING GENERATOR · CHỦ ĐỀ ĐANG CHỌN: {activeGenTopic.toUpperCase()}
            </p>
            <p className="mt-1 text-xs font-medium text-neutral-700">
              Bấm sinh để AI tạo thêm từ C1/C2 mới (không trùng các từ đã có trong chủ đề này) và ghép thẳng vào danh sách bên dưới.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Chọn cấp độ CEFR"
              value={genLevel}
              onChange={(e) => setGenLevel(e.target.value as any)}
              className="rounded-xl border-2 border-obsidian bg-white px-3 py-2 text-xs font-extrabold text-obsidian"
            >
              <option value="MIXED">Mix C1 + C2</option>
              <option value="C1">Chỉ C1</option>
              <option value="C2">Chỉ C2</option>
            </select>

            <select
              aria-label="Số lượng từ muốn sinh"
              value={genCount}
              onChange={(e) => setGenCount(Number(e.target.value))}
              className="rounded-xl border-2 border-obsidian bg-white px-3 py-2 text-xs font-extrabold text-obsidian"
            >
              <option value={6}>+6 từ</option>
              <option value={8}>+8 từ</option>
              <option value={12}>+12 từ</option>
            </select>

            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-black"
            >
              {generating ? (
                <LoaderCircle size={15} className="animate-spin" />
              ) : (
                <Sparkles size={15} />
              )}
              {generating ? `Đang sinh từ cho ${activeGenTopic}…` : `AI sinh thêm từ (${activeGenTopic})`}
            </button>
          </div>
        </div>
      </section>

      {toast && (
        <div className="mt-4 flex items-center justify-between rounded-2xl border-2 border-obsidian bg-mint-500/15 px-4 py-2.5 text-xs font-bold text-obsidian">
          <span className="flex items-center gap-2">
            <Sparkles size={14} className="text-mint-700" /> {toast}
          </span>
          <button onClick={() => setToast(null)} className="font-mono text-[11px] underline">
            Đóng
          </button>
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-2xl border-2 border-coral-500 bg-coral-50 p-4 text-sm font-semibold text-coral-800">
          {error}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex items-center gap-1.5 rounded-2xl border-2 border-obsidian bg-white p-1.5 shadow-[3px_3px_0px_#111318]">
          {(
            [
              ["ALL", "Tất cả cấp độ"],
              ["C1", "CEFR C1"],
              ["C2", "CEFR C2"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSelectedCefr(key)}
              className={
                "rounded-xl px-3.5 py-1.5 text-xs font-extrabold " +
                (selectedCefr === key
                  ? "bg-obsidian text-white"
                  : "text-neutral-600 hover:bg-paper hover:text-obsidian")
              }
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHideMastered((v) => !v)}
            className={
              "inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-2 text-xs font-extrabold " +
              (hideMastered
                ? "border-obsidian bg-amber-300 text-obsidian shadow-[2px_2px_0px_#111318]"
                : "border-obsidian/25 bg-white text-neutral-700 hover:border-obsidian")
            }
          >
            {hideMastered ? <Eye size={14} /> : <EyeOff size={14} />}
            Ẩn từ đã thuộc
          </button>

          <div className="relative flex-1 sm:w-64 sm:flex-none">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm từ, nghĩa, từ đồng nghĩa..."
              className="w-full rounded-xl border-2 border-obsidian/25 bg-white py-2 pl-8 pr-3 text-xs font-semibold text-obsidian placeholder:text-neutral-400 focus:border-obsidian focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* 2-Column Content */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[250px_1fr] lg:items-start">
        <aside className="bento-card rounded-2xl p-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
          <p className="px-2.5 pb-2 pt-1 font-mono text-[11px] font-black uppercase tracking-wider text-neutral-500">
            CHỦ ĐỀ READING ({mergedTopics.length})
          </p>

          <ul className="space-y-1">
            <li>
              <button
                type="button"
                onClick={() => setSelectedTopic("ALL")}
                className={
                  "flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-extrabold " +
                  (selectedTopic === "ALL"
                    ? "bg-obsidian text-white"
                    : "text-neutral-700 hover:bg-paper hover:text-obsidian")
                }
              >
                <span>Tất cả chủ đề</span>
                <span className="font-mono text-[10px] opacity-80">{totalCount}</span>
              </button>
            </li>
            {mergedTopics.map((t) => {
              const active = selectedTopic === t.topic;
              const allDone = t.count > 0 && t.masteredCount >= t.count;
              return (
                <li key={t.topic}>
                  <button
                    type="button"
                    onClick={() => setSelectedTopic(t.topic)}
                    className={
                      "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold " +
                      (active
                        ? "bg-obsidian text-white"
                        : "text-neutral-700 hover:bg-paper hover:text-obsidian")
                    }
                  >
                    <span className="truncate">{t.topic}</span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {allDone && (
                        <CheckCircle2 size={13} className={active ? "text-mint-400" : "text-mint-600"} />
                      )}
                      <span className="font-mono text-[10px] opacity-75">{t.count}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <form onSubmit={handleAddCustomTopic} className="mt-3 border-t border-obsidian/10 pt-3">
            <label className="block px-1 font-mono text-[10px] font-black uppercase text-neutral-500">
              Thêm chủ đề riêng
            </label>
            <div className="mt-1.5 flex gap-1.5">
              <input
                value={customTopicInput}
                onChange={(e) => setCustomTopicInput(e.target.value)}
                placeholder="Vd: Marine Biology"
                className="min-w-0 flex-1 rounded-lg border border-obsidian/30 bg-paper px-2.5 py-1.5 text-xs font-semibold text-obsidian focus:border-obsidian focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Thêm chủ đề"
                className="rounded-lg border border-obsidian bg-amber-300 px-2 py-1.5 text-obsidian hover:bg-amber-400"
              >
                <Plus size={14} />
              </button>
            </div>
          </form>
        </aside>

        <section className="space-y-5">
          {loading ? (
            <div className="bento-card flex flex-col items-center justify-center gap-3 rounded-3xl py-20">
              <LoaderCircle size={28} className="animate-spin text-coral-500" />
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-neutral-500">
                Đang tải từ vựng Reading…
              </p>
            </div>
          ) : groupedByTopic.length === 0 ? (
            <div className="bento-card rounded-3xl p-10 text-center">
              <Sparkles size={34} className="mx-auto text-coral-500" />
              <h2 className="mt-3 text-lg font-black text-obsidian">
                Chủ đề &ldquo;{activeGenTopic}&rdquo; chưa có từ vựng nào
              </h2>
              <p className="mt-1.5 text-sm text-neutral-600">
                Bấm nút bên dưới để AI sinh ngay bộ từ vựng <b>C1–C2 hay gặp trong IELTS Reading</b> cho chủ đề này.
              </p>
              <button
                type="button"
                disabled={generating}
                onClick={handleGenerate}
                className="btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-3 text-xs font-black"
              >
                {generating ? <LoaderCircle size={15} className="animate-spin" /> : <Sparkles size={15} />}
                {generating ? "Đang sinh bằng AI…" : `Sinh ngay ${genCount} từ C1–C2 cho ${activeGenTopic}`}
              </button>
            </div>
          ) : (
            groupedByTopic.map((group) => (
              <article key={group.topic} className="bento-card rounded-3xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-obsidian/10 pb-3">
                  <h2 className="text-lg font-black tracking-tight text-obsidian">{group.topic}</h2>
                  <span className="rounded-lg border border-obsidian/20 bg-paper px-2.5 py-0.5 font-mono text-[11px] font-black text-obsidian">
                    {group.items.length} từ
                  </span>
                </div>

                <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
                  {group.items.map((item) => (
                    <div
                      key={item.id}
                      className={
                        "flex flex-col justify-between rounded-2xl border-2 p-4 transition-colors " +
                        (item.mastered
                          ? "border-emerald-300 bg-emerald-50/40"
                          : "border-obsidian/15 bg-white")
                      }
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={
                                "rounded-md border border-obsidian px-2 py-0.5 font-mono text-[10px] font-black " +
                                (item.cefr === "C2"
                                  ? "bg-coral-500 text-white"
                                  : "bg-amber-300 text-obsidian")
                              }
                            >
                              {item.cefr}
                            </span>
                            <span className="rounded-md border border-obsidian/20 bg-paper px-2 py-0.5 font-mono text-[10px] font-bold text-neutral-700">
                              {item.pos}
                            </span>
                            {item.ipa && (
                              <span className="font-mono text-[11px] font-semibold text-neutral-500">
                                {item.ipa}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => speakWord(item.word)}
                            title="Nghe phát âm"
                            className="rounded-lg border border-obsidian/20 bg-paper p-1.5 text-obsidian hover:bg-amber-100"
                          >
                            <Volume2 size={14} />
                          </button>
                        </div>

                        <p className="mt-2.5 text-lg font-black tracking-tight text-obsidian">
                          {item.word}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-coral-700">{item.meaningVi}</p>

                        {item.synonyms.length > 0 && (
                          <div className="mt-2.5">
                            <p className="font-mono text-[10px] font-black uppercase text-neutral-400">
                              PARAPHRASE HAY GẶP TRONG READING:
                            </p>
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              {item.synonyms.map((syn, idx) => (
                                <span
                                  key={idx}
                                  className="rounded-lg border border-obsidian/15 bg-paper px-2 py-0.5 text-[11px] font-bold text-obsidian"
                                >
                                  {syn}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {item.readingContext && (
                          <p className="mt-2.5 rounded-xl bg-paper px-3 py-2 text-xs italic leading-5 text-neutral-700">
                            “{item.readingContext}”
                          </p>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-obsidian/10 pt-2.5">
                        <button
                          type="button"
                          onClick={() => toggleMastered(item)}
                          className={
                            "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-extrabold " +
                            (item.mastered
                              ? "border-emerald-500 bg-emerald-100 text-emerald-900"
                              : "border-obsidian/25 bg-paper text-neutral-700 hover:border-obsidian")
                          }
                        >
                          {item.mastered ? <CheckCircle2 size={13} /> : <Circle size={13} />}
                          {item.mastered ? "Đã thuộc" : "Đánh dấu thuộc"}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          title="Xóa từ này"
                          className="rounded-lg p-1.5 text-neutral-400 hover:bg-coral-50 hover:text-coral-600"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))
          )}
        </section>
      </div>
    </main>
  );
}
