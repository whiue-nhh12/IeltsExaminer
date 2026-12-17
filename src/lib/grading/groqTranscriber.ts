import { readFile } from "node:fs/promises";
import path from "node:path";

const GROQ_BASE_URL = (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/+$/, "");

export type WhisperSegment = {
  start: number;
  end: number;
  text: string;
};

export type WhisperWord = {
  word: string;
  start: number;
  end: number;
};

export type GroqTranscriptionResult = {
  transcript: string;
  segments: WhisperSegment[];
  words: WhisperWord[];
  pauseGapsMs: number[];
};

export async function transcribeWithGroq(filePath: string): Promise<GroqTranscriptionResult> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is missing.");
  }

  const wav = await readFile(filePath);
  const model = (process.env.GROQ_WHISPER_MODEL || "whisper-large-v3-turbo").trim();

  const form = new FormData();
  form.append("file", new Blob([wav], { type: "audio/wav" }), path.basename(filePath));
  form.append("model", model);
  form.append("language", "en");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("timestamp_granularities[]", "segment");
  form.append("temperature", "0");
  form.append(
    "prompt",
    "Verbatim IELTS Speaking candidate response in English. Preserve natural fillers like um, uh, erm, er, and repeated words without correcting grammar."
  );

  const response = await fetch(`${GROQ_BASE_URL}/audio/transcriptions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
    signal: AbortSignal.timeout(45_000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new Error(`Groq Whisper error (${response.status}): ${detail}`);
  }

  const payload = (await response.json()) as {
    text?: string;
    segments?: Array<{ start?: number; end?: number; text?: string }>;
    words?: Array<{ word?: string; start?: number; end?: number }>;
  };

  const segments: WhisperSegment[] = Array.isArray(payload.segments)
    ? payload.segments
        .map((s) => ({
          start: Number(s.start ?? 0),
          end: Number(s.end ?? 0),
          text: String(s.text ?? "").trim(),
        }))
        .filter((s) => s.text.length > 0 && Number.isFinite(s.start) && Number.isFinite(s.end))
    : [];

  const words: WhisperWord[] = Array.isArray(payload.words)
    ? payload.words
        .map((w) => ({
          word: String(w.word ?? "").trim(),
          start: Number(w.start ?? 0),
          end: Number(w.end ?? 0),
        }))
        .filter((w) => w.word.length > 0 && Number.isFinite(w.start) && Number.isFinite(w.end))
    : [];

  const pauseGapsMs: number[] = [];
  for (let i = 1; i < words.length; i++) {
    const gapMs = (words[i].start - words[i - 1].end) * 1000;
    if (Number.isFinite(gapMs) && gapMs >= 0) {
      pauseGapsMs.push(Math.round(gapMs * 100) / 100);
    }
  }

  return {
    transcript: String(payload.text || "").trim(),
    segments,
    words,
    pauseGapsMs,
  };
}
