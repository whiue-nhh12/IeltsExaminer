import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/prisma";

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Thiếu mã câu hỏi." }, { status: 400 });
  }

  const existing = await db.question.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy câu hỏi." }, { status: 404 });
  }

  await db.attempt.updateMany({
    where: { questionId: id },
    data: { questionId: null },
  });
  await db.question.delete({ where: { id } });

  return NextResponse.json({ deleted: true, id });
}
