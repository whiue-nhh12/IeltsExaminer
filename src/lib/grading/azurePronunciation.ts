import { readFile } from "node:fs/promises";
import path from "node:path";

export type AzureWordSummary = {
  word: string;
  accuracyScore: number;
  errorType: string;
  weakPhonemes: Array<{ phoneme: string; accuracyScore: number; heardAs?: string }>;
};

export type AzureExaminerSummary = {
  totalWords: number;
  overallScores: {
    accuracyScore: number | null;
    fluencyScore: number | null;
    prosodyScore: number | null;
    completenessScore: number | null;
    pronScore: number | null;
  };
  weakWords: AzureWordSummary[];
};

function meanScore(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10;
}

export function summarizeForExaminer(raw: any[]): AzureExaminerSummary | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;

  const accuracyScores: number[] = [];
  const fluencyScores: number[] = [];
  const prosodyScores: number[] = [];
  const completenessScores: number[] = [];
  const pronScores: number[] = [];

  for (const segment of raw) {
    const pa = segment?.NBest?.[0]?.PronunciationAssessment;
    if (!pa) continue;
    if (typeof pa.AccuracyScore === "number") accuracyScores.push(pa.AccuracyScore);
    if (typeof pa.FluencyScore === "number") fluencyScores.push(pa.FluencyScore);
    if (typeof pa.ProsodyScore === "number") prosodyScores.push(pa.ProsodyScore);
    if (typeof pa.CompletenessScore === "number") completenessScores.push(pa.CompletenessScore);
    if (typeof pa.PronScore === "number") pronScores.push(pa.PronScore);
  }

  const words = raw.flatMap((result) => result?.NBest?.[0]?.Words || []);
  const weakWords: AzureWordSummary[] = words
    .map((w: any) => {
      const accuracyScore = Number(w?.PronunciationAssessment?.AccuracyScore ?? 100);
      const errorType = String(w?.PronunciationAssessment?.ErrorType ?? "None");
      const weakPhonemes = (Array.isArray(w?.Phonemes) ? w.Phonemes : [])
        .filter((p: any) => Number(p?.PronunciationAssessment?.AccuracyScore ?? 100) < 75)
        .map((p: any) => ({
          phoneme: String(p?.Phoneme ?? ""),
          accuracyScore: Number(p?.PronunciationAssessment?.AccuracyScore ?? 0),
          ...(p?.NBestPhonemes?.[0]?.Phoneme ? { heardAs: String(p.NBestPhonemes[0].Phoneme) } : {}),
        }));
      return {
        word: String(w?.Word ?? w?.word ?? ""),
        accuracyScore,
        errorType,
        weakPhonemes,
      };
    })
    .filter((w) => w.word && (w.accuracyScore < 75 || (w.errorType && w.errorType !== "None")))
    .sort((a, b) => a.accuracyScore - b.accuracyScore)
    .slice(0, 10);

  return {
    totalWords: words.length,
    overallScores: {
      accuracyScore: meanScore(accuracyScores),
      fluencyScore: meanScore(fluencyScores),
      prosodyScore: meanScore(prosodyScores),
      completenessScore: meanScore(completenessScores),
      pronScore: meanScore(pronScores),
    },
    weakWords,
  };
}

function summarizeRaw(raw: any[], transcript: string) {
  const words = raw.flatMap((result) => result?.NBest?.[0]?.Words || []);
  const pauseGapsMs: number[] = [];
  for (let i = 1; i < words.length; i++) {
    const previousEnd = Number(words[i - 1].Offset || 0) + Number(words[i - 1].Duration || 0);
    const gapMs = (Number(words[i].Offset || 0) - previousEnd) / 10000;
    if (gapMs >= 0) pauseGapsMs.push(gapMs);
  }
  return { raw, transcript: transcript.trim(), pauseGapsMs };
}

export type AssessOptions = {
  transcript?: string;
  segments?: Array<{ start: number; end: number; text: string }>;
};

export async function assess(filePath: string, options?: AssessOptions) {
  const baseUrl = (process.env.PRONUNCIATION_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
  if (baseUrl === "off" || baseUrl === "disabled") return null;

  const wav = await readFile(filePath);
  const form = new FormData();
  form.append("file", new Blob([wav], { type: "audio/wav" }), path.basename(filePath));
  form.append("lang", "en");
  if (options?.transcript?.trim()) {
    form.append("transcript", options.transcript.trim());
  }
  if (options?.segments?.length) {
    form.append("segments_json", JSON.stringify(options.segments));
  }

  const response = await fetch(`${baseUrl}/assess`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(120_000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Local OpenPronounce service error (${response.status}): ${detail || response.statusText}`);
  }

  const data = (await response.json()) as {
    raw?: any[];
    transcript?: string;
    pauseGapsMs?: number[];
  };

  if (!Array.isArray(data.raw) || data.raw.length === 0) {
    return null;
  }

  if (Array.isArray(data.pauseGapsMs)) {
    return {
      raw: data.raw,
      transcript: String(data.transcript || "").trim(),
      pauseGapsMs: data.pauseGapsMs.map((v) => Number(v)).filter((v) => Number.isFinite(v) && v >= 0),
    };
  }

  return summarizeRaw(data.raw, String(data.transcript || ""));
}
