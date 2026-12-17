import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/prisma";
import { getGroqFastModels, groqChatJson, hasGroqKey } from "@/lib/grading/groqClient";
import {
  dedupeQuestions,
  htmlToStructuredText,
  ParsedQuestionItem,
  parseForecastInput,
} from "@/lib/questions/forecastParser";

const CrawlRequestSchema = z.object({
  mode: z.enum(["url", "text"]),
  url: z.string().trim().optional(),
  rawText: z.string().optional(),
  defaultPart: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional().default(1),
  useAi: z.boolean().optional().default(true),
  save: z.boolean().optional().default(false),
  source: z.enum(["forecast", "custom"]).optional().default("forecast"),
});

function isPublicHttpUrl(rawUrl: string): { ok: boolean; parsed?: URL; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "URL không đúng định dạng." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: "Chỉ hỗ trợ đường dẫn http:// hoặc https://." };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return { ok: false, reason: "Không hỗ trợ crawl địa chỉ nội bộ." };
  }
  return { ok: true, parsed };
}

async function extractWithGroq(text: string, defaultPart: 1 | 2 | 3): Promise<ParsedQuestionItem[] | null> {
  if (!hasGroqKey()) return null;
  // Keep payload well below Groq Free Tier's 8,000 TPM limit
  const snippet = text.slice(0, 4_500);
  if (snippet.trim().length < 20) return null;

  const schema = {
    type: "object",
    properties: {
      questions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            part: { type: "integer", enum: [1, 2, 3] },
            topic: { type: "string" },
            prompt: { type: "string" },
            cueCardBullets: { type: "array", items: { type: "string" } },
          },
          required: ["part", "topic", "prompt", "cueCardBullets"],
        },
      },
    },
    required: ["questions"],
  };

  const { data } = await groqChatJson<{ questions?: any[] }>({
    schemaName: "forecast_question_extract",
    schema,
    models: getGroqFastModels(),
    temperature: 0.1,
    maxTokens: 900,
    timeoutMs: 15_000,
    messages: [
      {
        role: "system",
        content: "Extract IELTS Speaking forecast questions cleanly into the required JSON schema.",
      },
      {
        role: "user",
        content: [
          "Extract all IELTS Speaking forecast questions from the raw web text below into JSON.",
          `If a question does not clearly specify Part 1, 2, or 3, assign part = ${defaultPart}.`,
          "Group questions under clean, concise English topic names (e.g. 'Work or studies', 'Tidiness', 'Travelling').",
          "For Part 2 cue cards, put the main 'Describe ...' prompt in `prompt` and the bullet points ('You should say...') in `cueCardBullets`.",
          "Ignore navigation menus, buttons, band scores, 'Đã luyện X lần', and UI text.",
          "",
          snippet,
        ].join("\n"),
      },
    ],
  });

  if (!Array.isArray(data?.questions)) return null;
  const items: ParsedQuestionItem[] = [];
  for (const q of data.questions) {
    const prompt = String(q?.prompt || "").trim();
    const topic = String(q?.topic || "General").trim() || "General";
    const p = Number(q?.part ?? defaultPart);
    const part: 1 | 2 | 3 = p === 2 ? 2 : p === 3 ? 3 : 1;
    const cueCardBullets = Array.isArray(q?.cueCardBullets)
      ? q.cueCardBullets.map((s: unknown) => String(s).trim()).filter(Boolean)
      : [];
    if (prompt.length >= 4) {
      items.push({ part, topic, prompt, cueCardBullets });
    }
  }
  return dedupeQuestions(items);
}

async function extractWithGemini(text: string, defaultPart: 1 | 2 | 3): Promise<ParsedQuestionItem[] | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  const snippet = text.slice(0, 28_000);
  if (snippet.trim().length < 20) return null;

  const { GoogleGenAI } = await import("@google/genai");
  const ai: any = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  const schema = {
    type: "object",
    properties: {
      questions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            part: { type: "integer", enum: [1, 2, 3] },
            topic: { type: "string" },
            prompt: { type: "string" },
            cueCardBullets: { type: "array", items: { type: "string" } },
          },
          required: ["part", "topic", "prompt", "cueCardBullets"],
        },
      },
    },
    required: ["questions"],
  };

  const response = await ai.interactions.create({
    model: process.env.GEMINI_MODEL || "gemini-4-hydrogen",
    input: [
      {
        type: "text",
        text: [
          "Extract all IELTS Speaking forecast questions from the raw web text below.",
          `If a question does not clearly specify Part 1, 2, or 3, assign part = ${defaultPart}.`,
          "Group questions under clean, concise English topic names (e.g. 'Work or studies', 'Tidiness', 'Travelling').",
          "For Part 2 cue cards, put the main 'Describe ...' prompt in `prompt` and the bullet points ('You should say...') in `cueCardBullets`.",
          "Ignore navigation menus, buttons, band scores, 'Đã luyện X lần', and UI text.",
          "Return JSON matching the schema.",
          "",
          snippet,
        ].join("\n"),
      },
    ],
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema,
    },
    store: false,
  });

  const rawText = String(response.output_text || "")
    .trim()
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "");
  const parsed = JSON.parse(rawText);
  if (!Array.isArray(parsed?.questions)) return null;

  const items: ParsedQuestionItem[] = [];
  for (const q of parsed.questions) {
    const prompt = String(q?.prompt || "").trim();
    const topic = String(q?.topic || "General").trim() || "General";
    const p = Number(q?.part ?? defaultPart);
    const part: 1 | 2 | 3 = p === 2 ? 2 : p === 3 ? 3 : 1;
    const cueCardBullets = Array.isArray(q?.cueCardBullets)
      ? q.cueCardBullets.map(String).map((s: string) => s.trim()).filter(Boolean)
      : [];
    if (prompt.length >= 4) {
      items.push({ part, topic, prompt, cueCardBullets });
    }
  }
  return dedupeQuestions(items);
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
  }

  const parsed = CrawlRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Tham số crawl không hợp lệ.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { mode, url, rawText, defaultPart, useAi, save, source } = parsed.data;
  let sourceText = "";
  let warning: string | null = null;

  if (mode === "url") {
    if (!url) {
      return NextResponse.json({ error: "Vui lòng nhập URL cần crawl." }, { status: 400 });
    }
    const check = isPublicHttpUrl(url);
    if (!check.ok || !check.parsed) {
      return NextResponse.json({ error: check.reason || "URL không hợp lệ." }, { status: 400 });
    }

    const host = check.parsed.hostname.toLowerCase();
    if (host === "luyennoi.com" || host.endsWith(".luyennoi.com")) {
      return NextResponse.json(
        {
          error:
            "Trang luyennoi.com yêu cầu đăng nhập tài khoản và chặn truy cập API tự động (robots.txt), nên không thể crawl trực tiếp từ server. Hãy mở trang Forecast trên trình duyệt bạn đã đăng nhập, bấm Ctrl+A → Ctrl+C rồi dán vào tab 'Dán nội dung từ web' ngay bên cạnh để tách tự động theo Topic & Part!",
          requiresManualPaste: true,
        },
        { status: 422 }
      );
    }

    try {
      const response = await fetch(check.parsed.toString(), {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; IELTSPracticeImporter/1.0)",
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(15_000),
      });

      if (response.status === 401 || response.status === 403) {
        return NextResponse.json(
          {
            error:
              "Trang web này yêu cầu đăng nhập hoặc chặn bot. Hãy copy nội dung từ trình duyệt rồi dán vào tab 'Dán nội dung từ web'.",
            requiresManualPaste: true,
          },
          { status: 422 }
        );
      }
      if (!response.ok) {
        return NextResponse.json(
          { error: `Không tải được trang web (HTTP ${response.status}).` },
          { status: 502 }
        );
      }

      const contentType = response.headers.get("content-type") || "";
      const payload = await response.text();
      sourceText = contentType.includes("json") ? payload : htmlToStructuredText(payload);
    } catch (error) {
      return NextResponse.json(
        {
          error:
            error instanceof Error
              ? `Lỗi tải trang: ${error.message}`
              : "Không thể kết nối tới URL này.",
        },
        { status: 502 }
      );
    }
  } else {
    if (!rawText || !rawText.trim()) {
      return NextResponse.json({ error: "Vui lòng dán nội dung câu hỏi cần tách." }, { status: 400 });
    }
    sourceText = rawText;
  }

  // Always run fast deterministic parser first (instant, unlimited length, zero rate limits)
  const deterministicItems = parseForecastInput(sourceText, defaultPart);
  let items: ParsedQuestionItem[] = [];

  // Use AI only when input is small enough for Free Tier TPM or when deterministic parser found too little
  const shouldUseAi = useAi && (deterministicItems.length < 2 || sourceText.length <= 4_500);
  if (shouldUseAi) {
    if (hasGroqKey()) {
      try {
        const groqItems = await extractWithGroq(sourceText, defaultPart);
        if (groqItems && groqItems.length > 0) {
          items = groqItems;
        }
      } catch (error) {
        console.warn("[ForecastCrawl] Groq parser failed, using rule-based parser:", error);
      }
    }
    if (items.length === 0 && deterministicItems.length === 0 && process.env.GEMINI_API_KEY) {
      try {
        const aiItems = await extractWithGemini(sourceText, defaultPart);
        if (aiItems && aiItems.length > 0) {
          items = aiItems;
        }
      } catch (error) {
        console.warn("[ForecastCrawl] Gemini parser fallback to rule-based parser:", error);
        warning = "Không dùng được AI tách nâng cao, đã tự chuyển sang bộ tách nhanh.";
      }
    }
  }

  if (items.length === 0) {
    items = deterministicItems;
  } else if (deterministicItems.length > items.length) {
    // Prefer deterministic parser if AI truncated a long pasted list
    items = deterministicItems;
  }

  if (items.length === 0) {
    return NextResponse.json(
      {
        error:
          "Không tìm thấy câu hỏi IELTS nào từ nội dung này. Thử dán trực tiếp danh sách chủ đề & câu hỏi (mỗi câu 1 dòng, có dấu ? hoặc bắt đầu bằng Describe...).",
      },
      { status: 422 }
    );
  }

  if (!save) {
    return NextResponse.json({
      items,
      count: items.length,
      warning,
    });
  }

  const existing = await db.question.findMany({
    select: { part: true, topic: true, prompt: true },
  });
  const seen = new Set(
    existing.map((q) => `${q.part}::${q.topic.trim().toLowerCase()}::${q.prompt.trim().toLowerCase()}`)
  );

  let created = 0;
  let skipped = 0;
  for (const item of items) {
    const key = `${item.part}::${item.topic.toLowerCase()}::${item.prompt.toLowerCase()}`;
    if (seen.has(key)) {
      skipped++;
      continue;
    }
    seen.add(key);
    await db.question.create({
      data: {
        part: item.part,
        topic: item.topic,
        prompt: item.prompt,
        cueCardBullets: item.cueCardBullets.length ? JSON.stringify(item.cueCardBullets) : null,
        source,
      },
    });
    created++;
  }

  return NextResponse.json(
    {
      saved: true,
      created,
      skipped,
      count: items.length,
      items,
      warning,
    },
    { status: 201 }
  );
}
