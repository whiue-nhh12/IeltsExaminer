import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/prisma";

const UpdateVocabSchema = z.object({
  mastered: z.boolean().optional(),
  topic: z.string().trim().min(1).max(160).optional(),
  meaningVi: z.string().trim().min(1).max(600).optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
  }

  const parsed = UpdateVocabSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Cập nhật không hợp lệ." }, { status: 400 });
  }

  const existing = await db.savedVocab.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy từ vựng." }, { status: 404 });
  }

  const updated = await db.savedVocab.update({
    where: { id },
    data: parsed.data,
  });

  return NextResponse.json({ item: updated });
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const existing = await db.savedVocab.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy từ vựng." }, { status: 404 });
  }

  await db.savedVocab.delete({ where: { id } });
  return NextResponse.json({ deleted: true, id });
}
