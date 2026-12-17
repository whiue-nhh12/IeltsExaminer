import { z } from "zod";
import { getGroqGradingModels, groqChatJson, hasGroqKey } from "../grading/groqClient";

export const DEFAULT_READING_TOPICS = [
  "Environment & Climate",
  "Technology & AI",
  "Health & Medicine",
  "Education & Psychology",
  "Urbanization & Society",
  "Economics & Work",
  "History & Archaeology",
  "Science & Research",
] as const;

export const GeneratedReadingWordSchema = z.object({
  word: z.string().trim().min(2).max(120),
  pos: z.string().trim().min(1).max(30).default("adj"),
  ipa: z.string().trim().max(120).optional().default(""),
  cefr: z.enum(["C1", "C2"]).default("C1"),
  meaningVi: z.string().trim().min(1).max(400),
  synonyms: z.array(z.string().trim().min(1)).max(6).default([]),
  readingContext: z.string().trim().min(10).max(600),
});

export const GeneratedReadingBatchSchema = z.object({
  words: z.array(GeneratedReadingWordSchema).min(1).max(20),
});

export type GeneratedReadingWord = z.infer<typeof GeneratedReadingWordSchema>;

export const ReadingVocabJsonSchema = {
  type: "object",
  properties: {
    words: {
      type: "array",
      items: {
        type: "object",
        properties: {
          word: { type: "string" },
          pos: { type: "string" },
          ipa: { type: "string" },
          cefr: { type: "string", enum: ["C1", "C2"] },
          meaningVi: { type: "string" },
          synonyms: { type: "array", items: { type: "string" } },
          readingContext: { type: "string" },
        },
        required: ["word", "pos", "ipa", "cefr", "meaningVi", "synonyms", "readingContext"],
      },
    },
  },
  required: ["words"],
};

export function normalizeReadingBatch(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const obj = raw as Record<string, unknown>;
  const list = Array.isArray(obj.words) ? obj.words : [];

  const cleaned = list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const cefrRaw = String(item.cefr || "C1").trim().toUpperCase();
      const cefr = cefrRaw === "C2" ? "C2" : "C1";
      const synonyms = Array.isArray(item.synonyms)
        ? item.synonyms.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
        : [];
      return {
        word: String(item.word || "").trim(),
        pos: String(item.pos || "adj").trim(),
        ipa: String(item.ipa || "").trim(),
        cefr,
        meaningVi: String(item.meaningVi || "").trim(),
        synonyms,
        readingContext: String(item.readingContext || "").trim(),
      };
    })
    .filter((item) => item.word.length >= 2 && item.meaningVi.length >= 1 && item.readingContext.length >= 10);

  return { words: cleaned };
}

function buildReadingVocabPrompt(params: {
  topic: string;
  count: number;
  cefrLevel: "MIXED" | "C1" | "C2";
  existingWords: string[];
}): string {
  const levelInstruction =
    params.cefrLevel === "C1"
      ? "ALL words MUST be CEFR C1 level."
      : params.cefrLevel === "C2"
        ? "ALL words MUST be CEFR C2 level."
        : "Include a balanced mix of CEFR C1 (~60%) and CEFR C2 (~40%) words.";

  const excludeSection = params.existingWords.length
    ? `DO NOT repeat or generate inflections of any of these already-saved words: ${params.existingWords
        .slice(-120)
        .join(", ")}.`
    : "No existing words yet.";

  return [
    `Generate exactly ${params.count} NEW academic English vocabulary items (single words or academic collocations) for IELTS Academic Reading on the topic: "${params.topic}".`,
    levelInstruction,
    "CRITICAL SELECTION CRITERIA:",
    "- ONLY select words and expressions that genuinely appear frequently in Cambridge IELTS Academic Reading passages (e.g. research findings, cause-effect arguments, historical/scientific analysis, social trends, environmental policy) and are commonly tested via paraphrasing (True/False/Not Given, Matching Headings, Summary Completion).",
    "- STRICTLY AVOID rare archaic words, obscure literary/GRE/SAT-only jargon, or basic B1/B2 words.",
    "- For each word provide:",
    "  * `word`: base form in English (e.g. 'mitigate', 'ubiquitous', 'empirical evidence').",
    "  * `pos`: part of speech ('verb', 'adj', 'noun', 'adv', or 'phrase').",
    "  * `ipa`: British/standard IPA in slashes (e.g. '/ˈmɪt.ɪ.ɡeɪt/').",
    "  * `cefr`: 'C1' or 'C2'.",
    "  * `meaningVi`: clear, accurate Vietnamese academic meaning.",
    "  * `synonyms`: 2 to 4 IELTS Reading paraphrase synonyms/near-synonyms.",
    "  * `readingContext`: 1 realistic sentence written in authentic IELTS Academic Reading passage style containing the word.",
    excludeSection,
    "Return a single JSON object matching the required schema.",
  ].join("\n");
}

export async function generateReadingWordsWithAi(params: {
  topic: string;
  count: number;
  cefrLevel: "MIXED" | "C1" | "C2";
  existingWords: string[];
}): Promise<{ words: GeneratedReadingWord[]; provider: string }> {
  const prompt = buildReadingVocabPrompt(params);
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const providerMode = (process.env.AI_PROVIDER || "auto").trim().toLowerCase();
  const useGroq = providerMode === "groq" || (providerMode === "auto" && hasGroqKey());

  if (useGroq && hasGroqKey()) {
    try {
      const { data, model } = await groqChatJson<z.infer<typeof GeneratedReadingBatchSchema>>({
        schemaName: "ielts_reading_vocab",
        schema: ReadingVocabJsonSchema as Record<string, unknown>,
        models: getGroqGradingModels(),
        temperature: 0.45,
        maxTokens: 2000,
        validate: (raw) => GeneratedReadingBatchSchema.parse(normalizeReadingBatch(raw)),
        messages: [
          {
            role: "system",
            content:
              "You are an IELTS Academic Reading curriculum expert. Always output valid JSON containing high-frequency C1/C2 IELTS Reading words with accurate IPA, Vietnamese meanings, paraphrase synonyms, and authentic passage sentences.",
          },
          { role: "user", content: prompt },
        ],
      });
      return { words: data.words, provider: `groq:${model}` };
    } catch (err) {
      if (!(providerMode === "auto" && hasGemini)) {
        throw err;
      }
      console.warn("[ReadingVocab] Groq generation failed, falling back to Gemini:", err);
    }
  }

  if (!hasGemini) {
    throw new Error("Cần cấu hình GROQ_API_KEY hoặc GEMINI_API_KEY trong .env để AI sinh từ vựng.");
  }

  const { GoogleGenAI } = await import("@google/genai");
  const ai: any = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const response = await ai.interactions.create({
    model: process.env.GEMINI_MODEL || "gemini-4-hydrogen",
    input: [{ type: "text", text: prompt }],
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: ReadingVocabJsonSchema,
    },
    store: false,
  });

  const text = String(response.output_text || "")
    .trim()
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "");
  const parsed = GeneratedReadingBatchSchema.parse(normalizeReadingBatch(JSON.parse(text)));
  return { words: parsed.words, provider: "gemini" };
}
