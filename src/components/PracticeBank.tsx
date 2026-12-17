"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  Flame,
  LoaderCircle,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import QuestionImporterModal from "./QuestionImporterModal";

type BankQuestion = {
  id: string;
  part: 1 | 2 | 3;
  topic: string;
  prompt: string;
  cueCardBullets: string[];
  followUps: string[];
  source: "forecast" | "custom" | string;
  attemptCount: number;
  latestBand: number | null;
  bestBand: number | null;
};

type Counts = {
  part1: number;
  part2: number;
  part3: number;
  custom: number;
};

type BankTab = "part1" | "part2" | "part3" | "custom";

function bandBadgeClass(band: number) {
  if (band >= 7) return "border-obsidian bg-mint-500 text-white";
  if (band >= 5.5) return "border-obsidian bg-amber-300 text-obsidian";
  return "border-obsidian bg-coral-500 text-white";
}

export default function PracticeBank() {
  const router = useRouter();
  const [tab, setTab] = useState<BankTab>("part1");
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [counts, setCounts] = useState<Counts>({ part1: 0, part2: 0, part3: 0, custom: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingKey, setStartingKey] = useState<string | null>(null);

  const [hideAnswered, setHideAnswered] = useState(false);
  const [search, setSearch] = useState("");
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [importerOpen, setImporterOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const topicRefs = useRef<Record<string, HTMLElement | null>>({});

  const loadBank = useCallback(async (selectedTab: BankTab) => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ view: "bank" });
    if (selectedTab === "part1") params.set("part", "1");
    else if (selectedTab === "part2") params.set("part", "2");
    else if (selectedTab === "part3") params.set("part", "3");
    else params.set("source", "custom");

    try {
      const res = await fetch("/api/questions?" + params.toString());
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tải kho câu hỏi.");
      setQuestions(Array.isArray(data.questions) ? data.questions : []);
      if (data.counts) setCounts(data.counts);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải kho câu hỏi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBank(tab);
  }, [tab, loadBank]);

  const groupedTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, { topic: string; items: BankQuestion[]; allCompleted: boolean; practicedCount: number }>();

    for (const item of questions) {
      const matchesSearch =
        !q ||
        item.topic.toLowerCase().includes(q) ||
        item.prompt.toLowerCase().includes(q) ||
        item.cueCardBullets.some((b) => b.toLowerCase().includes(q));
      if (!matchesSearch) continue;
      if (hideAnswered && item.attemptCount > 0) continue;

      const key = item.topic;
      if (!map.has(key)) {
        map.set(key, { topic: key, items: [], allCompleted: true, practicedCount: 0 });
      }
      const bucket = map.get(key)!;
      bucket.items.push(item);
      if (item.attemptCount > 0) bucket.practicedCount++;
      else bucket.allCompleted = false;
    }

    return Array.from(map.values()).map((bucket) => ({
      ...bucket,
      allCompleted: bucket.items.length > 0 && bucket.allCompleted,
    }));
  }, [questions, search, hideAnswered]);

  useEffect(() => {
    if (groupedTopics.length > 0 && (!activeTopic || !groupedTopics.some((g) => g.topic === activeTopic))) {
      setActiveTopic(groupedTopics[0].topic);
    }
  }, [groupedTopics, activeTopic]);

  const allTopicNames = useMemo(
    () => Array.from(new Set(questions.map((q) => q.topic))).sort(),
    [questions]
  );

  async function startSession(
    key: string,
    mode: "FULL_TEST" | "PRACTICE_SINGLE" | "PRACTICE_TOPIC",
    questionSet: BankQuestion[]
  ) {
    if (!questionSet.length || startingKey) return;
    setStartingKey(key);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          questionSet: questionSet.slice(0, 30).map((q) => ({
            id: q.id,
            part: q.part,
            topic: q.topic,
            prompt: q.prompt,
            cueCardBullets: q.cueCardBullets || [],
            followUps: q.followUps || [],
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tạo phiên luyện tập.");
      router.push("/test/" + data.session.id);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Không thể bắt đầu luyện tập.");
      setStartingKey(null);
    }
  }

  async function startFullTest() {
    if (startingKey) return;
    setStartingKey("FULL_TEST");
    try {
      const qRes = await fetch("/api/questions?mode=full");
      const qData = await qRes.json();
      if (!qRes.ok) throw new Error(qData.error || "Không thể tải bộ đề Full Test.");
      const list = qData.questions || [];
      if (!list.length) throw new Error("Ngân hàng đề trống. Hãy chạy npm run db:seed trước.");
      const sRes = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "FULL_TEST", questionSet: list }),
      });
      const sData = await sRes.json();
      if (!sRes.ok) throw new Error(sData.error || "Không thể tạo phiên thi.");
      router.push("/test/" + sData.session.id);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Không thể bắt đầu Full Test.");
      setStartingKey(null);
    }
  }

  async function handleDeleteQuestion(id: string) {
    if (!confirm("Xóa câu hỏi này khỏi kho?")) return;
    try {
      const res = await fetch("/api/questions/" + id, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Không xóa được câu hỏi.");
      }
      await loadBank(tab);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Xóa thất bại.");
    }
  }

  function scrollToTopic(topicName: string) {
    setActiveTopic(topicName);
    const el = topicRefs.current[topicName];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const defaultModalPart: 1 | 2 | 3 = tab === "part2" ? 2 : tab === "part3" ? 3 : 1;

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 pb-20 pt-6 sm:px-6">
      {/* Top Toolbar: Part Tabs + Search + Filters + Actions */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="tablist"
          aria-label="Chọn phần luyện tập"
          className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border-2 border-obsidian bg-white p-1.5 shadow-[4px_4px_0px_#111318]"
        >
          {(
            [
              ["part1", "Luyện Part 1", counts.part1],
              ["part2", "Luyện Part 2", counts.part2],
              ["part3", "Luyện Part 3", counts.part3],
              ["custom", "Câu Bạn thêm", counts.custom],
            ] as [BankTab, string, number][]
          ).map(([key, label, count]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                role="tab"
                aria-selected={active}
                onClick={() => setTab(key)}
                className={
                  "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold sm:text-sm " +
                  (active
                    ? "bg-obsidian text-white"
                    : "text-neutral-600 hover:bg-paper hover:text-obsidian")
                }
              >
                {label}
                <span
                  className={
                    "rounded-md px-1.5 py-0.5 font-mono text-[10px] font-black tabular-nums " +
                    (active ? "bg-white/20 text-white" : "bg-paper text-neutral-600")
                  }
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHideAnswered((v) => !v)}
            className={
              "inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-2 text-xs font-extrabold " +
              (hideAnswered
                ? "border-obsidian bg-amber-300 text-obsidian shadow-[2px_2px_0px_#111318]"
                : "border-obsidian/25 bg-white text-neutral-700 hover:border-obsidian")
            }
          >
            {hideAnswered ? <Eye size={14} /> : <EyeOff size={14} />}
            Ẩn câu đã trả lời
          </button>

          <div className="relative flex-1 sm:w-52 sm:flex-none">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm câu hỏi..."
              className="w-full rounded-xl border-2 border-obsidian/25 bg-white py-2 pl-8 pr-3 text-xs font-semibold text-obsidian placeholder:text-neutral-400 focus:border-obsidian focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setImporterOpen(true)}
            className="btn-ghost inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold"
          >
            <Plus size={14} strokeWidth={2.6} />
            Nạp / Crawl đề
          </button>

          <button
            type="button"
            disabled={Boolean(startingKey)}
            onClick={startFullTest}
            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold"
          >
            {startingKey === "FULL_TEST" ? (
              <LoaderCircle size={14} className="animate-spin" />
            ) : (
              <Flame size={14} strokeWidth={2.5} />
            )}
            Full Test 3 Part
          </button>
        </div>
      </div>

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
        <div className="mt-5 rounded-2xl border-2 border-coral-500 bg-coral-50 p-4 text-sm font-semibold text-coral-800">
          {error}
        </div>
      )}

      {/* Main 2-column Topic Sidebar + Topic Cards */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr] lg:items-start">
        {/* Left Topic Sidebar */}
        <aside className="bento-card rounded-2xl p-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
          <div className="flex items-center justify-between px-2.5 pb-2 pt-1">
            <span className="font-mono text-[11px] font-black uppercase tracking-wider text-neutral-500">
              {tab === "custom" ? "CÂU BẠN THÊM" : "FORECAST"}
            </span>
            <span className="font-mono text-[10px] font-bold text-neutral-400">
              {groupedTopics.length} chủ đề
            </span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-10 text-neutral-400">
              <LoaderCircle size={20} className="animate-spin" />
            </div>
          ) : groupedTopics.length === 0 ? (
            <p className="px-2.5 py-6 text-center text-xs text-neutral-500">Không có chủ đề phù hợp.</p>
          ) : (
            <ul className="space-y-1">
              {groupedTopics.map((group) => {
                const isActive = activeTopic === group.topic;
                return (
                  <li key={group.topic}>
                    <button
                      type="button"
                      onClick={() => scrollToTopic(group.topic)}
                      className={
                        "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold " +
                        (isActive
                          ? "bg-obsidian text-white"
                          : "text-neutral-700 hover:bg-paper hover:text-obsidian")
                      }
                    >
                      <span className="truncate">{group.topic}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {group.allCompleted && (
                          <CheckCircle2
                            size={14}
                            className={isActive ? "text-mint-400" : "text-mint-600"}
                          />
                        )}
                        <span
                          className={
                            "font-mono text-[10px] " + (isActive ? "text-neutral-300" : "text-neutral-400")
                          }
                        >
                          {group.items.length}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Right Topic Cards */}
        <section className="space-y-4">
          {loading ? (
            <div className="bento-card flex flex-col items-center justify-center gap-3 rounded-3xl py-20">
              <LoaderCircle size={28} className="animate-spin text-coral-500" />
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-neutral-500">
                Đang tải danh sách chủ đề…
              </p>
            </div>
          ) : groupedTopics.length === 0 ? (
            <div className="bento-card rounded-3xl p-10 text-center">
              <p className="text-lg font-black text-obsidian">
                {tab === "custom" ? "Bạn chưa thêm câu hỏi nào" : "Không tìm thấy câu hỏi nào"}
              </p>
              <p className="mt-1.5 text-sm text-neutral-600">
                {tab === "custom"
                  ? "Bấm nút Nạp / Crawl đề để thêm câu hỏi riêng hoặc dán bộ đề Forecast từ luyennoi.com."
                  : "Thử bỏ lọc 'Ẩn câu đã trả lời', xóa từ khóa tìm kiếm, hoặc nạp thêm bộ đề Forecast mới."}
              </p>
              <button
                type="button"
                onClick={() => setImporterOpen(true)}
                className="btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold"
              >
                <Plus size={14} /> Nạp câu hỏi / Crawl Forecast
              </button>
            </div>
          ) : (
            groupedTopics.map((group) => {
              const isSelected = activeTopic === group.topic;
              const topicBusy = startingKey === "TOPIC:" + group.topic;
              return (
                <article
                  key={group.topic}
                  ref={(el) => {
                    topicRefs.current[group.topic] = el;
                  }}
                  className={
                    "scroll-mt-24 rounded-3xl border-2 bg-white p-5 transition-shadow " +
                    (isSelected
                      ? "border-obsidian shadow-[5px_5px_0px_#ff4d2d]"
                      : "border-obsidian/80 shadow-[4px_4px_0px_#111318]")
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-obsidian/10 pb-3.5">
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-lg font-black tracking-tight text-obsidian">{group.topic}</h2>
                      {group.allCompleted && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-obsidian bg-mint-500/15 px-2 py-0.5 font-mono text-[10px] font-black text-emerald-800">
                          <CheckCircle2 size={12} /> Đã luyện hết
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(startingKey)}
                      onClick={() => startSession("TOPIC:" + group.topic, "PRACTICE_TOPIC", group.items)}
                      className="btn-ghost inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold"
                    >
                      {topicBusy ? (
                        <LoaderCircle size={13} className="animate-spin" />
                      ) : (
                        <Play size={13} fill="currentColor" />
                      )}
                      Luyện topic này ({group.items.length})
                    </button>
                  </div>

                  <div className="mt-2 divide-y divide-obsidian/10">
                    {group.items.map((item) => {
                      const rowBusy = startingKey === "Q:" + item.id;
                      return (
                        <div
                          key={item.id}
                          className="group flex items-center justify-between gap-3 py-3 first:pt-2 last:pb-1"
                        >
                          <button
                            type="button"
                            disabled={Boolean(startingKey)}
                            onClick={() => startSession("Q:" + item.id, "PRACTICE_SINGLE", [item])}
                            className="flex min-w-0 flex-1 items-center gap-3.5 rounded-xl p-1.5 text-left hover:bg-paper"
                          >
                            {/* Band badge or empty circle */}
                            {item.latestBand !== null ? (
                              <span
                                className={
                                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 font-mono text-xs font-black tabular-nums " +
                                  bandBadgeClass(item.latestBand)
                                }
                                title={`Band gần nhất: ${item.latestBand.toFixed(1)}`}
                              >
                                {item.latestBand.toFixed(1)}
                              </span>
                            ) : (
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-obsidian/25 bg-paper font-mono text-[10px] font-bold text-neutral-400 group-hover:border-coral-500">
                                {rowBusy ? <LoaderCircle size={14} className="animate-spin" /> : "—"}
                              </span>
                            )}

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                {tab === "custom" && (
                                  <span className="rounded-md bg-amber-300 px-1.5 py-0.5 font-mono text-[10px] font-black text-obsidian">
                                    Part {item.part}
                                  </span>
                                )}
                                <p className="text-sm font-bold leading-snug text-obsidian group-hover:text-coral-600">
                                  {item.prompt}
                                </p>
                              </div>

                              {item.part === 2 && item.cueCardBullets.length > 0 && (
                                <p className="mt-1 truncate text-xs text-neutral-500">
                                  You should say: {item.cueCardBullets.join(" · ")}
                                </p>
                              )}

                              {item.attemptCount > 0 && (
                                <p className="mt-1 font-mono text-[11px] font-semibold text-neutral-500">
                                  Đã luyện {item.attemptCount} lần
                                  {item.bestBand !== null && item.bestBand !== item.latestBand
                                    ? ` · Cao nhất ${item.bestBand.toFixed(1)}`
                                    : ""}
                                </p>
                              )}
                            </div>

                            <ChevronRight
                              size={17}
                              className="shrink-0 text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:text-obsidian"
                            />
                          </button>

                          {item.source === "custom" && (
                            <button
                              type="button"
                              onClick={() => handleDeleteQuestion(item.id)}
                              title="Xóa câu hỏi tự thêm"
                              className="rounded-lg p-2 text-neutral-400 hover:bg-coral-50 hover:text-coral-600"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })
          )}
        </section>
      </div>

      <QuestionImporterModal
        open={importerOpen}
        defaultPart={defaultModalPart}
        existingTopics={allTopicNames}
        onClose={() => setImporterOpen(false)}
        onSaved={({ created, skipped }) => {
          setToast(
            `Đã thêm ${created} câu hỏi mới` + (skipped ? ` (bỏ qua ${skipped} câu trùng).` : ".")
          );
          void loadBank(tab);
        }}
      />
    </main>
  );
}
