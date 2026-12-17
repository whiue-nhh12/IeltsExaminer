import { GeminiResponseJsonSchema, GeminiResponseSchema, normalizeGeminiResponse, ResultSchema } from "./schema";
import { buildRubricPrompt } from "./rubricPrompts";

async function waitForFileActive(ai: any, file: any, timeoutMs = 20_000) {
  let current = file;
  const deadline = Date.now() + timeoutMs;
  while (current?.state === "PROCESSING" && current?.name && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    current = await ai.files.get({ name: current.name });
  }
  if (current?.state === "FAILED") {
    throw new Error("Gemini failed to process the uploaded audio file.");
  }
  return current;
}

export async function examine(
  filePath: string,
  part: number,
  question: string,
  secs: number,
  metrics: unknown,
  azureSummary: unknown
) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing. Copy .env.example to .env and add a key.");
  }
  const { GoogleGenAI } = await import("@google/genai");
  const ai: any = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const uploaded = await ai.files.upload({ file: filePath, config: { mimeType: "audio/wav" } });
  const prompt = buildRubricPrompt({ part, question, durationSec: secs, metrics, azure: azureSummary });

  try {
    const file = await waitForFileActive(ai, uploaded);
    const response = await ai.interactions.create({
      model: process.env.GEMINI_MODEL || "gemini-4-hydrogen",
      input: [
        { type: "text", text: prompt },
        { type: "audio", uri: file.uri, mime_type: file.mimeType || "audio/wav" },
      ],
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: GeminiResponseJsonSchema,
      },
      store: false,
    });

    const text = String(response.output_text || "")
      .trim()
      .replace(/^\s*```(?:json)?\s*/i, "")
      .replace(/\s*```\s*$/, "");
    const normalized = normalizeGeminiResponse(JSON.parse(text));
    const responseData = GeminiResponseSchema.parse(normalized);
    return { result: ResultSchema.parse(responseData), transcript: responseData.transcript };
  } finally {
    if (uploaded?.name) {
      await ai.files.delete({ name: uploaded.name }).catch(() => {});
    }
  }
}
