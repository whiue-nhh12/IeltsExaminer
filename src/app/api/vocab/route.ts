import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/prisma";

const VocabItemSchema = z.object({
  phrase: z.string().trim().min(1).max(200),
  kind: z
    .enum(["collocation", "idiom", "phrasal_verb", "vocab", "upgrade"])
    .optional()
    .default("collocation"),
  topic: z.string().trim().min(1).max(160).optional().default("General"),
  meaningVi: z.string().trim().min(1).max(600),
  example: z.string().trim().max(800).optional().nullable(),
  part: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional().nullable(),
  sourceQuestion: z.string().trim().max(600).optional().nullable(),
});

const BulkVocabSchema = z.object({
  items: z.array(VocabItemSchema).min(1).max(100),
});

export async function GET(req: NextRequest) {
  const topic = req.nextUrl.searchParams.get("topic")?.trim();
  const kind = req.nextUrl.searchParams.get("kind")?.trim();
  const q = req.nextUrl.searchParams.get("q")?.trim().toLowerCase();

  const all = await db.savedVocab.findMany({
    orderBy: [{ topic: "asc" }, { createdAt: "desc" }],
  });

  const topicMap = new Map<string, { topic: string; count: number; masteredCount: number }>();
  for (const row of all) {
    const key = row.topic || "General";
    if (!topicMap.has(key)) {
      topicMap.set(key, { topic: key, count: 0, masteredCount: 0 });
    }
    const entry = topicMap.get(key)!;
    entry.count++;
    if (row.mastered) entry.masteredCount++;
  }

  const filtered = all.filter((row) => {
    if (topic && topic !== "ALL" && row.topic !== topic) return false;
    if (kind && kind !== "ALL" && row.kind !== kind) return false;
    if (q) {
      const hay = `${row.phrase} ${row.meaningVi} ${row.example || ""} ${row.topic}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return NextResponse.json({
    items: filtered,
    totalCount: all.length,
    topics: Array.from(topicMap.values()).sort((a, b) => a.topic.localeCompare(b.topic)),
  });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
  }

  const isBulk = Boolean(body && typeof body === "object" && "items" in body);
  const parsed = isBulk ? BulkVocabSchema.safeParse(body) : VocabItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thông tin từ vựng chưa hợp lệ.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const list = isBulk
    ? (parsed.data as z.infer<typeof BulkVocabSchema>).items
    : [parsed.data as z.infer<typeof VocabItemSchema>];

  const existing = await db.savedVocab.findMany({
    select: { id: true, phrase: true, topic: true },
  });
  const existingKeys = new Map(
    existing.map((row) => [`${row.topic.trim().toLowerCase()}::${row.phrase.trim().toLowerCase()}`, row.id])
  );

  const savedRows = [];
  let created = 0;
  let skipped = 0;

  for (const item of list) {
    const cleanTopic = item.topic.trim() || "General";
    const key = `${cleanTopic.toLowerCase()}::${item.phrase.toLowerCase()}`;
    if (existingKeys.has(key)) {
      skipped++;
      continue;
    }
    existingKeys.set(key, "pending");
    const row = await db.savedVocab.create({
      data: {
        phrase: item.phrase,
        kind: item.kind,
        topic: cleanTopic,
        meaningVi: item.meaningVi,
        example: item.example || null,
        part: item.part ?? null,
        sourceQuestion: item.sourceQuestion || null,
      },
    });
    savedRows.push(row);
    created++;
  }

  return NextResponse.json({ created, skipped, items: savedRows }, { status: 201 });
}
