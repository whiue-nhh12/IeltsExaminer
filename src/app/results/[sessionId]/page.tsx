"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Volume2,
  X,
} from "lucide-react";
import AudioRecorder from "@/components/AudioRecorder";
import WordInspectorPopover from "@/components/WordInspectorPopover";

type Tab = "overview" | "corrections" | "sample";

const vocabKindMeta: Record<string, { label: string; style: string }> = {
  collocation: { label: "COLLOCATION", style: "border-obsidian bg-amber-300 text-obsidian" },
  idiom: { label: "IDIOM", style: "border-obsidian bg-coral-100 text-coral-800" },
  phrasal_verb: { label: "PHRASAL VERB", style: "border-obsidian bg-sky-100 text-sky-900" },
  vocab: { label: "VOCAB", style: "border-obsidian bg-emerald-100 text-emerald-900" },
  upgrade: { label: "UPGRADE", style: "border-obsidian bg-paper text-obsidian" },
};

function vocabKey(topic: string, phrase: string) {
  return `${topic.trim().toLowerCase()}::${phrase.trim().toLowerCase()}`;
}

function speakPhrase(text: string) {
  if (!text || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-GB";
  u.rate = 0.92;
  window.speechSynthesis.speak(u);
}

const criteria = [
  ["Fluency & Coherence", "fluencyCoherence", "FC", "bg-coral-500"],
  ["Lexical Resource", "lexicalResource", "LR", "bg-amber-400"],
  ["Grammatical Range", "grammaticalRange", "GRA", "bg-sky-500"],
  ["Pronunciation", "pronunciation", "PR", "bg-mint-500"],
] as const;

const errorTypeMeta: Record<string, { label: string; style: string }> = {
  grammar: { label: "GRAMMAR", style: "border-obsidian bg-coral-100 text-coral-700" },
  vocabulary: { label: "VOCAB", style: "border-obsidian bg-sky-100 text-sky-800" },
  coherence: { label: "COHERENCE", style: "border-obsidian bg-amber-200 text-obsidian" },
  pronunciation: { label: "IPA / PRON", style: "border-obsidian bg-emerald-100 text-emerald-800" },
};

function getBandTier(band: number | null) {
  if (band === null) return "Chưa chấm";
  if (band >= 8.5) return "Expert User";
  if (band >= 7.5) return "Very Good User";
  if (band >= 6.5) return "Good User";
  if (band >= 5.5) return "Competent User";
  return "Developing User";
}

const chartPoint = (value: number, index: number) => {
  const angle = -Math.PI / 2 + (index * Math.PI) / 2;
  const radius = (74 * Math.max(0, Math.min(9, value))) / 9;
  return `${130 + Math.cos(angle) * radius},${105 + Math.sin(angle) * radius}`;
};

function RadarChart({ scores }: { scores: any }) {
  const values = criteria.map(([, key]) => Number(scores?.[key] || 0));
  const points = values.map(chartPoint).join(" ");
  const levels = [3, 6, 9];

  return (
    <svg
      aria-label="Biểu đồ Radar 4 tiêu chí IELTS"
      role="img"
      viewBox="0 0 260 210"
      className="mx-auto h-56 w-full max-w-sm"
    >
      {levels.map((level) => (
        <g key={level}>
          <polygon
            points={values.map((_, i) => chartPoint(level, i)).join(" ")}
            fill="none"
            stroke="#d6d3c9"
            strokeWidth="1.2"
          />
          <text x="134" y={105 - (74 * level) / 9 + 3} fontSize="8" fill="#737373" fontFamily="monospace">
            {level}
          </text>
        </g>
      ))}
      {values.map((_, i) => {
        const [x, y] = chartPoint(9, i).split(",");
        return <line key={i} x1="130" y1="105" x2={x} y2={y} stroke="#d6d3c9" />;
      })}
      <polygon points={points} fill="rgba(255,77,45,0.22)" stroke="#FF4D2D" strokeWidth="2.6" />
      {values.map((v, i) => {
        const [x, y] = chartPoint(v, i).split(",");
        return <circle key={i} cx={x} cy={y} r="4.5" fill="#111318" stroke="#FF4D2D" strokeWidth="2" />;
      })}
      <text x="130" y="16" textAnchor="middle" fontSize="11" fontWeight="800" fill="#111318" fontFamily="monospace">
        FC {scores?.fluencyCoherence ?? "—"}
      </text>
      <text x="252" y="109" textAnchor="end" fontSize="11" fontWeight="800" fill="#111318" fontFamily="monospace">
        LR {scores?.lexicalResource ?? "—"}
      </text>
      <text x="130" y="202" textAnchor="middle" fontSize="11" fontWeight="800" fill="#111318" fontFamily="monospace">
        GRA {scores?.grammaticalRange ?? "—"}
      </text>
      <text x="8" y="109" fontSize="11" fontWeight="800" fill="#111318" fontFamily="monospace">
        PR {scores?.pronunciation ?? "—"}
      </text>
    </svg>
  );
}

export default function Results() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [selected, setSelected] = useState<{ attemptId: string; word: any } | null>(null);
  const [savedVocabKeys, setSavedVocabKeys] = useState<Set<string>>(new Set());
  const [savingVocabKey, setSavingVocabKey] = useState<string | null>(null);
  const [vocabToast, setVocabToast] = useState<string | null>(null);
  const [retryingAttemptId, setRetryingAttemptId] = useState<string | null>(null);
  const [retryFile, setRetryFile] = useState<File | null>(null);
  const [retryDuration, setRetryDuration] = useState(0);
  const [retryingBusy, setRetryingBusy] = useState(false);
  const [retryBadges, setRetryBadges] = useState<Record<string, { prev: number | null; next: number }>>({});
  const players = useRef<Record<string, HTMLAudioElement | null>>({});
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function reloadSession() {
    const response = await fetch("/api/sessions/" + sessionId);
    const payload = await response.json();
    if (!response.ok || !payload?.session) {
      throw new Error(payload?.error || "Không tìm thấy báo cáo bài thi này.");
    }
    setData(payload);
  }

  useEffect(() => {
    setError(null);
    reloadSession().catch((e) => setError(e instanceof Error ? e.message : "Không thể tải kết quả."));

    fetch("/api/vocab")
      .then(async (r) => (r.ok ? r.json() : null))
      .then((payload) => {
        if (Array.isArray(payload?.items)) {
          setSavedVocabKeys(
            new Set(payload.items.map((item: any) => vocabKey(item.topic || "General", item.phrase || "")))
          );
        }
      })
      .catch(() => {});
  }, [sessionId]);

  async function handleRetrySubmit(attemptId: string) {
    if (!retryFile || retryingBusy) return;
    setRetryingBusy(true);
    try {
      const fd = new FormData();
      fd.set("audio", retryFile);
      fd.set("durationSec", String(retryDuration));

      const res = await fetch(`/api/attempts/${attemptId}/retry`, {
        method: "POST",
        body: fd,
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Chấm lại thất bại.");

      await reloadSession();
      const nextBand = Number(payload?.attempt?.result?.scores?.overall ?? 0);
      const prevBand =
        typeof payload?.previousOverallBand === "number" ? payload.previousOverallBand : null;
      setRetryBadges((prev) => ({ ...prev, [attemptId]: { prev: prevBand, next: nextBand } }));
      setRetryingAttemptId(null);
      setRetryFile(null);
      setRetryDuration(0);
      setSelected(null);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Không thể chấm lại câu này.");
    } finally {
      setRetryingBusy(false);
    }
  }

  async function saveVocabItems(
    key: string,
    items: Array<{
      phrase: string;
      kind: "collocation" | "idiom" | "phrasal_verb" | "vocab" | "upgrade";
      topic: string;
      meaningVi: string;
      example?: string;
      part?: number;
      sourceQuestion?: string;
    }>
  ) {
    if (!items.length || savingVocabKey) return;
    setSavingVocabKey(key);
    try {
      const res = await fetch("/api/vocab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Không thể lưu từ vựng.");

      setSavedVocabKeys((prev) => {
        const next = new Set(prev);
        for (const item of items) {
          next.add(vocabKey(item.topic, item.phrase));
        }
        return next;
      });
      const created = Number(payload.created || 0);
      const topicLabel = items[0].topic;
      setVocabToast(
        created > 0
          ? `Đã lưu ${created} mục vào Sổ từ vựng (chủ đề "${topicLabel}").`
          : `Các mục này đã có sẵn trong chủ đề "${topicLabel}".`
      );
    } catch (e) {
      alert(e instanceof Error ? e.message : "Lưu từ vựng thất bại.");
    } finally {
      setSavingVocabKey(null);
    }
  }

  useEffect(
    () => () => {
      if (stopTimer.current) clearTimeout(stopTimer.current);
    },
    []
  );

  function playSegment(attemptId: string, word: any, stopAfterWord: boolean) {
    const player = players.current[attemptId];
    if (!player) return;
    if (stopTimer.current) {
      clearTimeout(stopTimer.current);
      stopTimer.current = null;
    }

    const offsetTicks = Number(word?.Offset ?? word?.offset ?? 0);
    const durationTicks = Number(word?.Duration ?? word?.duration ?? 0);
    const startSec = Math.max(0, offsetTicks / 10_000_000);
    player.currentTime = startSec;
    void player.play();

    if (stopAfterWord && durationTicks > 0) {
      const stopMs = Math.max(250, Math.round(durationTicks / 10_000) + 150);
      stopTimer.current = setTimeout(() => {
        player.pause();
      }, stopMs);
    }
  }

  function handleWordClick(attempt: any, word: any) {
    setSelected({ attemptId: attempt.id, word });
    playSegment(attempt.id, word, true);
  }

  if (error) {
    return (
      <main className="mx-auto max-w-xl px-6 py-20 text-center">
        <div className="bento-card rounded-3xl p-8">
          <AlertCircle size={42} className="mx-auto text-coral-500" />
          <h1 className="mt-4 text-2xl font-black text-obsidian">Không tìm thấy kết quả</h1>
          <p className="mt-2 text-sm text-neutral-600">{error}</p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/history" className="btn-ghost rounded-xl px-5 py-2.5 text-sm font-extrabold">
              Về lịch sử
            </Link>
            <Link href="/practice" className="btn-primary rounded-xl px-5 py-2.5 text-sm font-extrabold">
              Luyện bài mới
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (!data?.session) {
    return (
      <main className="grid min-h-[65vh] place-items-center">
        <div className="flex flex-col items-center gap-3">
          <LoaderCircle size={30} className="animate-spin text-coral-500" />
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-neutral-500">
            Đang tải báo cáo…
          </p>
        </div>
      </main>
    );
  }

  const summary = data.summary;
  const attempts = data.session.attempts || [];
  const overallScore = typeof summary.overall === "number" ? summary.overall : null;
  const ratio = overallScore !== null ? Math.max(0, Math.min(1, overallScore / 9)) : 0;
  const arcLen = Math.PI * 66;

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
      <Link
        href="/history"
        className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-neutral-500 hover:text-obsidian"
      >
        <ArrowLeft size={15} /> Quay lại lịch sử
      </Link>

      <header className="bento-dark mt-5 rounded-[28px] p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-300 px-3 py-1 font-mono text-[11px] font-black uppercase text-obsidian">
              <Award size={13} strokeWidth={2.5} /> OFFICIAL PRACTICE SCORECARD
            </span>
            <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
              {data.session.mode === "FULL_TEST" ? "Báo cáo Thi thử Full 3 Part" : "Báo cáo Luyện Speaking"}
            </h1>
            <p className="mt-1.5 text-sm font-medium text-neutral-300">
              {attempts.length} câu đã chấm · {new Date(data.session.createdAt).toLocaleString("vi-VN")}
            </p>
            <p className="mt-3 inline-flex rounded-xl border border-white/15 bg-white/10 px-3.5 py-1.5 font-mono text-xs font-bold text-mint-500">
              {getBandTier(overallScore)}
            </p>
          </div>

          <div className="w-48 shrink-0 text-center">
            <svg viewBox="0 0 180 105" className="w-full overflow-visible">
              <defs>
                <linearGradient id="resVuGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#FF4D2D" />
                  <stop offset="50%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
              </defs>
              <path
                d="M 24 92 A 66 66 0 0 1 156 92"
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="13"
                strokeLinecap="round"
              />
              <path
                d="M 24 92 A 66 66 0 0 1 156 92"
                fill="none"
                stroke="url(#resVuGrad)"
                strokeWidth="13"
                strokeLinecap="round"
                strokeDasharray={arcLen}
                strokeDashoffset={arcLen * (1 - ratio)}
              />
            </svg>
            <p className="-mt-7 font-mono text-4xl font-black tabular-nums text-white">
              {overallScore !== null ? overallScore.toFixed(1) : "—"}
            </p>
            <p className="mt-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-neutral-400">
              OVERALL BAND
            </p>
          </div>
        </div>
      </header>

      <section className="bento-card mt-6 grid gap-5 rounded-3xl p-5 md:grid-cols-[1.15fr_1fr] md:items-center sm:p-6">
        <div className="grid grid-cols-2 gap-3.5">
          {criteria.map(([name, key, code, bar]) => {
            const val = summary[key];
            const pct = typeof val === "number" ? Math.min(100, (val / 9) * 100) : 0;
            return (
              <div key={key} className="rounded-2xl border-2 border-obsidian/15 bg-paper p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold text-neutral-600">{name}</p>
                  <span className="rounded-md border border-obsidian/20 bg-white px-1.5 py-0.5 font-mono text-[10px] font-black text-obsidian">
                    {code}
                  </span>
                </div>
                <p className="mt-2 font-mono text-3xl font-black tabular-nums text-obsidian">
                  {typeof val === "number" ? val.toFixed(1) : "—"}
                </p>
                <div className="mt-3 h-2 overflow-hidden rounded-full border border-obsidian/15 bg-white">
                  <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <RadarChart scores={summary} />
      </section>

      <nav
        role="tablist"
        aria-label="Kết quả bài thi"
        className="mt-8 inline-flex flex-wrap gap-2 rounded-2xl border-2 border-obsidian bg-white p-1.5 shadow-[4px_4px_0px_#111318]"
      >
        {(
          [
            ["overview", "01 · Tổng quan & IPA"],
            ["corrections", "02 · Sửa lỗi & Từ vựng"],
            ["sample", "03 · Bài mẫu 7.5 & Kế hoạch"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={
              "rounded-xl px-4 py-2.5 text-xs font-black sm:text-sm " +
              (tab === key
                ? "bg-obsidian text-white"
                : "text-neutral-600 hover:bg-paper hover:text-obsidian")
            }
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="mt-6 space-y-6">
        {vocabToast && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-obsidian bg-mint-500/15 px-4 py-2.5 text-xs font-bold text-obsidian">
            <span>{vocabToast}</span>
            <Link href="/vocab" className="inline-flex items-center gap-1 font-black text-coral-600 underline">
              <BookOpen size={13} /> Mở Sổ từ vựng
            </Link>
          </div>
        )}
        {attempts.map((attempt: any, index: number) => {
          const result = attempt.gradingResult || {};
          const attemptTopic = String(
            data.session?.questionSet?.[attempt.questionIndex]?.topic ||
              data.session?.questionSet?.[index]?.topic ||
              "General"
          ).trim() || "General";
          const words = (Array.isArray(attempt.azureAssessment) ? attempt.azureAssessment : []).flatMap(
            (row: any) => row?.NBest?.[0]?.Words || []
          );
          const metrics = attempt.metrics || {};
          const hasTiming = metrics.hasTimingMetrics ?? metrics.pauseCount !== null;
          const wpm = Number(metrics.wpm || 0);
          const wpmPct = Math.min(100, Math.max(0, (wpm / 220) * 100));

          return (
            <article key={attempt.id} className="bento-card rounded-3xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg border-2 border-obsidian bg-amber-300 px-3 py-1 font-mono text-xs font-black text-obsidian">
                    PART {attempt.part} · CÂU {index + 1}
                  </span>
                  {retryBadges[attempt.id] && (
                    <span className="rounded-lg border border-emerald-500 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-black text-emerald-800">
                      Vừa thử lại
                      {retryBadges[attempt.id].prev !== null
                        ? `: ${retryBadges[attempt.id].prev!.toFixed(1)} → ${retryBadges[attempt.id].next.toFixed(1)}`
                        : `: Band ${retryBadges[attempt.id].next.toFixed(1)}`}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={retryingBusy}
                    onClick={() => {
                      if (retryingAttemptId === attempt.id) {
                        setRetryingAttemptId(null);
                        setRetryFile(null);
                        setRetryDuration(0);
                      } else {
                        setRetryingAttemptId(attempt.id);
                        setRetryFile(null);
                        setRetryDuration(0);
                      }
                    }}
                    className={
                      "inline-flex items-center gap-1.5 rounded-lg border-2 px-3 py-1 text-xs font-extrabold " +
                      (retryingAttemptId === attempt.id
                        ? "border-obsidian bg-coral-100 text-coral-800"
                        : "border-obsidian bg-paper text-obsidian hover:bg-amber-200")
                    }
                  >
                    {retryingAttemptId === attempt.id ? <X size={13} /> : <RotateCcw size={13} />}
                    {retryingAttemptId === attempt.id ? "Đóng thử lại" : "Thử lại câu này"}
                  </button>
                  <span className="rounded-lg border-2 border-obsidian bg-obsidian px-3 py-1 font-mono text-xs font-black tabular-nums text-white">
                    BAND {result.scores?.overall !== undefined ? Number(result.scores.overall).toFixed(1) : "—"}
                  </span>
                </div>
              </div>
              <h2 className="mt-3 text-xl font-black tracking-tight text-obsidian">
                {attempt.questionText}
              </h2>

              {retryingAttemptId === attempt.id && (
                <div className="mt-4 rounded-2xl border-2 border-obsidian bg-amber-50/80 p-4 shadow-[4px_4px_0px_#111318]">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-black uppercase tracking-wider text-coral-600">
                        CHẾ ĐỘ THỬ LẠI NGAY TẠI CHỖ
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-neutral-700">
                        Ghi âm lại câu trả lời mới dựa trên nhận xét &amp; bài mẫu bên dưới để chấm lại điểm Band.
                      </p>
                    </div>
                  </div>

                  <AudioRecorder
                    key={"retry-" + attempt.id}
                    disabled={retryingBusy}
                    maxSeconds={attempt.part === 2 ? 120 : undefined}
                    onReady={(f, d) => {
                      setRetryFile(f);
                      setRetryDuration(d);
                    }}
                  />

                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={retryingBusy}
                      onClick={() => {
                        setRetryingAttemptId(null);
                        setRetryFile(null);
                        setRetryDuration(0);
                      }}
                      className="btn-ghost rounded-xl px-4 py-2 text-xs font-extrabold"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={!retryFile || retryingBusy}
                      onClick={() => handleRetrySubmit(attempt.id)}
                      className="btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-black"
                    >
                      {retryingBusy ? (
                        <LoaderCircle size={14} className="animate-spin" />
                      ) : (
                        <RotateCcw size={14} />
                      )}
                      {retryingBusy ? "Đang chấm lại…" : "Chấm lại câu này"}
                    </button>
                  </div>
                </div>
              )}

              {tab === "overview" && (
                <>
                  <div className="mt-4 rounded-2xl border-2 border-obsidian/15 bg-paper p-3">
                    <audio
                      ref={(element) => {
                        players.current[attempt.id] = element;
                      }}
                      controls
                      src={attempt.audioUrl}
                      className="w-full"
                    />
                  </div>

                  <section className="mt-5 rounded-2xl border-2 border-obsidian/15 bg-paper p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-tight text-obsidian">
                        <TrendingUp size={16} className="text-coral-500" /> Chỉ số Fluency & Từ vựng
                      </h3>
                      <span className="font-mono text-xs font-bold text-neutral-600">
                        {Math.round(attempt.durationSec)}s · {metrics.wordCount ?? "—"} từ
                      </span>
                    </div>

                    <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Metric label="Tốc độ nói (WPM)" value={metrics.wpm} hint="Chuẩn: 120–160" />
                      <Metric label="Articulation / phút" value={metrics.articulationRate} hint="Trừ khoảng lặng" />
                      <Metric
                        label="Ngắt dài > 1s"
                        value={hasTiming && metrics.longPauseCount !== null ? metrics.longPauseCount : "N/A"}
                        hint={hasTiming ? "OpenPronounce timestamps" : "Cần bật OpenPronounce"}
                      />
                      <Metric
                        label="Pause > 0.3s"
                        value={hasTiming && metrics.pauseCount !== null ? metrics.pauseCount : "N/A"}
                        hint={hasTiming ? "Tổng khoảng ngắt" : "Cần bật OpenPronounce"}
                      />
                    </div>

                    <div className="mt-4">
                      <div className="flex justify-between font-mono text-[10px] font-bold uppercase text-neutral-500">
                        <span>Chậm (&lt;100)</span>
                        <span className="text-emerald-700">Vùng tự nhiên (120–160 WPM)</span>
                        <span>Nhanh (&gt;180)</span>
                      </div>
                      <div className="relative mt-1.5 h-3 overflow-hidden rounded-full border border-obsidian bg-white">
                        <div
                          className="absolute inset-y-0 bg-emerald-200"
                          style={{ left: `${(120 / 220) * 100}%`, width: `${(40 / 220) * 100}%` }}
                        />
                        <div
                          className="absolute top-0 h-full w-3.5 -translate-x-1/2 rounded-full bg-coral-500 ring-2 ring-obsidian"
                          style={{ left: `${wpmPct}%` }}
                        />
                      </div>
                    </div>

                    <p className="mt-3.5 text-xs font-medium leading-5 text-neutral-700">
                      <b>Filler words:</b>{" "}
                      {metrics.fillerWords?.length ? metrics.fillerWords.join(", ") : "Không phát hiện"} ·{" "}
                      <b>Lặp từ/cụm:</b>{" "}
                      {metrics.repeatedWords?.length ? metrics.repeatedWords.join(", ") : "Không phát hiện"}
                    </p>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {Object.entries(metrics.cefrEstimate || {}).map(([level, count]: any) => (
                        <span
                          key={level}
                          className="rounded-lg border border-obsidian/20 bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-obsidian"
                        >
                          {level.toUpperCase()}: {count}
                        </span>
                      ))}
                    </div>
                  </section>

                  <section className="mt-5 rounded-2xl border-2 border-obsidian bg-white p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-black uppercase tracking-wider text-obsidian">
                        INTERACTIVE TRANSCRIPT {words.length ? "· Bấm từ để soi IPA" : ""}
                      </span>
                      {words.length > 0 && (
                        <div className="flex items-center gap-3 font-mono text-[11px] font-bold">
                          <span className="text-emerald-700">● ≥80 Tốt</span>
                          <span className="text-amber-600">● 60–79 Sửa</span>
                          <span className="text-coral-600">● &lt;60 Sai</span>
                        </div>
                      )}
                    </div>

                    <div className="mt-3.5 text-[15px] leading-8 text-obsidian">
                      {words.length
                        ? words.map((word: any, i: number) => {
                            const text = word.Word || word.word || "";
                            const score = Number(word.PronunciationAssessment?.AccuracyScore ?? 100);
                            const isSelected = selected?.attemptId === attempt.id && selected?.word === word;
                            const tone =
                              score < 60
                                ? "text-coral-600 decoration-coral-500"
                                : score < 80
                                  ? "text-amber-700 decoration-amber-500"
                                  : "text-emerald-800 decoration-emerald-500";
                            return (
                              <button
                                key={i}
                                onClick={() => handleWordClick(attempt, word)}
                                className={
                                  "mr-1 rounded-md px-1 font-semibold underline decoration-2 underline-offset-4 hover:bg-amber-100 " +
                                  tone +
                                  (isSelected ? " bg-amber-200 ring-2 ring-obsidian" : "")
                                }
                                title={`Accuracy ${score}/100`}
                              >
                                {text}
                              </button>
                            );
                          })
                        : attempt.transcript || "Transcript chưa khả dụng."}
                    </div>

                    {selected && selected.attemptId === attempt.id && (
                      <WordInspectorPopover
                        word={selected.word}
                        onPlayWord={() => playSegment(attempt.id, selected.word, true)}
                        onPlayFromHere={() => playSegment(attempt.id, selected.word, false)}
                        onClose={() => setSelected(null)}
                      />
                    )}
                  </section>

                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    {Object.entries(result.criteriaFeedback || {}).map(([key, value]: any) => (
                      <div key={key} className="rounded-2xl border-2 border-obsidian/15 bg-paper/60 p-5">
                        <div className="flex items-center justify-between">
                          <b className="text-sm font-black capitalize text-obsidian">
                            {key.replace(/([A-Z])/g, " $1")}
                          </b>
                          <span className="rounded-lg border border-obsidian bg-white px-2.5 py-0.5 font-mono text-sm font-black tabular-nums text-obsidian">
                            {result.scores?.[key] !== undefined ? Number(result.scores[key]).toFixed(1) : "—"}
                          </span>
                        </div>
                        <p className="mt-2.5 text-sm leading-6 text-neutral-700">{value.feedback}</p>

                        {value.strengths?.length > 0 && (
                          <div className="mt-3.5 rounded-xl border border-emerald-300 bg-emerald-50 p-3">
                            <p className="font-mono text-[10px] font-black uppercase tracking-wider text-emerald-800">
                              + ĐIỂM MẠNH
                            </p>
                            <ul className="mt-1 space-y-1 text-xs font-medium leading-5 text-emerald-950">
                              {value.strengths.map((item: string, i: number) => (
                                <li key={i}>• {item}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {value.improvements?.length > 0 && (
                          <div className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3">
                            <p className="font-mono text-[10px] font-black uppercase tracking-wider text-amber-800">
                              ! CẦN CẢI THIỆN
                            </p>
                            <ul className="mt-1 space-y-1 text-xs font-medium leading-5 text-amber-950">
                              {value.improvements.map((item: string, i: number) => (
                                <li key={i}>• {item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}

              {tab === "corrections" && (
                <div className="mt-5 space-y-6">
                  <div>
                    <h3 className="font-mono text-xs font-black uppercase tracking-wider text-neutral-500">
                      LỖI CẦN SỬA ({result.annotatedErrors?.length || 0})
                    </h3>
                    {result.annotatedErrors?.length ? (
                      <div className="mt-3 space-y-3">
                        {result.annotatedErrors.map((err: any, i: number) => {
                          const meta = errorTypeMeta[err.errorType] || {
                            label: err.errorType || "ERROR",
                            style: "border-obsidian bg-neutral-100 text-obsidian",
                          };
                          return (
                            <div
                              key={i}
                              className="rounded-2xl border-2 border-obsidian/15 bg-paper p-4"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={"rounded-md border px-2 py-0.5 font-mono text-[10px] font-black " + meta.style}
                                >
                                  {meta.label}
                                </span>
                                {err.bandImpact && (
                                  <span className="text-xs font-bold text-neutral-500">
                                    Ảnh hưởng: {err.bandImpact}
                                  </span>
                                )}
                              </div>
                              <p className="mt-2.5 flex flex-wrap items-center gap-2 text-sm">
                                <span className="rounded-lg bg-coral-100 px-2.5 py-1 font-semibold text-coral-700 line-through">
                                  {err.original}
                                </span>
                                <ArrowRight size={14} className="text-obsidian" />
                                <span className="rounded-lg bg-emerald-100 px-2.5 py-1 font-extrabold text-emerald-900">
                                  {err.corrected}
                                </span>
                              </p>
                              <p className="mt-2 text-xs font-medium leading-5 text-neutral-700">
                                {err.explanationVi}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-neutral-500">Không có lỗi cụ thể nào được ghi nhận.</p>
                    )}
                  </div>

                  <div>
                    <h3 className="font-mono text-xs font-black uppercase tracking-wider text-neutral-500">
                      NÂNG CẤP TỪ VỰNG & COLLOCATIONS ({result.vocabularyUpgrades?.length || 0})
                    </h3>
                    {result.vocabularyUpgrades?.length ? (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {result.vocabularyUpgrades.map((item: any, i: number) => {
                          const k = vocabKey(attemptTopic, item.upgrade || "");
                          const isSaved = savedVocabKeys.has(k);
                          return (
                            <div key={i} className="flex flex-col justify-between rounded-2xl border-2 border-obsidian/15 bg-white p-4">
                              <div>
                                <p className="flex flex-wrap items-center gap-2 text-sm">
                                  <span className="text-neutral-500">{item.original}</span>
                                  <ArrowRight size={14} className="text-coral-500" />
                                  <b className="font-black text-obsidian">{item.upgrade}</b>
                                </p>
                                <p className="mt-1.5 text-xs font-medium leading-5 text-neutral-600">
                                  {item.explanationVi}
                                </p>
                              </div>
                              <div className="mt-3 flex items-center justify-between border-t border-obsidian/10 pt-2.5">
                                <button
                                  type="button"
                                  onClick={() => speakPhrase(item.upgrade)}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-neutral-500 hover:text-obsidian"
                                >
                                  <Volume2 size={13} /> Nghe
                                </button>
                                <button
                                  type="button"
                                  disabled={isSaved || savingVocabKey === k}
                                  onClick={() =>
                                    saveVocabItems(k, [
                                      {
                                        phrase: item.upgrade,
                                        kind: "upgrade",
                                        topic: attemptTopic,
                                        meaningVi: item.explanationVi || item.original,
                                        example: `Thay cho "${item.original}"`,
                                        part: attempt.part,
                                        sourceQuestion: attempt.questionText,
                                      },
                                    ])
                                  }
                                  className={
                                    "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold " +
                                    (isSaved
                                      ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                                      : "border-obsidian bg-paper text-obsidian hover:bg-amber-200")
                                  }
                                >
                                  {isSaved ? <BookmarkCheck size={12} /> : <Bookmark size={12} />}
                                  {isSaved ? "Đã lưu" : "Lưu từ"}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-neutral-500">Không có gợi ý nâng cấp từ vựng.</p>
                    )}
                  </div>
                </div>
              )}

              {tab === "sample" && (
                <div className="mt-5 space-y-6">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-2xl border-2 border-obsidian/20 bg-paper p-5">
                      <p className="font-mono text-xs font-black uppercase tracking-wider text-neutral-500">
                        BÀI NÓI GỐC CỦA BẠN
                      </p>
                      <p className="mt-3 whitespace-pre-line text-sm leading-7 text-neutral-700">
                        {attempt.transcript || "Chưa có transcript."}
                      </p>
                    </div>
                    <div className="rounded-2xl border-2 border-obsidian bg-amber-50 p-5 shadow-[4px_4px_0px_#111318]">
                      <p className="flex items-center gap-1.5 font-mono text-xs font-black uppercase tracking-wider text-coral-600">
                        <Sparkles size={14} /> BÀI MẪU BAND 7.5 (GIỮ Ý GỐC)
                      </p>
                      <p className="mt-3 whitespace-pre-line text-sm font-medium leading-7 text-obsidian">
                        {result.sampleAnswer || "Chưa có bài mẫu."}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-2xl border-2 border-obsidian/15 bg-paper p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs font-black uppercase tracking-wider text-obsidian">
                          COLLOCATIONS &amp; TỪ VỰNG ĐÁNG HỌC TỪ BÀI MẪU
                        </p>
                        <p className="mt-0.5 text-xs text-neutral-600">
                          Tự động phân loại theo chủ đề:{" "}
                          <span className="rounded-md border border-obsidian/20 bg-white px-2 py-0.5 font-bold text-coral-600">
                            {attemptTopic}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {Array.isArray(result.sampleCollocations) && result.sampleCollocations.length > 0 && (
                          <button
                            type="button"
                            disabled={savingVocabKey === "ALL:" + attempt.id}
                            onClick={() =>
                              saveVocabItems(
                                "ALL:" + attempt.id,
                                result.sampleCollocations.map((col: any) => ({
                                  phrase: col.phrase,
                                  kind: col.kind || "collocation",
                                  topic: attemptTopic,
                                  meaningVi: col.meaningVi,
                                  example: col.exampleFromSample,
                                  part: attempt.part,
                                  sourceQuestion: attempt.questionText,
                                }))
                              )
                            }
                            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold"
                          >
                            {savingVocabKey === "ALL:" + attempt.id ? (
                              <LoaderCircle size={13} className="animate-spin" />
                            ) : (
                              <Bookmark size={13} />
                            )}
                            Lưu tất cả ({result.sampleCollocations.length})
                          </button>
                        )}
                        <Link
                          href="/vocab"
                          className="btn-ghost inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold"
                        >
                          <BookOpen size={13} /> Sổ từ vựng
                        </Link>
                      </div>
                    </div>

                    {Array.isArray(result.sampleCollocations) && result.sampleCollocations.length > 0 ? (
                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        {result.sampleCollocations.map((col: any, ci: number) => {
                          const meta = vocabKindMeta[col.kind] || vocabKindMeta.collocation;
                          const k = vocabKey(attemptTopic, col.phrase || "");
                          const isSaved = savedVocabKeys.has(k);
                          return (
                            <div
                              key={ci}
                              className="flex flex-col justify-between rounded-2xl border-2 border-obsidian/15 bg-white p-4"
                            >
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <span className={"rounded-md border px-2 py-0.5 font-mono text-[10px] font-black " + meta.style}>
                                    {meta.label}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => speakPhrase(col.phrase)}
                                    title="Nghe phát âm"
                                    className="rounded-lg border border-obsidian/20 bg-paper p-1.5 text-obsidian hover:bg-amber-100"
                                  >
                                    <Volume2 size={13} />
                                  </button>
                                </div>
                                <p className="mt-2 text-base font-black tracking-tight text-obsidian">
                                  {col.phrase}
                                </p>
                                <p className="mt-1 text-xs font-semibold text-coral-700">{col.meaningVi}</p>
                                {col.exampleFromSample && (
                                  <p className="mt-2 rounded-xl bg-paper px-3 py-2 text-xs italic leading-5 text-neutral-700">
                                    “{col.exampleFromSample}”
                                  </p>
                                )}
                              </div>

                              <div className="mt-3 flex items-center justify-between border-t border-obsidian/10 pt-2.5">
                                <span className="font-mono text-[10px] font-bold text-neutral-500">
                                  Chủ đề: {attemptTopic}
                                </span>
                                <button
                                  type="button"
                                  disabled={isSaved || savingVocabKey === k}
                                  onClick={() =>
                                    saveVocabItems(k, [
                                      {
                                        phrase: col.phrase,
                                        kind: col.kind || "collocation",
                                        topic: attemptTopic,
                                        meaningVi: col.meaningVi,
                                        example: col.exampleFromSample,
                                        part: attempt.part,
                                        sourceQuestion: attempt.questionText,
                                      },
                                    ])
                                  }
                                  className={
                                    "inline-flex items-center gap-1 rounded-lg border-2 px-3 py-1 text-xs font-extrabold " +
                                    (isSaved
                                      ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                                      : "border-obsidian bg-amber-300 text-obsidian hover:bg-amber-400")
                                  }
                                >
                                  {isSaved ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
                                  {isSaved ? "Đã lưu" : "Lưu từ vựng"}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-neutral-500">
                        Bài chấm này được tạo trước khi bật trích xuất collocation tự động (các bài chấm mới từ bây giờ sẽ tự có 4–6 collocations đáng học tại đây). Bạn vẫn có thể lưu các cụm từ ở tab <b>02 · Sửa lỗi &amp; Từ vựng</b>.
                      </p>
                    )}
                  </div>

                  <div className="rounded-2xl border-2 border-obsidian bg-obsidian p-5 text-white">
                    <h3 className="font-mono text-xs font-black uppercase tracking-wider text-amber-300">
                      ACTION PLAN · 3 VIỆC LÀM NGAY
                    </h3>
                    <ul className="mt-3 space-y-2.5">
                      {result.actionPlan?.map((item: string, i: number) => (
                        <li key={i} className="flex items-start gap-2.5 text-sm font-medium text-neutral-100">
                          <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-mint-500" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/practice"
          className="btn-primary inline-flex items-center gap-2 rounded-2xl px-7 py-3.5 text-sm font-black"
        >
          Luyện bài khác <ArrowRight size={16} strokeWidth={2.5} />
        </Link>
        <Link href="/history" className="btn-ghost rounded-2xl px-6 py-3.5 text-sm font-extrabold">
          Xem biểu đồ tiến độ
        </Link>
      </div>
    </main>
  );
}

function Metric({ label, value, hint }: { label: string; value: unknown; hint?: string }) {
  return (
    <div className="rounded-xl border-2 border-obsidian/15 bg-white p-3.5">
      <p className="text-[11px] font-extrabold text-neutral-500">{label}</p>
      <p className="mt-1 font-mono text-xl font-black tabular-nums text-obsidian">
        {value === null || value === undefined ? "—" : String(value)}
      </p>
      {hint && <p className="mt-0.5 text-[10px] font-medium text-neutral-400">{hint}</p>}
    </div>
  );
}
