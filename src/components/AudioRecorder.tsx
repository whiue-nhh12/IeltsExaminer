"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Mic, RotateCcw, Square } from "lucide-react";
import { toWav } from "@/lib/audio/wavEncoder";

type Props = {
  disabled?: boolean;
  forceStop?: boolean;
  maxSeconds?: number;
  onReady: (file: File | null, durationSec: number) => void;
};

function formatTime(secs: number) {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function AudioRecorder({ disabled, forceStop, maxSeconds, onReady }: Props) {
  const recorder = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const frame = useRef(0);
  const previewUrl = useRef<string | null>(null);
  const quietFrames = useRef(0);

  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState(0);
  const [lowVolumeWarn, setLowVolumeWarn] = useState(false);

  function clearPreview() {
    if (previewUrl.current) {
      URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = null;
    }
    setUrl("");
  }

  function stop() {
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
    }
    setRecording(false);
  }

  useEffect(() => {
    if (forceStop) stop();
  }, [forceStop]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (elapsedInterval.current) clearInterval(elapsedInterval.current);
      cancelAnimationFrame(frame.current);
      if (recorder.current?.state === "recording") {
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (audioContext.current && audioContext.current.state !== "closed") {
        void audioContext.current.close().catch(() => {});
      }
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    []
  );

  async function start() {
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mediaRecorder = new MediaRecorder(stream);
      const AudioCtx = window.AudioContext || ((window as any).webkitAudioContext as typeof AudioContext);

      recorder.current = mediaRecorder;
      chunks.current = [];
      startedAt.current = Date.now();
      quietFrames.current = 0;
      setLowVolumeWarn(false);
      setElapsedSec(0);

      audioContext.current = new AudioCtx();
      const analyser = audioContext.current.createAnalyser();
      analyser.fftSize = 256;
      audioContext.current.createMediaStreamSource(stream).connect(analyser);

      const samples = new Uint8Array(analyser.fftSize);
      const draw = () => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) {
          const value = (sample - 128) / 128;
          sum += value * value;
        }
        const rms = Math.sqrt(sum / samples.length);
        const normalized = Math.min(1, rms * 3.8);
        setLevel(normalized);

        if (rms < 0.012) {
          quietFrames.current += 1;
          if (quietFrames.current > 150) setLowVolumeWarn(true);
        } else {
          quietFrames.current = 0;
          setLowVolumeWarn(false);
        }

        frame.current = requestAnimationFrame(draw);
      };
      draw();

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size) chunks.current.push(event.data);
      };

      mediaRecorder.onstop = async () => {
        stream?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        cancelAnimationFrame(frame.current);
        if (timer.current) clearTimeout(timer.current);
        if (elapsedInterval.current) clearInterval(elapsedInterval.current);
        if (audioContext.current && audioContext.current.state !== "closed") {
          await audioContext.current.close().catch(() => {});
        }
        setLevel(0);
        setLowVolumeWarn(false);
        setBusy(true);
        try {
          const wav = await toWav(new Blob(chunks.current));
          const file = new File([wav], "response.wav", { type: "audio/wav" });
          const actualDuration = Math.max(1, (Date.now() - startedAt.current) / 1000);
          clearPreview();
          previewUrl.current = URL.createObjectURL(wav);
          setUrl(previewUrl.current);
          onReady(file, maxSeconds ? Math.min(maxSeconds, actualDuration) : actualDuration);
        } catch {
          alert("Không thể xử lý audio. Hãy thử lại.");
        } finally {
          setBusy(false);
        }
      };

      mediaRecorder.start(250);
      setRecording(true);
      elapsedInterval.current = setInterval(() => {
        setElapsedSec((Date.now() - startedAt.current) / 1000);
      }, 250);

      if (maxSeconds) {
        timer.current = setTimeout(() => {
          if (mediaRecorder.state === "recording") stop();
        }, maxSeconds * 1000);
      }
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      alert("Hãy cấp quyền microphone để ghi âm.");
    }
  }

  return (
    <div className="bento-card rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative flex h-11 w-11 items-center justify-center">
            {recording && (
              <span className="animate-sonar absolute inset-0 rounded-full bg-coral-500/40" />
            )}
            <span
              className={
                "relative flex h-11 w-11 items-center justify-center rounded-2xl border-2 border-obsidian " +
                (recording
                  ? "bg-coral-500 text-white"
                  : url
                    ? "bg-mint-500 text-white"
                    : "bg-amber-300 text-obsidian")
              }
            >
              {url && !recording ? <CheckCircle2 size={20} strokeWidth={2.5} /> : <Mic size={20} strokeWidth={2.5} />}
            </span>
          </div>
          <div>
            <p className="text-sm font-black uppercase tracking-tight text-obsidian">
              REC DECK · 16kHz WAV
            </p>
            <p className="font-mono text-[11px] font-semibold text-neutral-500">
              {recording
                ? "ON AIR · Đang thu trực tiếp..."
                : url
                  ? "Bản ghi đã sẵn sàng để chấm điểm"
                  : `Mono PCM Anti-Aliased${maxSeconds ? ` · Max ${maxSeconds}s` : ""}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {recording && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-obsidian bg-coral-500 px-2.5 py-1 font-mono text-[11px] font-black text-white">
              <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
              REC
            </span>
          )}
          <span className="rounded-xl border-2 border-obsidian bg-obsidian px-3.5 py-1.5 font-mono text-sm font-black tabular-nums text-mint-500">
            {formatTime(elapsedSec)}
            {maxSeconds ? ` / ${formatTime(maxSeconds)}` : ""}
          </span>
        </div>
      </div>

      <div className="mt-5 flex h-16 items-center gap-1 rounded-2xl border-2 border-obsidian bg-obsidian px-4">
        {Array.from({ length: 44 }, (_, i) => {
          const barColor =
            i > 34 ? "bg-coral-500" : i > 22 ? "bg-amber-400" : "bg-mint-500";
          return (
            <span
              key={i}
              className={
                "flex-1 rounded-full transition-all duration-75 " +
                (recording ? barColor : url ? "bg-mint-500/45" : "bg-white/15")
              }
              style={{
                height: `${5 + level * 44 * (0.2 + Math.abs(Math.sin(i * 0.5)) * 0.8)}px`,
              }}
            />
          );
        })}
      </div>

      {lowVolumeWarn && recording && (
        <p className="mt-3 flex items-center gap-2 rounded-xl border-2 border-obsidian bg-amber-100 px-3.5 py-2.5 text-xs font-bold text-obsidian">
          <AlertTriangle size={15} className="shrink-0 text-amber-700" />
          Âm lượng micro đang rất nhỏ. Hãy nói gần micro hơn để chấm IPA chính xác!
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {!recording ? (
          <button
            disabled={disabled || busy}
            onClick={start}
            className="btn-primary inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-black"
          >
            <Mic size={18} strokeWidth={2.5} />
            {busy ? "Đang xử lý WAV…" : url ? "Ghi âm lại" : "Bắt đầu ghi âm"}
          </button>
        ) : (
          <button
            onClick={stop}
            className="btn-dark inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-black"
          >
            <Square size={15} fill="currentColor" />
            Dừng ghi âm
          </button>
        )}

        {url && !recording && (
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <audio controls src={url} className="h-10 min-w-[220px] flex-1" />
            <button
              onClick={() => {
                clearPreview();
                setElapsedSec(0);
                onReady(null, 0);
              }}
              title="Xóa bản ghi"
              className="btn-ghost rounded-xl p-2.5"
            >
              <RotateCcw size={16} strokeWidth={2.4} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
