import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/prisma";

const QuestionItemSchema = z.object({
  id: z.string().optional(),
  part: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  topic: z.string().trim().min(1).max(160),
  prompt: z.string().trim().min(1).max(600),
  cueCardBullets: z.array(z.string()).optional().default([]),
  followUps: z.array(z.string()).optional(),
  aiGenerated: z.boolean().optional(),
});

const CreateSessionSchema = z.object({
  mode: z.enum(["FULL_TEST", "PRACTICE_SINGLE", "PRACTICE_TOPIC"]).optional().default("PRACTICE_SINGLE"),
  questionSet: z.array(QuestionItemSchema).min(1).max(30),
});

export async function GET() {
  const sessions = await db.testSession.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      mode: true,
      status: true,
      overallBand: true,
      fcBand: true,
      lrBand: true,
      graBand: true,
      prBand: true,
      createdAt: true,
      completedAt: true,
      _count: { select: { attempts: true } },
    },
  });
  return NextResponse.json({ sessions });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = CreateSessionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Question set is invalid.", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const user = await db.user.upsert({
    where: { email: "guest@local.test" },
    update: {},
    create: { id: "guest", email: "guest@local.test", name: "Guest" },
  });

  const session = await db.testSession.create({
    data: {
      userId: user.id,
      mode: parsed.data.mode,
      questionSetJson: JSON.stringify(parsed.data.questionSet),
    },
  });

  return NextResponse.json({ session: { id: session.id } }, { status: 201 });
}
