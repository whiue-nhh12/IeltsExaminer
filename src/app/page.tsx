import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  AudioWaveform,
  Award,
  BarChart3,
  Clock,
  Flame,
  Layers,
  Mic2,
  Target,
  Zap,
} from "lucide-react";
import { db } from "@/lib/prisma";
import { roundBand } from "@/lib/grading/schema";

export const dynamic = "force-dynamic";

function BandVuMeter({ band, target }: { band: number | null; target: number }) {
  const ratio = band !== null ? Math.max(0, Math.min(1, band / 9)) : 0;
  const arcLen = Math.PI * 76;
  const angleDeg = -90 + ratio * 180;

  return (
    <div className="relative mx-auto w-full max-w-[230px]">
      <svg viewBox="0 0 200 120" className="w-full overflow-visible">
        <defs>
          <linearGradient id="vuGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FF4D2D" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
        </defs>
        <path
          d="M 24 102 A 76 76 0 0 1 176 102"
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <path
          d="M 24 102 A 76 76 0 0 1 176 102"
          fill="none"
          stroke="url(#vuGrad)"
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={arcLen}
          strokeDashoffset={arcLen * (1 - ratio)}
        />
        {[0, 3, 6, 9].map((tick) => {
          const rad = Math.PI - (tick / 9) * Math.PI;
          const x = 100 + Math.cos(rad) * 92;
          const y = 102 - Math.sin(rad) * 92;
          return (
            <text
              key={tick}
              x={x}
              y={y}
              textAnchor="middle"
              fontSize="9"
              fontWeight="700"
              fill="#94a3b8"
              fontFamily="monospace"
            >
              {tick}.0
            </text>
          );
        })}
        <g transform={`translate(100,102) rotate(${angleDeg})`}>
          <line x1="0" y1="0" x2="0" y2="-56" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
          <circle cx="0" cy="0" r="6" fill="#FF4D2D" stroke="#ffffff" strokeWidth="2" />
        </g>
      </svg>

      <div className="-mt-3 text-center">
        <p className="font-mono text-4xl font-black tracking-tight tabular-nums text-white">
          {band !== null ? band.toFixed(1) : "—"}
        </p>
        <p className="mt-1 font-mono text-[10px] font-bold uppercase tracking-widest text-neutral-400">
          AVG BAND · GOAL {target.toFixed(1)}
        </p>
      </div>
    </div>
  );
}

export default async function Home() {
  const [recentSessions, completedSessions, user] = await Promise.all([
    db.testSession.findMany({
      orderBy: { createdAt: "desc" },
      take: 4,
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
        _count: { select: { attempts: true } },
      },
    }),
    db.testSession.findMany({
      where: { status: "COMPLETED", overallBand: { not: null } },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { overallBand: true, fcBand: true, lrBand: true, graBand: true, prBand: true },
    }),
    db.user.findUnique({ where: { email: "guest@local.test" }, select: { targetBand: true } }),
  ]);

  const targetBand = user?.targetBand ?? 7.0;
  const totalCompleted = completedSessions.length;
  const latestBand = completedSessions[0]?.overallBand ?? null;
  const bestBand = totalCompleted
    ? Math.max(...completedSessions.map((s) => Number(s.overallBand ?? 0)))
    : null;

  const avg = (key: "overallBand" | "fcBand" | "lrBand" | "graBand" | "prBand") => {
    const vals = completedSessions.map((s) => s[key]).filter((v): v is number => typeof v === "number");
    if (!vals.length) return null;
    return roundBand(vals.reduce((a, b) => a + b, 0) / vals.length);
  };

  const overallAvg = avg("overallBand");
  const criteriaAverages = [
    { label: "Fluency", code: "FC", value: avg("fcBand"), color: "bg-coral-500" },
    { label: "Lexical", code: "LR", value: avg("lrBand"), color: "bg-amber-400" },
    { label: "Grammar", code: "GRA", value: avg("graBand"), color: "bg-sky-400" },
    { label: "Pronunciation", code: "PR", value: avg("prBand"), color: "bg-mint-500" },
  ];

  return (
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6 sm:pt-12">
      <section className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border-2 border-obsidian bg-amber-300 px-3.5 py-1 text-xs font-black uppercase tracking-wider text-obsidian shadow-[2px_2px_0px_#111318]">
            <Zap size={13} fill="currentColor" />
            IELTS Speaking Lab · 3 Parts + IPA
          </div>

          <h1 className="mt-5 text-4xl font-black leading-[1.08] tracking-tight text-obsidian sm:text-5xl lg:text-[58px]">
            Nói chuẩn như{" "}
            <span className="inline-block -rotate-1 rounded-xl border-2 border-obsidian bg-coral-500 px-3 py-0.5 text-white shadow-[4px_4px_0px_#111318]">
              Band 8.0+
            </span>{" "}
            với phòng thu chấm điểm thật.
          </h1>

          <p className="mt-5 max-w-xl text-base font-medium leading-7 text-neutral-600 sm:text-lg">
            Thu âm trực tiếp WAV 16kHz, soi lỗi phát âm từng âm vị IPA, đo tốc độ nói WPM & khoảng ngắt nghỉ, và nhận bản viết lại Band 8.0+ giữ nguyên ý tưởng của bạn.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3.5">
            <Link
              href="/practice"
              className="btn-primary inline-flex items-center gap-2 rounded-2xl px-7 py-4 text-sm font-black"
            >
              <Mic2 size={19} strokeWidth={2.5} />
              BẮT ĐẦU THI THỬ
              <ArrowUpRight size={18} strokeWidth={2.5} />
            </Link>
            <Link
              href="/history"
              className="btn-ghost inline-flex items-center gap-2 rounded-2xl px-6 py-4 text-sm font-extrabold"
            >
              <BarChart3 size={18} strokeWidth={2.3} />
              Biểu đồ tiến độ
            </Link>
          </div>

          <div className="mt-7 flex flex-wrap gap-2.5 text-xs font-bold text-obsidian">
            <span className="inline-flex items-center gap-1.5 rounded-xl border-2 border-obsidian/15 bg-white px-3 py-1.5">
              <AudioWaveform size={14} className="text-coral-500" /> Chấm từng âm vị IPA
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border-2 border-obsidian/15 bg-white px-3 py-1.5">
              <Flame size={14} className="text-amber-500" /> Full 3 Part + Part 3 AI Follow-up
            </span>
          </div>
        </div>

        <aside className="bento-dark rounded-[28px] p-6 text-white sm:p-7">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-coral-500" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              <span className="h-2.5 w-2.5 rounded-full bg-mint-500" />
            </div>
            <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-neutral-400">
              BAND CONSOLE v2
            </span>
          </div>

          <div className="mt-5">
            <BandVuMeter band={overallAvg} target={targetBand} />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            {criteriaAverages.map((item) => {
              const pct = item.value !== null ? Math.min(100, (item.value / 9) * 100) : 0;
              return (
                <div key={item.code} className="rounded-2xl border border-white/10 bg-white/5 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-bold text-neutral-400">{item.code}</span>
                    <span className="font-mono text-base font-black tabular-nums text-white">
                      {item.value !== null ? item.value.toFixed(1) : "—"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-semibold text-neutral-300">{item.label}</p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className={`h-full rounded-full ${item.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </section>

      <section className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={<Award size={18} strokeWidth={2.4} />}
          bg="bg-coral-50 text-coral-600 border-coral-200"
          label="Band gần nhất"
          value={latestBand !== null ? latestBand.toFixed(1) : "—"}
          hint={totalCompleted ? "Bài hoàn tất mới nhất" : "Chưa có bài hoàn tất"}
        />
        <StatTile
          icon={<Target size={18} strokeWidth={2.4} />}
          bg="bg-amber-50 text-amber-700 border-amber-200"
          label="Kỷ lục cá nhân"
          value={bestBand !== null ? bestBand.toFixed(1) : "—"}
          hint={`Mục tiêu: Band ${targetBand.toFixed(1)}`}
        />
        <StatTile
          icon={<Layers size={18} strokeWidth={2.4} />}
          bg="bg-emerald-50 text-emerald-700 border-emerald-200"
          label="Phiên hoàn thành"
          value={String(totalCompleted)}
          hint="Lưu cục bộ trong SQLite"
        />
        <StatTile
          icon={<Mic2 size={18} strokeWidth={2.4} />}
          bg="bg-sky-50 text-sky-700 border-sky-200"
          label="Chuẩn chấm điểm"
          value="4 Tiêu chí"
          hint="FC · LR · GRA · PR (IPA)"
        />
      </section>

      <section className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.15fr]">
        <div className="bento-card rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black tracking-tight text-obsidian">Chọn nhanh chế độ thi</h2>
            <span className="font-mono text-xs font-bold uppercase text-neutral-400">QUICK LAUNCH</span>
          </div>

          <div className="mt-5 space-y-3.5">
            <Link
              href="/practice"
              className="group flex items-center justify-between gap-4 rounded-2xl border-2 border-obsidian bg-coral-50 p-5 shadow-[3px_3px_0px_#111318] hover:-translate-y-0.5 hover:bg-coral-100/70"
            >
              <div>
                <span className="inline-flex rounded-lg border border-obsidian bg-coral-500 px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-white">
                  RECOMMENDED
                </span>
                <p className="mt-2 text-lg font-black text-obsidian">Thi thử Full 3 Part</p>
                <p className="mt-1 text-xs font-medium leading-5 text-neutral-700">
                  4 câu Part 1 · 1 Cue Card Part 2 (1p chuẩn bị + 2p nói) · 3 câu Part 3 + hỏi xoáy AI
                </p>
              </div>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-obsidian bg-obsidian text-white group-hover:bg-coral-500">
                <ArrowRight size={19} strokeWidth={2.5} />
              </span>
            </Link>

            <Link
              href="/practice"
              className="group flex items-center justify-between gap-4 rounded-2xl border-2 border-obsidian bg-paper p-5 hover:-translate-y-0.5 hover:bg-white"
            >
              <div>
                <p className="text-lg font-black text-obsidian">Luyện lẻ tốc độ cao</p>
                <p className="mt-1 text-xs font-medium leading-5 text-neutral-600">
                  Chọn 1 câu Part 1, Part 2 hoặc Part 3 để chấm sâu ngữ pháp & phát âm trong 15 giây
                </p>
              </div>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-obsidian bg-white text-obsidian group-hover:bg-obsidian group-hover:text-white">
                <ArrowRight size={19} strokeWidth={2.5} />
              </span>
            </Link>
          </div>
        </div>

        <div className="bento-card rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black tracking-tight text-obsidian">Phiên thi gần đây</h2>
            <Link
              href="/history"
              className="rounded-xl border-2 border-obsidian bg-paper px-3 py-1 text-xs font-extrabold text-obsidian hover:bg-amber-200"
            >
              Xem tất cả →
            </Link>
          </div>

          {recentSessions.length ? (
            <div className="mt-4 space-y-2.5">
              {recentSessions.map((s) => (
                <Link
                  key={s.id}
                  href={s.status === "COMPLETED" ? `/results/${s.id}` : `/test/${s.id}`}
                  className="group flex items-center justify-between gap-3 rounded-2xl border-2 border-obsidian/15 bg-paper/60 px-4 py-3.5 hover:border-obsidian hover:bg-white"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-extrabold text-obsidian">
                        {s.mode === "FULL_TEST" ? "Full Test 3 Part" : "Luyện lẻ"}
                      </p>
                      <span
                        className={
                          "rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase " +
                          (s.status === "COMPLETED"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                            : "border-amber-300 bg-amber-50 text-amber-800")
                        }
                      >
                        {s.status === "COMPLETED" ? "Done" : "Live"}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-neutral-500">
                      <Clock size={12} />
                      {new Date(s.createdAt).toLocaleString("vi-VN")} · {s._count.attempts} câu
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="rounded-xl border-2 border-obsidian bg-white px-3 py-1 font-mono text-lg font-black tabular-nums text-obsidian">
                      {s.overallBand !== null ? s.overallBand.toFixed(1) : "—"}
                    </span>
                    <ArrowUpRight size={16} className="text-neutral-400 group-hover:text-coral-500" />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="mt-5 rounded-2xl border-2 border-dashed border-obsidian/25 bg-paper p-8 text-center">
              <p className="text-sm font-extrabold text-obsidian">Chưa có bản ghi nào trong phòng thu</p>
              <p className="mt-1 text-xs text-neutral-500">
                Bấm nút bên dưới để làm bài Speaking đầu tiên và kích hoạt đồng hồ Band!
              </p>
              <Link
                href="/practice"
                className="btn-primary mt-4 inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-extrabold"
              >
                Làm bài đầu tiên <ArrowUpRight size={14} />
              </Link>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function StatTile({
  icon,
  bg,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  bg: string;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="bento-soft rounded-2xl p-5 hover:-translate-y-0.5 hover:border-obsidian">
      <div className="flex items-center justify-between">
        <p className="text-xs font-extrabold uppercase tracking-wider text-neutral-500">{label}</p>
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl border ${bg}`}>{icon}</span>
      </div>
      <p className="mt-3 font-mono text-3xl font-black tabular-nums text-obsidian">{value}</p>
      <p className="mt-1 text-xs font-medium text-neutral-500">{hint}</p>
    </div>
  );
}
