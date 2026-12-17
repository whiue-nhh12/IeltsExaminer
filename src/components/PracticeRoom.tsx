"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Flame,
  Layers,
  LoaderCircle,
  Mic2,
  RotateCcw,
  Sparkles,
  Volume2,
} from "lucide-react";
import AudioRecorder from "./AudioRecorder";

type Q = {
  id?: string;
  part: number;
  topic: string;
  prompt: string;
  cueCardBullets: string[];
  aiGenerated?: boolean;
};

const gradingStages = [
  "01 · Đang chép chính tả giọng nói (Whisper)…",
  "02 · GPU đang phân tích âm vị IPA & độ trôi chảy…",
  "03 · Giám khảo AI đang chấm 4 tiêu chí & viết bài mẫu Band 7.5…",
];

export default function PracticeRoom({ sessionId }: { sessionId?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState("FULL_TEST");
  const [part, setPart] = useState(1);
  const [session, setSession] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState(0);
  const [busy, setBusy] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [phase, setPhase] = useState<"prep" | "speak" | "done">("prep");
  const [seconds, setSeconds] = useState(60);
  const [notes, setNotes] = useState("");
  const [followupEnabled, setFollowupEnabled] = useState(false);
  const [accent, setAccent] = useState<"en-GB" | "en-US" | "en-AU">("en-GB");
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [reviewAttempt, setReviewAttempt] = useState<any>(null);
  const [pendingNext, setPendingNext] = useState<{ nextQuestion?: Q } | null>(null);
  const [retryOpen, setRetryOpen] = useState(false);
  const [retryFile, setRetryFile] = useState<File | null>(null);
  const [retryDuration, setRetryDuration] = useState(0);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!sessionId) return;
    setLoadError(null);
    fetch("/api/sessions/" + sessionId)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Không tìm thấy phiên thi.");
        setSession(d.session);
        setIndex(d.session?.attempts?.length || 0);
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : "Lỗi tải phiên thi."));
  }, [sessionId]);

  const qs: Q[] = session?.questionSet || [];
  const q = qs[index];
  const generated = qs.filter((x) => x.aiGenerated).length;

  useEffect(() => {
    if (q?.part === 2) {
      setPhase("prep");
      setSeconds(60);
      setNotes("");
    }
  }, [index, q?.part]);

  useEffect(() => {
    if (!q || q.part !== 2 || phase === "done") return;
    const id = setInterval(() => {
      setSeconds((s) => {
        if (s <= 1) {
          setPhase(phase === "prep" ? "speak" : "done");
          return phase === "prep" ? 120 : 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [index, q?.part, phase]);

  useEffect(() => {
    if (!busy) {
      setStageIdx(0);
      return;
    }
    const id = setInterval(() => {
      setStageIdx((prev) => (prev < gradingStages.length - 1 ? prev + 1 : prev));
    }, 3500);
    return () => clearInterval(id);
  }, [busy]);

  async function begin() {
    setBusy(true);
    try {
      const qUrl = mode === "FULL_TEST" ? "/api/questions?mode=full" : "/api/questions?part=" + part;
      const qRes = await fetch(qUrl);
      const qData = await qRes.json();
      if (!qRes.ok) {
        throw new Error(qData.error || "Không thể tải ngân hàng câu hỏi.");
      }
      const questionSet: Q[] =
        mode === "FULL_TEST" ? qData.questions || [] : (qData.questions || []).slice(0, 1);
      if (!questionSet.length) {
        throw new Error("Ngân hàng đề trống. Hãy chạy npm run db:seed trước.");
      }

      const r = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, questionSet }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Không thể tạo phiên thi.");
      router.push("/test/" + d.session.id);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Không thể bắt đầu.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!file || !q) return;
    setBusy(true);
    const allowFollowup = q.part === 3 && followupEnabled && generated < 1;
    const fd = new FormData();
    fd.set("audio", file);
    fd.set("sessionId", sessionId || "");
    fd.set("questionIndex", String(index));
    fd.set("part", String(q.part));
    fd.set("questionText", q.prompt);
    fd.set("durationSec", String(duration));
    fd.set("allowFollowup", String(allowFollowup));

    try {
      const r = await fetch("/api/attempts/grade", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Chấm điểm thất bại.");
      if (d.completed) {
        router.push("/results/" + sessionId);
        return;
      }

      let nextQuestion: Q | undefined;
      if (allowFollowup) {
        try {
          const fr = await fetch("/api/part3/followup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question: q.prompt, answer: d.attempt.transcript || "" }),
          });
          const follow = await fr.json();
          if (fr.ok && follow.question) {
            const save = await fetch("/api/sessions/" + sessionId, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ followUp: follow.question, topic: q.topic }),
            });
            if (save.ok) {
              nextQuestion = {
                part: 3,
                topic: q.topic,
                prompt: follow.question,
                cueCardBullets: [],
                aiGenerated: true,
              };
            }
          }
        } catch {}
      }

      if (allowFollowup && !nextQuestion && index + 1 >= qs.length) {
        await fetch("/api/sessions/" + sessionId, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ complete: true }),
        });
        router.push("/results/" + sessionId);
        return;
      }

      setReviewAttempt({
        ...d.attempt,
        topic: q.topic,
        part: q.part,
        questionText: q.prompt,
      });
      setPendingNext({ nextQuestion });
      setRetryOpen(false);
      setRetryFile(null);
      setRetryDuration(0);
      setSession((s: any) => ({
        ...s,
        attempts: [...(s.attempts || []), d.attempt],
        questionSet: nextQuestion ? [...s.questionSet, nextQuestion] : s.questionSet,
      }));
      setFile(null);
      setDuration(0);
      setFollowupEnabled(false);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Chấm điểm thất bại.");
    } finally {
      setBusy(false);
    }
  }

  async function retryInPlace() {
    if (!reviewAttempt?.id || !retryFile || retrying) return;
    setRetrying(true);
    try {
      const fd = new FormData();
      fd.set("audio", retryFile);
      fd.set("durationSec", String(retryDuration));

      const res = await fetch(`/api/attempts/${reviewAttempt.id}/retry`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Chấm lại thất bại.");

      setReviewAttempt((prev: any) => ({
        ...data.attempt,
        topic: prev.topic,
        part: prev.part,
        questionText: prev.questionText,
        previousBand: data.previousOverallBand,
      }));
      setSession((s: any) => ({
        ...s,
        attempts: (s.attempts || []).map((a: any) => (a.id === data.attempt.id ? data.attempt : a)),
      }));
      setRetryOpen(false);
      setRetryFile(null);
      setRetryDuration(0);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Không thể chấm lại.");
    } finally {
      setRetrying(false);
    }
  }

  function continueAfterReview() {
    setReviewAttempt(null);
    setPendingNext(null);
    setRetryOpen(false);
    setRetryFile(null);
    setRetryDuration(0);
    setIndex((prev) => prev + 1);
  }

  const speak = () => {
    if (q && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(q.prompt);
      u.lang = accent;
      u.rate = speechRate;
      window.speechSynthesis.speak(u);
    }
  };

  if (!sessionId) {
    return (
      <main className="mx-auto min-h-screen max-w-4xl px-4 py-10 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-neutral-500 hover:text-obsidian"
        >
          <ArrowLeft size={15} /> Quay về Studio
        </Link>

        <div className="mt-6">
          <h1 className="text-3xl font-black tracking-tight text-obsidian sm:text-4xl">
            Chọn chế độ phòng thi
          </h1>
          <p className="mt-2 text-base font-medium text-neutral-600">
            Thi thử mô phỏng trọn bộ 3 Part hoặc chọn nhanh 1 câu để chấm điểm sâu tức thì.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          <button
            onClick={() => setMode("FULL_TEST")}
            className={
              "rounded-3xl border-2 border-obsidian p-6 text-left transition " +
              (mode === "FULL_TEST"
                ? "bg-coral-50 shadow-[5px_5px_0px_#111318]"
                : "bg-white hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#111318]")
            }
          >
            <div className="flex items-center justify-between">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-obsidian bg-coral-500 text-white shadow-[2px_2px_0px_#111318]">
                <Layers size={22} strokeWidth={2.5} />
              </span>
              <span className="rounded-lg border border-obsidian bg-amber-300 px-2.5 py-1 font-mono text-[10px] font-black uppercase text-obsidian">
                FULL 3 PARTS
              </span>
            </div>
            <p className="mt-5 text-xl font-black text-obsidian">Thi thử Full 3 Part</p>
            <p className="mt-2 text-sm font-medium leading-6 text-neutral-600">
              4 câu Part 1 · 1 Cue Card Part 2 (1p chuẩn bị + 2p nói) · 3 câu Part 3 liên kết chủ đề.
            </p>
          </button>

          <button
            onClick={() => setMode("PRACTICE_SINGLE")}
            className={
              "rounded-3xl border-2 border-obsidian p-6 text-left transition " +
              (mode === "PRACTICE_SINGLE"
                ? "bg-amber-50 shadow-[5px_5px_0px_#111318]"
                : "bg-white hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#111318]")
            }
          >
            <div className="flex items-center justify-between">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-obsidian bg-obsidian text-white shadow-[2px_2px_0px_#ff4d2d]">
                <Mic2 size={22} strokeWidth={2.5} />
              </span>
              <span className="rounded-lg border border-obsidian bg-white px-2.5 py-1 font-mono text-[10px] font-black uppercase text-obsidian">
                QUICK DRILL
              </span>
            </div>
            <p className="mt-5 text-xl font-black text-obsidian">Luyện lẻ từng Part</p>
            <p className="mt-2 text-sm font-medium leading-6 text-neutral-600">
              Chọn 1 câu Part 1, Part 2 hoặc Part 3 để chấm điểm ngay và soi phát âm IPA.
            </p>
          </button>
        </div>

        {mode !== "FULL_TEST" && (
          <div className="bento-card mt-6 rounded-3xl p-5">
            <p className="font-mono text-xs font-black uppercase tracking-wider text-neutral-500">
              Chọn phần thi
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {[
                [1, "Part 1", "Giới thiệu & Đời sống"],
                [2, "Part 2", "Cue Card (2 phút)"],
                [3, "Part 3", "Thảo luận sâu"],
              ].map(([n, title, desc]) => (
                <button
                  key={String(n)}
                  onClick={() => setPart(Number(n))}
                  className={
                    "rounded-2xl border-2 border-obsidian p-4 text-left " +
                    (part === n
                      ? "bg-obsidian text-white shadow-[3px_3px_0px_#ff4d2d]"
                      : "bg-paper text-obsidian hover:bg-white")
                  }
                >
                  <p className="text-base font-black">{title}</p>
                  <p className={"mt-0.5 text-xs font-medium " + (part === n ? "text-neutral-300" : "text-neutral-500")}>
                    {desc}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-8">
          <button
            disabled={busy}
            onClick={begin}
            className="btn-primary inline-flex items-center gap-2.5 rounded-2xl px-8 py-4 text-sm font-black"
          >
            {busy ? <LoaderCircle size={18} className="animate-spin" /> : <Flame size={18} strokeWidth={2.5} />}
            {busy ? "Đang khởi tạo đề thi…" : "VÀO PHÒNG THI NGAY"}
            {!busy && <ArrowRight size={18} strokeWidth={2.5} />}
          </button>
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-xl px-6 py-20 text-center">
        <div className="bento-card rounded-3xl p-8">
          <AlertCircle size={42} className="mx-auto text-coral-500" />
          <h1 className="mt-4 text-2xl font-black text-obsidian">Không thể mở phiên thi</h1>
          <p className="mt-2 text-sm text-neutral-600">{loadError}</p>
          <Link href="/practice" className="btn-primary mt-6 inline-block rounded-xl px-6 py-3 text-sm font-black">
            Tạo bài luyện mới
          </Link>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="grid min-h-[65vh] place-items-center">
        <div className="flex flex-col items-center gap-3">
          <LoaderCircle size={30} className="animate-spin text-coral-500" />
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-neutral-500">
            Đang tải đề thi…
          </p>
        </div>
      </main>
    );
  }

  if (!q) {
    return (
      <main className="mx-auto max-w-xl px-6 py-20 text-center">
        <div className="bento-card rounded-3xl p-8">
          <CheckCircle2 size={46} className="mx-auto text-mint-500" />
          <h1 className="mt-4 text-3xl font-black text-obsidian">Bài luyện đã hoàn tất</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Toàn bộ câu trả lời đã được chấm điểm và lưu vào hồ sơ của bạn.
          </p>
          <Link
            className="btn-primary mt-6 inline-block rounded-2xl px-6 py-3.5 text-sm font-black"
            href={"/results/" + sessionId}
          >
            Xem báo cáo chấm điểm
          </Link>
        </div>
      </main>
    );
  }

  if (reviewAttempt) {
    const res = reviewAttempt.result || {};
    const scores = res.scores || {};
    return (
      <main className="mx-auto min-h-screen max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="bento-soft flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
          <span className="font-mono text-xs font-black uppercase text-obsidian">
            NHẬN XÉT NHANH · CÂU {index + 1}/{qs.length}
          </span>
          <div className="flex items-center gap-2">
            {typeof reviewAttempt.previousBand === "number" && (
              <span className="rounded-lg border border-emerald-500 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-black text-emerald-800">
                Thử lại: {reviewAttempt.previousBand.toFixed(1)} → {Number(scores.overall ?? 0).toFixed(1)}
              </span>
            )}
            <span className="rounded-lg border-2 border-obsidian bg-obsidian px-3 py-1 font-mono text-xs font-black text-white">
              BAND {scores.overall !== undefined ? Number(scores.overall).toFixed(1) : "—"}
            </span>
          </div>
        </div>

        <section className="bento-card mt-5 rounded-3xl p-6">
          <p className="font-mono text-[11px] font-black uppercase text-coral-600">
            PART {reviewAttempt.part} · {reviewAttempt.topic}
          </p>
          <h1 className="mt-1.5 text-xl font-black text-obsidian">{reviewAttempt.questionText}</h1>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              ["Fluency", scores.fluencyCoherence],
              ["Lexical", scores.lexicalResource],
              ["Grammar", scores.grammaticalRange],
              ["Pronunciation", scores.pronunciation],
            ].map(([label, val]) => (
              <div key={String(label)} className="rounded-xl border border-obsidian/15 bg-paper p-3 text-center">
                <p className="text-[11px] font-bold text-neutral-500">{label}</p>
                <p className="mt-0.5 font-mono text-xl font-black text-obsidian">
                  {val !== undefined ? Number(val).toFixed(1) : "—"}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-2xl border border-obsidian/15 bg-paper p-4">
            <p className="font-mono text-[10px] font-black uppercase text-neutral-500">BẠN ĐÃ NÓI</p>
            <p className="mt-1 text-sm leading-6 text-obsidian">{reviewAttempt.transcript || "—"}</p>
          </div>

          {Array.isArray(res.annotatedErrors) && res.annotatedErrors.length > 0 && (
            <div className="mt-4 space-y-2">
              <p className="font-mono text-[10px] font-black uppercase text-neutral-500">
                LỖI CẦN CHÚ Ý ({res.annotatedErrors.length})
              </p>
              {res.annotatedErrors.slice(0, 3).map((err: any, ei: number) => (
                <div key={ei} className="rounded-xl border border-obsidian/15 bg-white p-3 text-xs">
                  <span className="font-semibold text-coral-600 line-through">{err.original}</span>{" "}
                  → <b className="text-emerald-800">{err.corrected}</b>
                  <p className="mt-1 text-neutral-600">{err.explanationVi}</p>
                </div>
              ))}
            </div>
          )}

          {res.sampleAnswer && (
            <div className="mt-4 rounded-2xl border-2 border-obsidian bg-amber-50 p-4">
              <p className="font-mono text-[10px] font-black uppercase text-coral-600">BÀI MẪU BAND 7.5</p>
              <p className="mt-1.5 text-sm leading-6 text-obsidian">{res.sampleAnswer}</p>
            </div>
          )}

          {retryOpen && (
            <div className="mt-5 rounded-2xl border-2 border-obsidian bg-paper p-4">
              <AudioRecorder
                key={"inline-retry-" + reviewAttempt.id}
                disabled={retrying}
                maxSeconds={reviewAttempt.part === 2 ? 120 : undefined}
                onReady={(f, d) => {
                  setRetryFile(f);
                  setRetryDuration(d);
                }}
              />
              <div className="mt-3 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={retrying}
                  onClick={() => setRetryOpen(false)}
                  className="btn-ghost rounded-xl px-4 py-2 text-xs font-extrabold"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={!retryFile || retrying}
                  onClick={retryInPlace}
                  className="btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2 text-xs font-black"
                >
                  {retrying ? <LoaderCircle size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                  {retrying ? "Đang chấm lại…" : "Chấm lại câu này"}
                </button>
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={retrying}
              onClick={() => {
                setRetryOpen((v) => !v);
                setRetryFile(null);
                setRetryDuration(0);
              }}
              className="btn-ghost inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-black"
            >
              <RotateCcw size={16} />
              {retryOpen ? "Đóng ghi âm lại" : "Thử lại câu này"}
            </button>

            <button
              type="button"
              disabled={retrying}
              onClick={continueAfterReview}
              className="btn-primary inline-flex items-center gap-2 rounded-2xl px-6 py-3 text-sm font-black"
            >
              {pendingNext?.nextQuestion ? "Sang câu AI Follow-up" : "Sang câu tiếp theo"}
              <ArrowRight size={16} strokeWidth={2.5} />
            </button>
          </div>
        </section>
      </main>
    );
  }

  const canRecord = q.part !== 2 || phase === "speak";
  const progressPct = qs.length ? Math.round(((index + 1) / qs.length) * 100) : 0;
  const part2Elapsed = phase === "speak" ? 120 - seconds : phase === "done" ? 120 : 0;
  const part2BarColor =
    phase === "prep"
      ? "bg-amber-400"
      : seconds <= 15
        ? "bg-coral-500"
        : part2Elapsed >= 60
          ? "bg-mint-500"
          : "bg-sky-400";

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="bento-soft flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-neutral-600 hover:text-obsidian"
        >
          <ArrowLeft size={15} /> Thoát
        </Link>

        <div className="flex items-center gap-1.5">
          {[1, 2, 3].map((p) => (
            <span
              key={p}
              className={
                "rounded-lg border px-2.5 py-1 font-mono text-[11px] font-black " +
                (q.part === p
                  ? "border-obsidian bg-coral-500 text-white"
                  : "border-neutral-200 bg-paper text-neutral-400")
              }
            >
              P{p}
            </span>
          ))}
        </div>

        <div className="flex items-center gap-2.5 font-mono text-xs font-black text-obsidian">
          <span className="tabular-nums">
            {index + 1}/{qs.length}
          </span>
          <div className="h-2.5 w-24 overflow-hidden rounded-full border border-obsidian bg-paper">
            <div className="h-full bg-coral-500 transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      </div>

      <section className="bento-dark mt-5 rounded-[28px] p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-coral-500 px-3 py-1 font-mono text-xs font-black uppercase text-white">
              PART {q.part}
            </span>
            <span className="text-sm font-bold text-neutral-300">{q.topic}</span>
            {q.aiGenerated && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-300 px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-obsidian">
                <Sparkles size={11} /> AI Follow-up
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Giọng giám khảo"
              value={accent}
              onChange={(e) => setAccent(e.target.value as any)}
              className="rounded-xl border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white"
            >
              <option value="en-GB" className="text-obsidian">Anh-Anh</option>
              <option value="en-US" className="text-obsidian">Anh-Mỹ</option>
              <option value="en-AU" className="text-obsidian">Anh-Úc</option>
            </select>
            <select
              aria-label="Tốc độ đọc"
              value={speechRate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              className="rounded-xl border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white"
            >
              <option value={0.9} className="text-obsidian">0.9x</option>
              <option value={1.0} className="text-obsidian">1.0x</option>
            </select>
            <button
              onClick={speak}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-black text-obsidian hover:bg-amber-300"
            >
              <Volume2 size={14} strokeWidth={2.5} /> Nghe đề
            </button>
          </div>
        </div>

        <h1 className="mt-6 text-2xl font-black leading-snug tracking-tight sm:text-3xl">{q.prompt}</h1>

        {q.cueCardBullets?.length > 0 && (
          <div className="mt-5 rounded-2xl border-2 border-obsidian bg-paper p-5 text-obsidian shadow-[4px_4px_0px_#ff4d2d]">
            <p className="font-mono text-[11px] font-black uppercase tracking-widest text-coral-600">
              CUE CARD · YOU SHOULD SAY:
            </p>
            <ul className="mt-2.5 space-y-2 text-sm font-semibold text-obsidian">
              {q.cueCardBullets.map((x) => (
                <li key={x} className="flex items-start gap-2.5">
                  <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-coral-500" />
                  <span>{x}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {q.part === 2 && (
          <div className="mt-6 rounded-2xl border border-white/15 bg-white/5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-extrabold text-white">
                <Clock3 size={17} className="text-amber-400" />
                {phase === "prep"
                  ? "Chuẩn bị dàn ý (1 phút)"
                  : phase === "speak"
                    ? "Thời gian nói Part 2 (2 phút)"
                    : "Đã hết 2 phút nói"}
              </p>
              <span className="rounded-xl bg-black/50 px-3.5 py-1 font-mono text-xl font-black tabular-nums text-amber-300">
                {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
              </span>
            </div>

            <div className="mt-3.5 h-2.5 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full transition-all ${part2BarColor}`}
                style={{
                  width: `${
                    phase === "prep"
                      ? ((60 - seconds) / 60) * 100
                      : phase === "speak"
                        ? ((120 - seconds) / 120) * 100
                        : 100
                  }%`,
                }}
              />
            </div>

            {phase === "prep" ? (
              <>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder="Ghi chú nhanh từ khóa, ý chính, collocations bạn định dùng…"
                  className="mt-3.5 w-full rounded-xl border border-white/15 bg-black/30 p-3.5 text-sm text-white placeholder:text-neutral-400 focus:border-amber-400 focus:outline-none"
                />
                <button
                  onClick={() => {
                    setPhase("speak");
                    setSeconds(120);
                  }}
                  className="mt-3 rounded-xl bg-amber-300 px-4 py-2 text-xs font-black text-obsidian hover:bg-amber-200"
                >
                  Bỏ qua chuẩn bị & Bắt đầu nói ngay →
                </button>
              </>
            ) : phase === "speak" ? (
              <p className="mt-2.5 text-xs font-medium text-neutral-300">
                {part2Elapsed < 60
                  ? "Hãy nói vượt mốc 1 phút để không bị giới hạn trần Fluency & Coherence."
                  : seconds <= 15
                    ? "Còn dưới 15 giây — hãy kết bài gọn gàng!"
                    : "Đã vượt mốc 1 phút! Tiếp tục phát triển ý tự nhiên đến khi hết giờ."}
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-200">
                <span>
                  {file
                    ? "Đã ghi xong câu trả lời Part 2. Nghe lại bên dưới rồi bấm nộp chấm điểm."
                    : "Đã hết 2 phút nhưng chưa có bản ghi âm. Bấm nút bên cạnh để ghi lại."}
                </span>
                {!file && (
                  <button
                    onClick={() => {
                      setPhase("speak");
                      setSeconds(120);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-300 px-3.5 py-1.5 font-black text-obsidian"
                  >
                    <RotateCcw size={13} /> Ghi âm lại câu này
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {q.part === 3 && generated < 1 && (
          <label className="mt-5 flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-neutral-200">
            <input
              type="checkbox"
              checked={followupEnabled}
              onChange={(e) => setFollowupEnabled(e.target.checked)}
              className="h-4 w-4 accent-coral-500"
            />
            Tạo thêm 1 câu hỏi nối tiếp Part 3 bằng AI sau khi nộp
          </label>
        )}
      </section>

      <div className="mt-5">
        <AudioRecorder
          key={index}
          disabled={!canRecord || busy}
          forceStop={q.part === 2 && phase === "done"}
          maxSeconds={q.part === 2 ? 120 : undefined}
          onReady={(f, d) => {
            setFile(f);
            setDuration(d);
          }}
        />
      </div>

      {busy && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border-2 border-obsidian bg-amber-100 p-4 font-mono text-xs font-extrabold text-obsidian shadow-[3px_3px_0px_#111318]">
          <LoaderCircle size={18} className="shrink-0 animate-spin text-coral-600" />
          <span>{gradingStages[stageIdx]}</span>
        </div>
      )}

      <div className="mt-6 flex justify-end">
        <button
          disabled={!file || busy}
          onClick={submit}
          className="btn-dark inline-flex items-center gap-2.5 rounded-2xl px-8 py-4 text-sm font-black"
        >
          {busy && <LoaderCircle size={18} className="animate-spin" />}
          {busy ? "ĐANG CHẤM ĐIỂM…" : "NỘP BÀI & CHẤM ĐIỂM"}
          {!busy && <ArrowRight size={18} strokeWidth={2.5} />}
        </button>
      </div>
    </main>
  );
}
