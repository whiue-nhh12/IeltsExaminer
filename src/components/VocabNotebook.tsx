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

type VocabItem = {
  id: string;
  phrase: string;
  kind: string;
  topic: string;
  meaningVi: string;
  example: string | null;
  part: number | null;
  sourceQuestion: string | null;
  mastered: boolean;
  createdAt: string;
};

type TopicSummary = {
  topic: string;
  count: number;
  masteredCount: number;
};

const kindMeta: Record<string, { label: string; style: string }> = {
  collocation: { label: "COLLOCATION", style: "border-obsidian bg-amber-300 text-obsidian" },
  idiom: { label: "IDIOM", style: "border-obsidian bg-coral-100 text-coral-800" },
  phrasal_verb: { label: "PHRASAL VERB", style: "border-obsidian bg-sky-100 text-sky-900" },
  vocab: { label: "VOCAB", style: "border-obsidian bg-emerald-100 text-emerald-900" },
  upgrade: { label: "UPGRADE", style: "border-obsidian bg-paper text-obsidian" },
};

function speakPhrase(text: string) {
  if (!text || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-GB";
  u.rate = 0.92;
  window.speechSynthesis.speak(u);
}

export default function VocabNotebook() {
  const [items, setItems] = useState<VocabItem[]>([]);
  const [topics, setTopics] = useState<TopicSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedTopic, setSelectedTopic] = useState<string>("ALL");
  const [selectedKind, setSelectedKind] = useState<string>("ALL");
  const [hideMastered, setHideMastered] = useState(false);
  const [search, setSearch] = useState("");

  const [adding, setAdding] = useState(false);
  const [newPhrase, setNewPhrase] = useState("");
  const [newKind, setNewKind] = useState<"collocation" | "idiom" | "phrasal_verb" | "vocab">("collocation");
  const [newTopic, setNewTopic] = useState("");
  const [newMeaning, setNewMeaning] = useState("");
  const [newExample, setNewExample] = useState("");
  const [savingNew, setSavingNew] = useState(false);

  const loadVocab = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/vocab");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tải sổ từ vựng.");
      setItems(Array.isArray(data.items) ? data.items : []);
      setTopics(Array.isArray(data.topics) ? data.topics : []);
      setTotalCount(Number(data.totalCount || 0));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải sổ từ vựng.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVocab();
  }, [loadVocab]);

  const groupedByTopic = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, VocabItem[]>();

    for (const item of items) {
      if (selectedTopic !== "ALL" && item.topic !== selectedTopic) continue;
      if (selectedKind !== "ALL" && item.kind !== selectedKind) continue;
      if (hideMastered && item.mastered) continue;
      if (q) {
        const hay = `${item.phrase} ${item.meaningVi} ${item.example || ""} ${item.topic}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      const key = item.topic || "General";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([topic, list]) => ({ topic, items: list }));
  }, [items, selectedTopic, selectedKind, hideMastered, search]);

  const masteredTotal = useMemo(() => items.filter((i) => i.mastered).length, [items]);

  async function toggleMastered(item: VocabItem) {
    const nextVal = !item.mastered;
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, mastered: nextVal } : x)));
    try {
      const res = await fetch("/api/vocab/" + item.id, {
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

  async function handleDelete(item: VocabItem) {
    if (!confirm(`Xóa "${item.phrase}" khỏi Sổ từ vựng?`)) return;
    try {
      const res = await fetch("/api/vocab/" + item.id, { method: "DELETE" });
      if (!res.ok) throw new Error("Xóa thất bại");
      await loadVocab();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Không thể xóa.");
    }
  }

  async function handleAddManual(e: React.FormEvent) {
    e.preventDefault();
    if (!newPhrase.trim() || !newMeaning.trim()) return;
    setSavingNew(true);
    try {
      const res = await fetch("/api/vocab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phrase: newPhrase.trim(),
          kind: newKind,
          topic: newTopic.trim() || (selectedTopic !== "ALL" ? selectedTopic : "General"),
          meaningVi: newMeaning.trim(),
          example: newExample.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể lưu.");
      setNewPhrase("");
      setNewMeaning("");
      setNewExample("");
      setAdding(false);
      await loadVocab();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Lưu thất bại.");
    } finally {
      setSavingNew(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 pb-20 pt-6 sm:px-6">
      <div className="mb-5 inline-flex flex-wrap gap-1.5 rounded-2xl border-2 border-obsidian bg-white p-1.5 shadow-[4px_4px_0px_#111318]">
        <Link
          href="/vocab"
          className="inline-flex items-center gap-1.5 rounded-xl bg-obsidian px-4 py-2 text-xs font-extrabold text-white"
        >
          <BookMarked size={14} /> Sổ từ Speaking
        </Link>
        <Link
          href="/reading-vocab"
          className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-neutral-600 hover:bg-paper hover:text-obsidian"
        >
          <BookOpenCheck size={14} /> Từ vựng Reading C1–C2
        </Link>
      </div>

      <header className="bento-dark rounded-[28px] p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-300 px-3 py-1 font-mono text-[11px] font-black uppercase text-obsidian">
              <BookMarked size={13} strokeWidth={2.5} /> VOCABULARY &amp; COLLOCATION NOTEBOOK
            </span>
            <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
              Sổ tay Collocations &amp; Từ vựng theo Chủ đề
            </h1>
            <p className="mt-1 text-sm text-neutral-300">
              Tự động gom nhóm theo Topic từ các bài mẫu Band 7.5 để bạn ôn lại nhanh trước giờ thi.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-center">
              <p className="font-mono text-2xl font-black tabular-nums text-white">{totalCount}</p>
              <p className="font-mono text-[10px] font-bold uppercase text-neutral-300">Đã lưu</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-center">
              <p className="font-mono text-2xl font-black tabular-nums text-mint-400">{masteredTotal}</p>
              <p className="font-mono text-[10px] font-bold uppercase text-neutral-300">Đã thuộc</p>
            </div>
          </div>
        </div>
      </header>

      {/* Filter Toolbar */}
      <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border-2 border-obsidian bg-white p-1.5 shadow-[4px_4px_0px_#111318]">
          {(
            [
              ["ALL", "Tất cả"],
              ["collocation", "Collocation"],
              ["idiom", "Idiom"],
              ["phrasal_verb", "Phrasal Verb"],
              ["vocab", "Từ vựng"],
              ["upgrade", "Nâng cấp"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSelectedKind(key)}
              className={
                "rounded-xl px-3 py-1.5 text-xs font-extrabold " +
                (selectedKind === key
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

          <div className="relative flex-1 sm:w-60 sm:flex-none">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm cụm từ, nghĩa tiếng Việt..."
              className="w-full rounded-xl border-2 border-obsidian/25 bg-white py-2 pl-8 pr-3 text-xs font-semibold text-obsidian placeholder:text-neutral-400 focus:border-obsidian focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold"
          >
            <Plus size={14} strokeWidth={2.6} />
            Thêm từ mới
          </button>
        </div>
      </div>

      {/* Inline manual add form */}
      {adding && (
        <form
          onSubmit={handleAddManual}
          className="bento-card mt-4 grid gap-3 rounded-2xl bg-amber-50/70 p-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input
            required
            value={newPhrase}
            onChange={(e) => setNewPhrase(e.target.value)}
            placeholder="Cụm từ / Collocation (vd: strike a balance)"
            className="rounded-xl border-2 border-obsidian bg-white px-3 py-2 text-xs font-bold text-obsidian"
          />
          <input
            required
            value={newMeaning}
            onChange={(e) => setNewMeaning(e.target.value)}
            placeholder="Nghĩa tiếng Việt"
            className="rounded-xl border-2 border-obsidian bg-white px-3 py-2 text-xs font-semibold text-obsidian"
          />
          <input
            list="vocab-topic-suggestions"
            value={newTopic}
            onChange={(e) => setNewTopic(e.target.value)}
            placeholder="Chủ đề (vd: Work or studies)"
            className="rounded-xl border-2 border-obsidian bg-white px-3 py-2 text-xs font-semibold text-obsidian"
          />
          <datalist id="vocab-topic-suggestions">
            {topics.map((t) => (
              <option key={t.topic} value={t.topic} />
            ))}
          </datalist>
          <select
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as any)}
            className="rounded-xl border-2 border-obsidian bg-white px-3 py-2 text-xs font-bold text-obsidian"
          >
            <option value="collocation">Collocation</option>
            <option value="idiom">Idiom</option>
            <option value="phrasal_verb">Phrasal Verb</option>
            <option value="vocab">Từ vựng</option>
          </select>
          <input
            value={newExample}
            onChange={(e) => setNewExample(e.target.value)}
            placeholder="Câu ví dụ tiếng Anh (không bắt buộc)"
            className="rounded-xl border-2 border-obsidian bg-white px-3 py-2 text-xs font-medium text-obsidian sm:col-span-2 lg:col-span-3"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="btn-ghost rounded-xl px-4 py-2 text-xs font-extrabold"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingNew}
              className="btn-dark inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold"
            >
              {savingNew && <LoaderCircle size={13} className="animate-spin" />}
              Lưu
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="mt-5 rounded-2xl border-2 border-coral-500 bg-coral-50 p-4 text-sm font-semibold text-coral-800">
          {error}
        </div>
      )}

      {/* 2-Column Layout: Topics Sidebar + Grouped Vocab Cards */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr] lg:items-start">
        <aside className="bento-card rounded-2xl p-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
          <div className="flex items-center justify-between px-2.5 pb-2 pt-1">
            <span className="font-mono text-[11px] font-black uppercase tracking-wider text-neutral-500">
              CHỦ ĐỀ ({topics.length})
            </span>
          </div>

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
            {topics.map((t) => {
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
        </aside>

        <section className="space-y-5">
          {loading ? (
            <div className="bento-card flex flex-col items-center justify-center gap-3 rounded-3xl py-20">
              <LoaderCircle size={28} className="animate-spin text-coral-500" />
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-neutral-500">
                Đang tải sổ từ vựng…
              </p>
            </div>
          ) : groupedByTopic.length === 0 ? (
            <div className="bento-card rounded-3xl p-10 text-center">
              <Sparkles size={32} className="mx-auto text-coral-500" />
              <p className="mt-3 text-lg font-black text-obsidian">Chưa có từ vựng nào phù hợp</p>
              <p className="mt-1.5 text-sm text-neutral-600">
                Sau khi luyện nói và xem tab <b>03 · Bài mẫu 7.5</b>, bạn có thể bấm{" "}
                <b>Lưu từ vựng</b> để cụm từ tự động xếp vào đúng chủ đề tại đây.
              </p>
              <Link
                href="/practice"
                className="btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold"
              >
                Vào luyện Speaking ngay
              </Link>
            </div>
          ) : (
            groupedByTopic.map((group) => (
              <article key={group.topic} className="bento-card rounded-3xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-obsidian/10 pb-3">
                  <h2 className="text-lg font-black tracking-tight text-obsidian">{group.topic}</h2>
                  <span className="rounded-lg border border-obsidian/20 bg-paper px-2.5 py-0.5 font-mono text-[11px] font-black text-obsidian">
                    {group.items.length} mục
                  </span>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {group.items.map((item) => {
                    const meta = kindMeta[item.kind] || kindMeta.collocation;
                    return (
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
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={"rounded-md border px-2 py-0.5 font-mono text-[10px] font-black " + meta.style}>
                                {meta.label}
                              </span>
                              {item.part && (
                                <span className="rounded-md border border-obsidian/20 bg-paper px-1.5 py-0.5 font-mono text-[10px] font-black text-neutral-600">
                                  Part {item.part}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => speakPhrase(item.phrase)}
                              title="Nghe phát âm"
                              className="rounded-lg border border-obsidian/20 bg-paper p-1.5 text-obsidian hover:bg-amber-100"
                            >
                              <Volume2 size={14} />
                            </button>
                          </div>

                          <p className="mt-2.5 text-base font-black tracking-tight text-obsidian">
                            {item.phrase}
                          </p>
                          <p className="mt-1 text-xs font-semibold text-coral-700">{item.meaningVi}</p>

                          {item.example && (
                            <p className="mt-2 rounded-xl bg-paper px-3 py-2 text-xs italic leading-5 text-neutral-700">
                              “{item.example}”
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
                            title="Xóa khỏi sổ từ vựng"
                            className="rounded-lg p-1.5 text-neutral-400 hover:bg-coral-50 hover:text-coral-600"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            ))
          )}
        </section>
      </div>
    </main>
  );
}
