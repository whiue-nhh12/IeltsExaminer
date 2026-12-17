import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/prisma";
import { generateReadingWordsWithAi } from "@/lib/vocab/readingGenerator";

const GenerateSchema = z.object({
  topic: z.string().trim().min(1).max(160),
  count: z.number().int().min(3).max(15).optional().default(8),
  cefrLevel: z.enum(["MIXED", "C1", "C2"]).optional().default("MIXED"),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
  }

  const parsed = GenerateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Tham số sinh từ vựng không hợp lệ.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { topic, count, cefrLevel } = parsed.data;
  const existingRows = await db.readingVocab.findMany({
    where: { topic },
    select: { word: true },
  });
  const seen = new Set(existingRows.map((r) => r.word.trim().toLowerCase()));

  try {
    const generated = await generateReadingWordsWithAi({
      topic,
      count,
      cefrLevel,
      existingWords: existingRows.map((r) => r.word),
    });

    const toInsert: Array<{
      word: string;
      pos: string;
      ipa: string | null;
      cefr: string;
      topic: string;
      meaningVi: string;
      synonymsJson: string | null;
      readingContext: string;
    }> = [];
    let skipped = 0;

    for (const item of generated.words) {
      const normalizedKey = item.word.trim().toLowerCase();
      if (seen.has(normalizedKey)) {
        skipped++;
        continue;
      }
      seen.add(normalizedKey);
      toInsert.push({
        word: item.word,
        pos: item.pos,
        ipa: item.ipa || null,
        cefr: item.cefr,
        topic,
        meaningVi: item.meaningVi,
        synonymsJson: item.synonyms.length ? JSON.stringify(item.synonyms) : null,
        readingContext: item.readingContext,
      });
    }

    const createdRows = await db.$transaction(async (tx) => {
      const rows = [];
      for (const data of toInsert) {
        rows.push(await tx.readingVocab.create({ data }));
      }
      return rows;
    });

    return NextResponse.json(
      {
        created: createdRows.length,
        skipped,
        provider: generated.provider,
        items: createdRows.map((row) => ({
          id: row.id,
          word: row.word,
          pos: row.pos,
          ipa: row.ipa || "",
          cefr: row.cefr === "C2" ? "C2" : "C1",
          topic: row.topic,
          meaningVi: row.meaningVi,
          synonyms: row.synonymsJson ? JSON.parse(row.synonymsJson) : [],
          readingContext: row.readingContext || "",
          mastered: row.mastered,
          createdAt: row.createdAt,
        })),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[ReadingVocabGenerate]", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể sinh từ vựng Reading bằng AI.",
      },
      { status: 502 }
    );
  }
}
