import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import { db } from "@/lib/prisma";
import { grade } from "@/lib/grading/orchestrator";
import { overall, roundBand } from "@/lib/grading/schema";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Attempt ID is required." }, { status: 400 });
  }

  const existing = await db.attempt.findUnique({
    where: { id },
    include: { session: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Attempt not found." }, { status: 404 });
  }

  const form = await req.formData();
  const audio = form.get("audio");
  const durationSec = Number(form.get("durationSec"));

  if (
    !(audio instanceof File) ||
    !Number.isFinite(durationSec) ||
    durationSec <= 0 ||
    audio.size > 25 * 1024 * 1024
  ) {
    return NextResponse.json({ error: "Audio or duration is invalid." }, { status: 400 });
  }

  const filename = randomUUID() + ".wav";
  const directory = path.resolve(process.env.AUDIO_STORAGE_DIR || "./uploads");
  const filePath = path.join(directory, filename);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(filePath, Buffer.from(await audio.arrayBuffer()));

  let graded: Awaited<ReturnType<typeof grade>>;
  try {
    graded = await grade(filePath, existing.part, existing.questionText, durationSec);
  } catch (error) {
    await fs.rm(filePath, { force: true }).catch(() => {});
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Re-grading failed." },
      { status: 502 }
    );
  }

  const previousOverallBand = existing.overallBand;
  const oldFilename = existing.audioUrl.replace(/^\/api\/audio\//, "");

  try {
    const updated = await db.attempt.update({
      where: { id },
      data: {
        audioUrl: "/api/audio/" + filename,
        durationSec,
        transcript: graded.transcript,
        azureAssessmentJson: graded.azure ? JSON.stringify(graded.azure) : null,
        metricsJson: JSON.stringify(graded.metrics),
        gradingResultJson: JSON.stringify(graded.result),
        overallBand: graded.result.scores.overall,
        createdAt: new Date(),
      },
    });

    if (oldFilename && oldFilename !== filename && /^[a-zA-Z0-9._-]+$/.test(oldFilename)) {
      await fs.rm(path.join(directory, oldFilename), { force: true }).catch(() => {});
    }

    if (existing.session.status === "COMPLETED") {
      const rows = await db.attempt.findMany({ where: { sessionId: existing.sessionId } });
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
        where: { id: existing.sessionId },
        data: {
          overallBand: fcBand === null ? null : overall(fcBand, lrBand!, graBand!, prBand!),
          fcBand,
          lrBand,
          graBand,
          prBand,
        },
      });
    }

    return NextResponse.json({
      previousOverallBand,
      attempt: {
        ...updated,
        result: graded.result,
        gradingResult: graded.result,
        metrics: graded.metrics,
        azureAssessment: graded.azure || null,
      },
    });
  } catch (error) {
    await fs.rm(filePath, { force: true }).catch(() => {});
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save retried attempt." },
      { status: 500 }
    );
  }
}
