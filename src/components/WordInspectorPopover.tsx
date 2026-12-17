"use client";

import { Play, Volume2, X } from "lucide-react";

type Props = {
  word: any;
  onPlayWord: () => void;
  onPlayFromHere: () => void;
  onClose: () => void;
};

export default function WordInspectorPopover({
  word,
  onPlayWord,
  onPlayFromHere,
  onClose,
}: Props) {
  const text = String(word?.Word || word?.word || "");
  const score = Number(word?.PronunciationAssessment?.AccuracyScore ?? 0);
  const errorType = String(word?.PronunciationAssessment?.ErrorType || "None");
  const phonemes = Array.isArray(word?.Phonemes) ? word.Phonemes : [];

  const badgeClass =
    score >= 80
      ? "border-obsidian bg-mint-500 text-white"
      : score >= 60
        ? "border-obsidian bg-amber-300 text-obsidian"
        : "border-obsidian bg-coral-500 text-white";

  function speakReference() {
    if (!text || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-GB";
    u.rate = 0.85;
    window.speechSynthesis.speak(u);
  }

  return (
    <div className="mt-4 rounded-2xl border-2 border-obsidian bg-paper p-4 shadow-[4px_4px_0px_#111318]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xl font-black tracking-tight text-obsidian">{text}</span>
          <span className={"rounded-lg border-2 px-2.5 py-0.5 font-mono text-xs font-black tabular-nums " + badgeClass}>
            {score}/100
          </span>
          {errorType !== "None" && (
            <span className="rounded-lg border border-obsidian bg-coral-100 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-coral-700">
              {errorType}
            </span>
          )}
        </div>
        <button
          onClick={onClose}
          aria-label="Đóng bảng chi tiết từ"
          className="rounded-lg border-2 border-obsidian bg-white p-1 text-obsidian hover:bg-coral-50"
        >
          <X size={15} strokeWidth={2.5} />
        </button>
      </div>

      <div className="mt-3.5 flex flex-wrap gap-2">
        <button
          onClick={onPlayWord}
          className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold"
        >
          <Play size={13} fill="currentColor" /> Nghe lại từ này
        </button>
        <button
          onClick={onPlayFromHere}
          className="btn-ghost inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold"
        >
          <Play size={13} /> Phát tiếp từ đây
        </button>
        <button
          onClick={speakReference}
          className="btn-dark inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold"
        >
          <Volume2 size={14} /> Nghe giọng mẫu
        </button>
      </div>

      {phonemes.length > 0 && (
        <div className="mt-4 border-t-2 border-obsidian/10 pt-3.5">
          <p className="font-mono text-[11px] font-black uppercase tracking-wider text-neutral-500">
            PHONETIC LAB · ÂM VỊ (IPA)
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {phonemes.map((ph: any, idx: number) => {
              const pScore = Number(ph?.PronunciationAssessment?.AccuracyScore ?? 100);
              const heardAs = ph?.NBestPhonemes?.[0]?.Phoneme;
              const pillStyle =
                pScore >= 80
                  ? "border-obsidian bg-white text-emerald-700"
                  : pScore >= 60
                    ? "border-obsidian bg-amber-100 text-obsidian"
                    : "border-obsidian bg-coral-100 text-coral-700";
              return (
                <div
                  key={idx}
                  className={"rounded-xl border-2 px-3 py-1.5 text-xs shadow-[2px_2px_0px_#111318] " + pillStyle}
                >
                  <span className="font-mono text-sm font-black">/{ph.Phoneme}/</span>
                  <span className="ml-1.5 font-mono font-bold tabular-nums">{pScore}</span>
                  {heardAs && heardAs !== ph.Phoneme && (
                    <span className="ml-1.5 text-[11px] font-semibold opacity-90">→ /{heardAs}/</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
