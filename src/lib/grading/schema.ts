import { z } from "zod";

const band = z
  .number()
  .min(0)
  .max(9)
  .refine((n) => Number.isInteger(n * 2), "Band must use half-point increments");

export const ResultSchema = z.object({
  scores: z.object({
    overall: band,
    fluencyCoherence: band,
    lexicalResource: band,
    grammaticalRange: band,
    pronunciation: band,
  }),
  criteriaFeedback: z.object({
    fluencyCoherence: z.object({
      feedback: z.string(),
      strengths: z.array(z.string()),
      improvements: z.array(z.string()),
    }),
    lexicalResource: z.object({
      feedback: z.string(),
      strengths: z.array(z.string()),
      improvements: z.array(z.string()),
    }),
    grammaticalRange: z.object({
      feedback: z.string(),
      strengths: z.array(z.string()),
      improvements: z.array(z.string()),
    }),
    pronunciation: z.object({
      feedback: z.string(),
      strengths: z.array(z.string()),
      improvements: z.array(z.string()),
    }),
  }),
  annotatedErrors: z.array(
    z.object({
      original: z.string(),
      corrected: z.string(),
      errorType: z.enum(["grammar", "vocabulary", "coherence", "pronunciation"]),
      explanationVi: z.string(),
      bandImpact: z.string(),
    })
  ),
  vocabularyUpgrades: z.array(
    z.object({
      original: z.string(),
      upgrade: z.string(),
      explanationVi: z.string(),
    })
  ),
  sampleAnswer: z.string(),
  sampleCollocations: z
    .array(
      z.object({
        phrase: z.string(),
        kind: z.enum(["collocation", "idiom", "phrasal_verb", "vocab"]).default("collocation"),
        meaningVi: z.string(),
        exampleFromSample: z.string(),
      })
    )
    .optional()
    .default([]),
  actionPlan: z.array(z.string()).min(1).max(5),
});

export type Result = z.infer<typeof ResultSchema>;

export const GeminiResponseSchema = ResultSchema.extend({ transcript: z.string() });
export type GeminiResponse = z.infer<typeof GeminiResponseSchema>;

const textArray = { type: "array", items: { type: "string" } };
const feedback = {
  type: "object",
  properties: { feedback: { type: "string" }, strengths: textArray, improvements: textArray },
  required: ["feedback", "strengths", "improvements"],
};
const bandSchema = { type: "number", minimum: 0, maximum: 9 };
const criterionNames = ["fluencyCoherence", "lexicalResource", "grammaticalRange", "pronunciation"] as const;
const criterionFeedback = Object.fromEntries(criterionNames.map((name) => [name, feedback]));

export const GeminiResponseJsonSchema = {
  type: "object",
  properties: {
    transcript: { type: "string" },
    scores: {
      type: "object",
      properties: {
        overall: bandSchema,
        fluencyCoherence: bandSchema,
        lexicalResource: bandSchema,
        grammaticalRange: bandSchema,
        pronunciation: bandSchema,
      },
      required: ["overall", "fluencyCoherence", "lexicalResource", "grammaticalRange", "pronunciation"],
    },
    criteriaFeedback: {
      type: "object",
      properties: criterionFeedback,
      required: [...criterionNames],
    },
    annotatedErrors: {
      type: "array",
      items: {
        type: "object",
        properties: {
          original: { type: "string" },
          corrected: { type: "string" },
          errorType: { type: "string", enum: ["grammar", "vocabulary", "coherence", "pronunciation"] },
          explanationVi: { type: "string" },
          bandImpact: { type: "string" },
        },
        required: ["original", "corrected", "errorType", "explanationVi", "bandImpact"],
      },
    },
    vocabularyUpgrades: {
      type: "array",
      items: {
        type: "object",
        properties: {
          original: { type: "string" },
          upgrade: { type: "string" },
          explanationVi: { type: "string" },
        },
        required: ["original", "upgrade", "explanationVi"],
      },
    },
    sampleAnswer: { type: "string" },
    sampleCollocations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          phrase: { type: "string" },
          kind: { type: "string", enum: ["collocation", "idiom", "phrasal_verb", "vocab"] },
          meaningVi: { type: "string" },
          exampleFromSample: { type: "string" },
        },
        required: ["phrase", "kind", "meaningVi", "exampleFromSample"],
      },
    },
    actionPlan: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5 },
  },
  required: [
    "transcript",
    "scores",
    "criteriaFeedback",
    "annotatedErrors",
    "vocabularyUpgrades",
    "sampleAnswer",
    "sampleCollocations",
    "actionPlan",
  ],
};

export const roundBand = (value: number) => Math.round(value * 2) / 2;
export const overall = (...n: number[]) => roundBand(n.reduce((a, b) => a + b, 0) / n.length);

function clampBand(value: unknown): number {
  const numeric = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return roundBand(Math.max(0, Math.min(9, numeric)));
}

export function normalizeGeminiResponse(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const obj = raw as Record<string, any>;
  const rawScores = obj.scores && typeof obj.scores === "object" ? obj.scores : {};
  const fluencyCoherence = clampBand(rawScores.fluencyCoherence);
  const lexicalResource = clampBand(rawScores.lexicalResource);
  const grammaticalRange = clampBand(rawScores.grammaticalRange);
  const pronunciation = clampBand(rawScores.pronunciation);

  const rawPlan = Array.isArray(obj.actionPlan)
    ? obj.actionPlan.map((item) => String(item ?? "").trim()).filter(Boolean)
    : [];
  const actionPlan =
    rawPlan.length > 0
      ? rawPlan.slice(0, 5)
      : ["Luyện mở rộng câu trả lời với ví dụ cụ thể và chú ý phát âm rõ âm cuối."];

  const rawCollocations = Array.isArray(obj.sampleCollocations)
    ? obj.sampleCollocations
        .filter((item) => item && typeof item === "object" && String(item.phrase || "").trim())
        .map((item) => {
          const rawKind = String(item.kind || "collocation").toLowerCase();
          const kind =
            rawKind === "idiom" || rawKind === "phrasal_verb" || rawKind === "vocab" ? rawKind : "collocation";
          return {
            phrase: String(item.phrase).trim(),
            kind,
            meaningVi: String(item.meaningVi || "").trim(),
            exampleFromSample: String(item.exampleFromSample || "").trim(),
          };
        })
    : [];

  return {
    ...obj,
    transcript: typeof obj.transcript === "string" ? obj.transcript : "",
    scores: {
      fluencyCoherence,
      lexicalResource,
      grammaticalRange,
      pronunciation,
      overall: overall(fluencyCoherence, lexicalResource, grammaticalRange, pronunciation),
    },
    sampleCollocations: rawCollocations,
    actionPlan,
  };
}
