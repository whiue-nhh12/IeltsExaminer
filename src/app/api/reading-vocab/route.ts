import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/prisma";
import { DEFAULT_READING_TOPICS } from "@/lib/vocab/readingGenerator";

function parseSynonyms(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map(String).map((s) => s.trim()).filter(Boolean);
  } catch {}
  return [];
}

function present(row: any) {
  return {
    id: row.id,
    word: row.word,
    pos: row.pos,
    ipa: row.ipa || "",
    cefr: row.cefr === "C2" ? "C2" : "C1",
    topic: row.topic,
    meaningVi: row.meaningVi,
    synonyms: parseSynonyms(row.synonymsJson),
    readingContext: row.readingContext || "",
    mastered: Boolean(row.mastered),
    createdAt: row.createdAt,
  };
}

const CreateReadingWordSchema = z.object({
  word: z.string().trim().min(2).max(120),
  pos: z.string().trim().min(1).max(30).optional().default("adj"),
  ipa: z.string().trim().max(120).optional().default(""),
  cefr: z.enum(["C1", "C2"]).optional().default("C1"),
  topic: z.string().trim().min(1).max(160),
  meaningVi: z.string().trim().min(1).max(400),
  synonyms: z.array(z.string().trim()).optional().default([]),
  readingContext: z.string().trim().max(600).optional().default(""),
});

export async function GET(req: NextRequest) {
  const topic = req.nextUrl.searchParams.get("topic")?.trim();
  const cefr = req.nextUrl.searchParams.get("cefr")?.trim();
  const q = req.nextUrl.searchParams.get("q")?.trim().toLowerCase();

  const all = await db.readingVocab.findMany({
    orderBy: [{ topic: "asc" }, { createdAt: "desc" }],
  });

  const topicMap = new Map<string, { topic: string; count: number; masteredCount: number; isStarter: boolean }>();
  for (const starter of DEFAULT_READING_TOPICS) {
    topicMap.set(starter, { topic: starter, count: 0, masteredCount: 0, isStarter: true });
  }

  for (const row of all) {
    const key = row.topic || "General";
    if (!topicMap.has(key)) {
      topicMap.set(key, { topic: key, count: 0, masteredCount: 0, isStarter: false });
    }
    const bucket = topicMap.get(key)!;
    bucket.count++;
    if (row.mastered) bucket.masteredCount++;
  }

  const presented = all.map(present);
  const filtered = presented.filter((item) => {
    if (topic && topic !== "ALL" && item.topic !== topic) return false;
    if (cefr && cefr !== "ALL" && item.cefr !== cefr) return false;
    if (q) {
      const hay = `${item.word} ${item.meaningVi} ${item.synonyms.join(" ")} ${item.readingContext} ${item.topic}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return NextResponse.json({
    items: filtered,
    totalCount: all.length,
    topics: Array.from(topicMap.values()),
  });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
  }

  const parsed = CreateReadingWordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thông tin từ vựng Reading chưa hợp lệ.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const existing = await db.readingVocab.findMany({
    where: { topic: data.topic },
    select: { word: true },
  });
  const dup = existing.some((row) => row.word.trim().toLowerCase() === data.word.toLowerCase());
  if (dup) {
    return NextResponse.json(
      { error: `Từ "${data.word}" đã có trong chủ đề "${data.topic}".` },
      { status: 409 }
    );
  }

  const created = await db.readingVocab.create({
    data: {
      word: data.word,
      pos: data.pos,
      ipa: data.ipa || null,
      cefr: data.cefr,
      topic: data.topic,
      meaningVi: data.meaningVi,
      synonymsJson: data.synonyms.length ? JSON.stringify(data.synonyms.filter(Boolean)) : null,
      readingContext: data.readingContext || null,
    },
  });

  return NextResponse.json({ item: present(created) }, { status: 201 });
}
