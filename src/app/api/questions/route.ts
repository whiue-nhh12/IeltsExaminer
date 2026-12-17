import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/prisma";

function parseList(value: string | null | undefined): string[] {
  if (!value) return [];
  const trimmed = value.trim();
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed.map(String).map((x) => x.trim()).filter(Boolean);
  } catch {}
  return trimmed
    .split(/;\s*|\r?\n/)
    .map((item) => item.replace(/^[-•]\s*/, "").trim())
    .filter(Boolean);
}

function sample<T>(items: T[], count: number): T[] {
  return [...items].sort(() => Math.random() - 0.5).slice(0, count);
}

function present(q: any) {
  const attempts = Array.isArray(q.attempts) ? q.attempts : [];
  const scoredBands = attempts
    .map((a: any) => a?.overallBand)
    .filter((b: unknown): b is number => typeof b === "number" && Number.isFinite(b));
  const latestBand = scoredBands.length ? scoredBands[0] : null;
  const bestBand = scoredBands.length ? Math.max(...scoredBands) : null;

  return {
    id: q.id,
    part: q.part,
    topic: q.topic,
    prompt: q.prompt,
    cueCardBullets: parseList(q.cueCardBullets),
    followUps: parseList(q.followUps),
    source: q.source || "forecast",
    createdAt: q.createdAt,
    attemptCount: attempts.length,
    latestBand,
    bestBand,
  };
}

const cleanStringArray = z
  .array(z.string().trim())
  .optional()
  .default([])
  .transform((arr) => arr.filter(Boolean));

const CreateQuestionSchema = z.object({
  part: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  topic: z.string().trim().min(1).max(300),
  prompt: z.string().trim().min(3).max(2000),
  cueCardBullets: cleanStringArray,
  followUps: cleanStringArray,
  source: z.enum(["forecast", "custom"]).optional().default("custom"),
});

const BulkCreateSchema = z.object({
  questions: z.array(CreateQuestionSchema).min(1).max(2000),
});

export async function GET(req: NextRequest) {
  const part = Number(req.nextUrl.searchParams.get("part") || 0);
  const mode = req.nextUrl.searchParams.get("mode");
  const view = req.nextUrl.searchParams.get("view");
  const source = req.nextUrl.searchParams.get("source");

  if (mode === "full") {
    const all = await db.question.findMany({ orderBy: { topic: "asc" } });
    const cards = all.filter((q) => q.part === 2);
    const card = sample(cards, 1)[0];
    const part1 = sample(
      all.filter((q) => q.part === 1),
      4
    );
    const allPart3 = all.filter((q) => q.part === 3);
    if (!card || part1.length < 4 || allPart3.length < 3) {
      return NextResponse.json(
        { error: "Question bank is incomplete. Run npm run db:seed." },
        { status: 503 }
      );
    }
    const related = sample(
      allPart3.filter((q) => q.topic === card.topic),
      3
    );
    const fallback = sample(
      allPart3.filter((q) => q.topic !== card.topic),
      3 - related.length
    );
    const part3 = [...related, ...fallback];
    return NextResponse.json({ questions: [...part1, card, ...part3].map(present) });
  }

  if (view === "bank") {
    const where: Record<string, unknown> = {};
    if (part === 1 || part === 2 || part === 3) where.part = part;
    if (source === "custom" || source === "forecast") where.source = source;

    const rows = await db.question.findMany({
      where,
      orderBy: [{ topic: "asc" }, { createdAt: "asc" }],
      include: {
        attempts: {
          select: { overallBand: true, createdAt: true },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    const [part1Count, part2Count, part3Count, customCount] = await Promise.all([
      db.question.count({ where: { part: 1 } }),
      db.question.count({ where: { part: 2 } }),
      db.question.count({ where: { part: 3 } }),
      db.question.count({ where: { source: "custom" } }),
    ]);

    return NextResponse.json({
      questions: rows.map(present),
      counts: {
        part1: part1Count,
        part2: part2Count,
        part3: part3Count,
        custom: customCount,
      },
    });
  }

  const all = await db.question.findMany({
    where: part ? { part } : {},
    orderBy: { topic: "asc" },
  });
  return NextResponse.json({ questions: sample(all, 12).map(present) });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
  }

  const isBulk = Boolean(body && typeof body === "object" && "questions" in body);
  const itemsToInsert = isBulk
    ? BulkCreateSchema.safeParse(body)
    : CreateQuestionSchema.safeParse(body);

  if (!itemsToInsert.success) {
    const firstIssue = itemsToInsert.error.issues[0];
    const detail = firstIssue ? ` (${firstIssue.path.join(".")}: ${firstIssue.message})` : "";
    return NextResponse.json(
      { error: "Thông tin câu hỏi chưa hợp lệ" + detail + ".", details: itemsToInsert.error.flatten() },
      { status: 400 }
    );
  }

  const list = isBulk
    ? (itemsToInsert.data as z.infer<typeof BulkCreateSchema>).questions
    : [itemsToInsert.data as z.infer<typeof CreateQuestionSchema>];

  const existing = await db.question.findMany({
    select: { part: true, topic: true, prompt: true },
  });
  const seen = new Set(
    existing.map((q) => `${q.part}::${q.topic.trim().toLowerCase()}::${q.prompt.trim().toLowerCase()}`)
  );

  const toCreate: Array<{
    part: number;
    topic: string;
    prompt: string;
    cueCardBullets: string | null;
    followUps: string | null;
    source: string;
  }> = [];
  let skipped = 0;

  for (const item of list) {
    const key = `${item.part}::${item.topic.toLowerCase()}::${item.prompt.toLowerCase()}`;
    if (seen.has(key)) {
      skipped++;
      continue;
    }
    seen.add(key);
    toCreate.push({
      part: item.part,
      topic: item.topic,
      prompt: item.prompt,
      cueCardBullets: item.cueCardBullets.length ? JSON.stringify(item.cueCardBullets) : null,
      followUps: item.followUps.length ? JSON.stringify(item.followUps) : null,
      source: item.source,
    });
  }

  const createdRows = await db.$transaction(async (tx) => {
    const rows = [];
    for (const data of toCreate) {
      rows.push(await tx.question.create({ data }));
    }
    return rows;
  });

  return NextResponse.json(
    {
      created: createdRows.length,
      skipped,
      questions: createdRows.map(present),
    },
    { status: 201 }
  );
}
