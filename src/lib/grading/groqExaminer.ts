import { groqChatJson } from "./groqClient";
import { buildRubricPrompt } from "./rubricPrompts";
import {
  GeminiResponse,
  GeminiResponseJsonSchema,
  GeminiResponseSchema,
  normalizeGeminiResponse,
  ResultSchema,
} from "./schema";

export async function examineWithGroq(
  part: number,
  question: string,
  secs: number,
  transcript: string,
  metrics: unknown,
  pronunciationSummary: unknown
) {
  const prompt = buildRubricPrompt({
    part,
    question,
    durationSec: secs,
    transcript,
    metrics,
    azure: pronunciationSummary,
  });

  const { data: responseData } = await groqChatJson<GeminiResponse>({
    schemaName: "ielts_speaking_grade",
    schema: GeminiResponseJsonSchema as Record<string, unknown>,
    temperature: 0.2,
    validate: (raw) => GeminiResponseSchema.parse(normalizeGeminiResponse(raw)),
    messages: [
      {
        role: "system",
        content:
          "You are a strict, fair IELTS Speaking examiner. Always respond with a single JSON object matching the exact required schema (including transcript, scores, criteriaFeedback, annotatedErrors, vocabularyUpgrades, sampleAnswer, sampleCollocations, actionPlan). Write strengths, improvements, and explanations in concise, natural Vietnamese.",
      },
      {
        role: "user",
        content: prompt,
      },
    ],
  });

  return {
    result: ResultSchema.parse(responseData),
    transcript: responseData.transcript || transcript,
  };
}
