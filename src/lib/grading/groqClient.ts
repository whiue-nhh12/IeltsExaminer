const GROQ_BASE_URL = (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/+$/, "");

export type GroqMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export function hasGroqKey(): boolean {
  return Boolean(process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim());
}

export function getGroqGradingModels(): string[] {
  const primary = (process.env.GROQ_MODEL || "openai/gpt-oss-120b").trim();
  const fast = (process.env.GROQ_FAST_MODEL || "openai/gpt-oss-20b").trim();
  const fallback = (process.env.GROQ_FALLBACK_MODEL || "qwen/qwen3.8-27b").trim();
  return Array.from(new Set([primary, fast, fallback].filter(Boolean)));
}

export function getGroqFastModels(): string[] {
  const primary = (process.env.GROQ_FAST_MODEL || "openai/gpt-oss-20b").trim();
  const fallback = (process.env.GROQ_FALLBACK_MODEL || "qwen/qwen3.8-27b").trim();
  return Array.from(new Set([primary, fallback].filter(Boolean)));
}

/**
 * Recursively transforms a JSON Schema into Groq/OpenAI strict mode format:
 * every object node gets `additionalProperties: false` and all property keys in `required`.
 */
export function toStrictJsonSchema(node: unknown): unknown {
  if (!node || typeof node !== "object") return node;
  if (Array.isArray(node)) return node.map(toStrictJsonSchema);

  const src = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const [k, v] of Object.entries(src)) {
    if (k === "properties" && v && typeof v === "object" && !Array.isArray(v)) {
      const props: Record<string, unknown> = {};
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        props[pk] = toStrictJsonSchema(pv);
      }
      out.properties = props;
    } else if (k === "items") {
      out.items = toStrictJsonSchema(v);
    } else {
      out[k] = v;
    }
  }

  if (out.type === "object" && out.properties && typeof out.properties === "object") {
    out.additionalProperties = false;
    out.required = Object.keys(out.properties as Record<string, unknown>);
  }

  return out;
}

function stripJsonFence(text: string): string {
  return text
    .trim()
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "")
    .trim();
}

function getModelTuning(model: string, requestedMaxTokens?: number): Record<string, unknown> {
  const lower = model.toLowerCase();
  if (lower.startsWith("qwen/")) {
    // Groq Free Tier enforces a 1,000 OTPM limit on qwen/qwen3.8-27b (default 2,048 fails with 429).
    const capped = requestedMaxTokens ? Math.min(requestedMaxTokens, 950) : 950;
    return { reasoning_effort: "none", max_tokens: capped };
  }
  if (lower.includes("gpt-oss")) {
    const defaultMax = lower.includes("120b") ? 2400 : 2200;
    return {
      reasoning_effort: "low",
      max_tokens: requestedMaxTokens ?? defaultMax,
    };
  }
  return requestedMaxTokens ? { max_tokens: requestedMaxTokens } : {};
}

async function callGroqCompletions(
  body: Record<string, unknown>,
  timeoutMs = 45_000
): Promise<{ ok: boolean; status: number; content: string; errorText: string }> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is missing.");
  }

  const response = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => response.statusText);
    return { ok: false, status: response.status, content: "", errorText };
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = String(data?.choices?.[0]?.message?.content || "").trim();
  return { ok: true, status: response.status, content, errorText: "" };
}

export async function groqChatJson<T = unknown>(params: {
  messages: GroqMessage[];
  schemaName: string;
  schema: Record<string, unknown>;
  models?: string[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  validate?: (raw: unknown) => T;
}): Promise<{ data: T; model: string }> {
  const models = params.models?.length ? params.models : getGroqGradingModels();
  const strictSchema = toStrictJsonSchema(params.schema);
  let lastError = "Groq request failed.";

  const parseAndValidate = (content: string): T => {
    const parsed = JSON.parse(stripJsonFence(content));
    return params.validate ? params.validate(parsed) : (parsed as T);
  };

  for (const model of models) {
    const tuning = getModelTuning(model, params.maxTokens);
    const res = await callGroqCompletions(
      {
        model,
        messages: params.messages,
        temperature: params.temperature ?? 0.2,
        ...tuning,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: params.schemaName,
            strict: true,
            schema: strictSchema,
          },
        },
      },
      params.timeoutMs ?? 45_000
    );

    if (res.ok && res.content) {
      try {
        return { data: parseAndValidate(res.content), model };
      } catch (err) {
        lastError = `Groq ${model} invalid JSON output: ${err instanceof Error ? err.message : String(err)}`;
        continue;
      }
    }

    // If strict json_schema is rejected (400), retry the same model with json_object mode + schema reminder
    if (res.status === 400) {
      const schemaReminder: GroqMessage = {
        role: "system",
        content:
          "You MUST output a valid JSON object strictly containing every required property from this JSON Schema:\n" +
          JSON.stringify(strictSchema),
      };
      const retry = await callGroqCompletions(
        {
          model,
          messages: [schemaReminder, ...params.messages],
          temperature: params.temperature ?? 0.2,
          ...tuning,
          response_format: { type: "json_object" },
        },
        params.timeoutMs ?? 45_000
      );
      if (retry.ok && retry.content) {
        try {
          return { data: parseAndValidate(retry.content), model };
        } catch (err) {
          lastError = `Groq ${model} json_object validation failed: ${err instanceof Error ? err.message : String(err)}`;
          continue;
        }
      }
      lastError = `Groq ${model} (${retry.status}): ${retry.errorText}`;
      continue;
    }

    lastError = `Groq ${model} (${res.status}): ${res.errorText}`;
    if (res.status === 429 || res.status === 413 || res.status >= 500 || res.status === 404) {
      continue;
    }
    break;
  }

  throw new Error(lastError);
}

export async function groqChatText(params: {
  messages: GroqMessage[];
  models?: string[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<{ text: string; model: string }> {
  const models = params.models?.length ? params.models : getGroqFastModels();
  let lastError = "Groq text request failed.";

  for (const model of models) {
    const tuning = getModelTuning(model, params.maxTokens);
    const res = await callGroqCompletions(
      {
        model,
        messages: params.messages,
        temperature: params.temperature ?? 0.4,
        ...tuning,
      },
      params.timeoutMs ?? 25_000
    );

    if (res.ok && res.content) {
      return { text: res.content, model };
    }

    lastError = `Groq ${model} (${res.status}): ${res.errorText}`;
    if (res.status === 429 || res.status === 413 || res.status >= 500 || res.status === 404) {
      continue;
    }
    break;
  }

  throw new Error(lastError);
}
