export type ParsedQuestionItem = {
  part: 1 | 2 | 3;
  topic: string;
  prompt: string;
  cueCardBullets: string[];
};

const UI_NOISE_LINES = new Set([
  "forecast",
  "chia sẻ topic",
  "luyện topic này",
  "ẩn câu đã trả lời",
  "tìm câu hỏi",
  "luyện part 1",
  "luyện part 2",
  "luyện part 3",
  "câu bạn thêm",
  "you should say:",
  "you should say",
]);

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

export function htmlToStructuredText(html: string): string {
  const withoutBlocks = html
    .replace(/<script[\s\S]*?<\/script>/gi, "\n")
    .replace(/<style[\s\S]*?<\/style>/gi, "\n")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, "\n")
    .replace(/<svg[\s\S]*?<\/svg>/gi, "\n");

  const withBreaks = withoutBlocks
    .replace(/<\/?(?:h[1-6]|p|div|section|article|li|tr|br|hr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  return decodeEntities(withBreaks)
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function cleanLine(line: string): string {
  return line
    .replace(/^[\s•·▪►▸\-*]+/, "")
    .replace(/^\d+[.)]\s+/, "")
    .replace(/\s*[>›»]+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isNoiseLine(line: string): boolean {
  const lower = line.toLowerCase();
  if (!lower || lower.length < 2) return true;
  if (UI_NOISE_LINES.has(lower)) return true;
  if (/^đã luyện \d+ lần$/i.test(lower)) return true;
  if (/^\d+(\.\d+)?$/.test(lower)) return true; // standalone band score like "6.5"
  return false;
}

function detectPartHeader(line: string): 1 | 2 | 3 | null {
  const m = line.match(/^(?:#{1,4}\s*)?(?:ielts\s+speaking\s+)?part\s*([123])\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  return n === 1 || n === 2 || n === 3 ? n : null;
}

function isPart2CuePrompt(line: string): boolean {
  return /^(?:describe|talk about)\s+(?:a|an|the|someone|something|one|your)\b/i.test(line);
}

function looksLikeQuestion(line: string): boolean {
  if (line.endsWith("?")) return true;
  if (isPart2CuePrompt(line)) return true;
  return /^(?:do|does|did|are|is|was|were|have|has|had|can|could|will|would|should|what|why|how|when|where|who|which|tell me)\b/i.test(
    line
  ) && line.length >= 22;
}

function looksLikeTopicHeading(line: string): boolean {
  if (line.endsWith("?")) return false;
  if (isPart2CuePrompt(line)) return false;
  if (/^you should say/i.test(line)) return false;
  if (/^and explain\b/i.test(line)) return false;
  if (/^(?:topic|chủ đề)\s*[:\-–]/i.test(line)) return true;
  if (/^#{1,4}\s+/.test(line)) return true;
  const words = line.split(/\s+/).filter(Boolean);
  return words.length >= 1 && words.length <= 8 && line.length <= 65 && !/[.!?;]$/.test(line);
}

function cleanTopicTitle(line: string): string {
  return line
    .replace(/^#{1,4}\s+/, "")
    .replace(/^(?:topic|chủ đề)\s*\d*\s*[:\-–]\s*/i, "")
    .replace(/^\d+[.)]\s+/, "")
    .trim();
}

export function parseForecastInput(rawInput: string, defaultPart: 1 | 2 | 3 = 1): ParsedQuestionItem[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  // 1. Direct JSON array support
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.questions) ? parsed.questions : [];
      const out: ParsedQuestionItem[] = [];
      for (const item of list) {
        if (!item || typeof item !== "object") continue;
        const prompt = String(item.prompt || item.question || "").trim();
        if (!prompt) continue;
        const rawPart = Number(item.part ?? defaultPart);
        const part: 1 | 2 | 3 = rawPart === 2 ? 2 : rawPart === 3 ? 3 : 1;
        const topic = String(item.topic || "General").trim() || "General";
        const cueCardBullets = Array.isArray(item.cueCardBullets)
          ? item.cueCardBullets.map((s: unknown) => String(s).trim()).filter(Boolean)
          : [];
        out.push({ part, topic, prompt, cueCardBullets });
      }
      if (out.length > 0) return dedupeQuestions(out);
    } catch {
      // Fall through to text/HTML parser
    }
  }

  const text = /<[a-z][\s\S]*>/i.test(trimmed) ? htmlToStructuredText(trimmed) : trimmed;
  const rawLines = text.split(/\r?\n/);

  let currentPart: 1 | 2 | 3 = defaultPart;
  let currentTopic = "General";
  let activePart2: ParsedQuestionItem | null = null;
  let collectingBullets = false;
  const results: ParsedQuestionItem[] = [];

  for (const rawLine of rawLines) {
    const trimmedRaw = rawLine.trim();
    if (!trimmedRaw) {
      if (activePart2 && activePart2.cueCardBullets.length > 0) {
        collectingBullets = false;
      }
      continue;
    }

    const detectedPart = detectPartHeader(trimmedRaw);
    if (detectedPart) {
      currentPart = detectedPart;
      activePart2 = null;
      collectingBullets = false;
      const rest = trimmedRaw.replace(/^(?:#{1,4}\s*)?(?:ielts\s+speaking\s+)?part\s*[123]\s*[:\-–]?\s*/i, "").trim();
      if (rest && looksLikeTopicHeading(rest)) {
        currentTopic = cleanTopicTitle(rest);
      }
      continue;
    }

    const cleaned = cleanLine(trimmedRaw);
    if (isNoiseLine(cleaned)) {
      if (/^you should say/i.test(cleaned) && activePart2) {
        collectingBullets = true;
      }
      continue;
    }

    if (isPart2CuePrompt(cleaned)) {
      const topicGuess =
        currentTopic !== "General"
          ? currentTopic
          : cleaned
              .replace(/^(?:describe|talk about)\s+/i, "")
              .replace(/[.?!]+$/, "")
              .split(/\s+/)
              .slice(0, 6)
              .join(" ");
      activePart2 = {
        part: 2,
        topic: topicGuess || "Cue Card",
        prompt: cleaned,
        cueCardBullets: [],
      };
      results.push(activePart2);
      collectingBullets = true;
      continue;
    }

    if (activePart2 && collectingBullets) {
      const isBulletShape =
        /^[-•*▪▸]/.test(trimmedRaw) ||
        /^(?:what|where|when|who|why|how|and explain)\b/i.test(cleaned);
      if (isBulletShape && !cleaned.endsWith("?") && cleaned.length <= 160) {
        activePart2.cueCardBullets.push(cleaned);
        continue;
      }
      collectingBullets = false;
      activePart2 = null;
    }

    if (looksLikeQuestion(cleaned)) {
      results.push({
        part: currentPart,
        topic: currentTopic,
        prompt: cleaned,
        cueCardBullets: [],
      });
      continue;
    }

    if (looksLikeTopicHeading(trimmedRaw)) {
      currentTopic = cleanTopicTitle(trimmedRaw);
      activePart2 = null;
      collectingBullets = false;
    }
  }

  return dedupeQuestions(results);
}

export function dedupeQuestions(items: ParsedQuestionItem[]): ParsedQuestionItem[] {
  const seen = new Set<string>();
  const out: ParsedQuestionItem[] = [];
  for (const item of items) {
    const prompt = item.prompt.trim();
    const topic = (item.topic.trim() || "General").slice(0, 240);
    if (prompt.length < 3) continue;
    const key = `${item.part}::${topic.toLowerCase()}::${prompt.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      ...item,
      topic,
      prompt: prompt.slice(0, 1800),
      cueCardBullets: item.cueCardBullets.map((b) => b.trim()).filter(Boolean),
    });
  }
  return out;
}
