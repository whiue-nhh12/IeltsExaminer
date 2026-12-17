import { assess, summarizeForExaminer } from "./azurePronunciation";
import { analyze } from "./fluencyAnalyzer";
import { examine } from "./geminiExaminer";
import { hasGroqKey } from "./groqClient";
import { examineWithGroq } from "./groqExaminer";
import { transcribeWithGroq } from "./groqTranscriber";
import { overall } from "./schema";

type ProviderMode = "auto" | "groq" | "gemini";

function getProviderMode(): ProviderMode {
  const raw = (process.env.AI_PROVIDER || "auto").trim().toLowerCase();
  if (raw === "groq" || raw === "gemini") return raw;
  return "auto";
}

function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
}

export async function grade(path: string, part: number, question: string, secs: number) {
  const mode = getProviderMode();
  const useGroqPrimary = mode === "groq" || (mode === "auto" && hasGroqKey());

  let whisper: Awaited<ReturnType<typeof transcribeWithGroq>> | null = null;
  if (useGroqPrimary) {
    whisper = await transcribeWithGroq(path).catch((error) => {
      console.warn("[GroqWhisper] Transcription failed, falling back to local ASR:", error);
      return null;
    });
  }

  const pronunciation = await assess(
    path,
    whisper ? { transcript: whisper.transcript, segments: whisper.segments } : undefined
  ).catch((error) => {
    console.warn("[LocalPronunciation] Fallback without IPA details:", error);
    return null;
  });

  const pauseGapsMs =
    pronunciation && pronunciation.pauseGapsMs.length > 0
      ? pronunciation.pauseGapsMs
      : whisper?.pauseGapsMs || [];
  const hasWordTimestamps = pauseGapsMs.length > 0;
  const seedTranscript = whisper?.transcript || pronunciation?.transcript || "";
  const initial = analyze(seedTranscript, secs, pauseGapsMs, hasWordTimestamps);
  const pronunciationSummary = pronunciation?.raw ? summarizeForExaminer(pronunciation.raw) : null;

  let examined: Awaited<ReturnType<typeof examine>>;

  if (useGroqPrimary) {
    try {
      if (!seedTranscript.trim()) {
        throw new Error("Empty transcript for Groq text-based grading.");
      }
      examined = await examineWithGroq(
        part,
        question,
        secs,
        seedTranscript,
        initial,
        pronunciationSummary
      );
    } catch (groqError) {
      if (mode === "auto" && hasGeminiKey()) {
        console.warn("[GroqExaminer] Falling back to Gemini:", groqError);
        examined = await examine(path, part, question, secs, initial, pronunciationSummary);
      } else {
        throw groqError;
      }
    }
  } else {
    try {
      examined = await examine(path, part, question, secs, initial, pronunciationSummary);
    } catch (geminiError) {
      if (mode === "auto" && hasGroqKey()) {
        console.warn("[GeminiExaminer] Falling back to Groq:", geminiError);
        const fallbackWhisper = whisper || (await transcribeWithGroq(path));
        const fallbackTranscript = fallbackWhisper.transcript || seedTranscript;
        const fallbackGaps = pauseGapsMs.length > 0 ? pauseGapsMs : fallbackWhisper.pauseGapsMs;
        const fallbackMetrics = analyze(fallbackTranscript, secs, fallbackGaps, fallbackGaps.length > 0);
        examined = await examineWithGroq(
          part,
          question,
          secs,
          fallbackTranscript,
          fallbackMetrics,
          pronunciationSummary
        );
      } else {
        throw geminiError;
      }
    }
  }

  const transcript = examined.transcript || seedTranscript;
  const metrics = analyze(transcript, secs, pauseGapsMs, hasWordTimestamps);

  const scores = { ...examined.result.scores };
  if (part === 2 && secs < 60) {
    scores.fluencyCoherence = Math.min(6, scores.fluencyCoherence);
  }
  scores.overall = overall(
    scores.fluencyCoherence,
    scores.lexicalResource,
    scores.grammaticalRange,
    scores.pronunciation
  );

  return {
    result: { ...examined.result, scores },
    transcript,
    metrics,
    azure: pronunciation?.raw || null,
  };
}
