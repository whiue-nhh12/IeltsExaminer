import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import { db } from "@/lib/prisma";
import { grade } from "@/lib/grading/orchestrator";
import { overall, roundBand } from "@/lib/grading/schema";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const sessionId = String(form.get("sessionId") || "");
  const questionIndex = Number(form.get("questionIndex"));
  const part = Number(form.get("part"));
  const questionText = String(form.get("questionText") || "");
  const durationSec = Number(form.get("durationSec"));
  const audio = form.get("audio");
  const allowFollowup = form.get("allowFollowup") === "true" && part === 3;

  if (
    !(audio instanceof File) ||
    !sessionId ||
    !questionText ||
    ![1, 2, 3].includes(part) ||
    !Number.isInteger(questionIndex) ||
    !Number.isFinite(durationSec) ||
    durationSec <= 0 ||
    audio.size > 25 * 1024 * 1024
  ) {
    return NextResponse.json({ error: "Audio or attempt details are invalid." }, { status: 400 });
  }

  const session = await db.testSession.findUnique({ where: { id: sessionId } });
  if (!session || session.status === "COMPLETED") {
    return NextResponse.json({ error: "Session is unavailable." }, { status: 404 });
  }

  const questions = JSON.parse(session.questionSetJson);
  if (questionIndex < 0 || questionIndex >= questions.length) {
    return NextResponse.json({ error: "Question index is invalid." }, { status: 400 });
  }

  if (await db.attempt.findUnique({ where: { sessionId_questionIndex: { sessionId, questionIndex } } })) {
    return NextResponse.json({ error: "This question was already submitted." }, { status: 409 });
  }

  const filename = randomUUID() + ".wav";
  const directory = path.resolve(process.env.AUDIO_STORAGE_DIR || "./uploads");
  const filePath = path.join(directory, filename);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(filePath, Buffer.from(await audio.arrayBuffer()));

  let graded: Awaited<ReturnType<typeof grade>>;
  try {
    graded = await grade(filePath, part, questionText, durationSec);
  } catch (error) {
    await fs.rm(filePath, { force: true }).catch(() => {});
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Grading failed." },
      { status: 502 }
    );
  }

  try {
    const attempt = await db.attempt.create({
      data: {
        sessionId,
        questionId: questions[questionIndex].id || null,
        questionIndex,
        part,
        questionText,
        audioUrl: "/api/audio/" + filename,
        durationSec,
        transcript: graded.transcript,
        azureAssessmentJson: graded.azure ? JSON.stringify(graded.azure) : null,
        metricsJson: JSON.stringify(graded.metrics),
        gradingResultJson: JSON.stringify(graded.result),
        overallBand: graded.result.scores.overall,
      },
    });

    const count = await db.attempt.count({ where: { sessionId } });
    const completed = count >= questions.length && !allowFollowup;

    if (completed) {
      const rows = await db.attempt.findMany({ where: { sessionId } });
      const scores = rows.map((row) => JSON.parse(row.gradingResultJson || "{}").scores).filter(Boolean);
      const mean = (key: string) =>
        scores.length ? scores.reduce((sum: number, score: any) => sum + score[key], 0) / scores.length : null;
      const fc = mean("fluencyCoherence");
      const lr = mean("lexicalResource");
      const gra = mean("grammaticalRange");
      const pr = mean("pronunciation");
      const fcBand = fc === null ? null : roundBand(fc);
      const lrBand = lr === null ? null : roundBand(lr);
      const graBand = gra === null ? null : roundBand(gra);
      const prBand = pr === null ? null : roundBand(pr);

      await db.testSession.update({
        where: { id: sessionId },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
          overallBand: fcBand === null ? null : overall(fcBand, lrBand!, graBand!, prBand!),
          fcBand,
          lrBand,
          graBand,
          prBand,
        },
      });
    }

    return NextResponse.json({
      attempt: { ...attempt, result: graded.result, metrics: graded.metrics },
      completed,
    });
  } catch (error) {
    await fs.rm(filePath, { force: true }).catch(() => {});
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save the graded attempt." },
      { status: 500 }
    );
  }
}
