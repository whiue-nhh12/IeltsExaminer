"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, BarChart3, Clock, LoaderCircle, Mic2 } from "lucide-react";

type MetricKey = "overallBand" | "fcBand" | "lrBand" | "graBand" | "prBand";
type FilterMode = "ALL" | "FULL_TEST" | "PRACTICE_SINGLE";

const metricTabs: Array<{ key: MetricKey; label: string }> = [
  { key: "overallBand", label: "Overall" },
  { key: "fcBand", label: "FC" },
  { key: "lrBand", label: "LR" },
  { key: "graBand", label: "GRA" },
  { key: "prBand", label: "PR" },
];

function AreaTrendChart({ items, metric }: { items: any[]; metric: MetricKey }) {
  const width = 640;
  const height = 205;
  const padX = 36;
  const padY = 22;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;

  const coords = items.map((item, idx) => {
    const val = Math.max(0, Math.min(9, Number(item[metric] || 0)));
    const x = items.length === 1 ? width / 2 : padX + (idx / (items.length - 1)) * usableW;
    const y = padY + (1 - val / 9) * usableH;
    return { x, y, val, id: item.id, date: item.createdAt };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ");
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x} ${height - padY} L ${coords[0].x} ${height - padY} Z`
      : "";

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-5 h-52 w-full overflow-visible">
      <defs>
        <linearGradient id="coralAreaFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FF4D2D" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#FF4D2D" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {[3, 5, 7, 9].map((band) => {
        const y = padY + (1 - band / 9) * usableH;
        return (
          <g key={band}>
            <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="#e2e0d8" strokeDasharray="4 4" />
            <text x={8} y={y + 3.5} fontSize="10" fontWeight="700" fill="#737373" fontFamily="monospace">
              {band}.0
            </text>
          </g>
        );
      })}

      {areaPath && <path d={areaPath} fill="url(#coralAreaFill)" />}
      {coords.length > 1 && (
        <path d={linePath} fill="none" stroke="#FF4D2D" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      )}

      {coords.map((c, i) => (
        <g key={c.id}>
          <circle cx={c.x} cy={c.y} r="5.5" fill="#111318" stroke="#FF4D2D" strokeWidth="2.5" />
          <text
            x={c.x}
            y={c.y - 12}
            textAnchor="middle"
            fontSize="11"
            fontWeight="800"
            fill="#111318"
            fontFamily="monospace"
          >
            {c.val.toFixed(1)}
          </text>
          <text
            x={c.x}
            y={height - 4}
            textAnchor="middle"
            fontSize="10"
            fontWeight="700"
            fill="#737373"
            fontFamily="monospace"
          >
            #{i + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}

export default function History() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [metric, setMetric] = useState<MetricKey>("overallBand");
  const [filter, setFilter] = useState<FilterMode>("ALL");

  useEffect(() => {
    fetch("/api/sessions")
      .then((r) => r.json())
      .then((d) => setRows(d.sessions || []))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    if (filter === "ALL") return rows;
    return rows.filter((s) => s.mode === filter);
  }, [rows, filter]);

  const completed = useMemo(
    () =>
      filtered
        .filter((s) => s.status === "COMPLETED" && typeof s[metric] === "number")
        .slice()
        .reverse()
        .slice(-12),
    [filtered, metric]
  );

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-neutral-500 hover:text-obsidian"
      >
        <ArrowLeft size={15} /> Về Studio
      </Link>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-obsidian sm:text-4xl">
            Lịch sử & Xu hướng Band
          </h1>
          <p className="mt-1.5 text-sm font-medium text-neutral-600">
            Theo dõi sự tiến bộ qua từng phiên luyện Speaking.
          </p>
        </div>

        <div className="flex gap-1 rounded-2xl border-2 border-obsidian bg-white p-1 shadow-[3px_3px_0px_#111318]">
          {(
            [
              ["ALL", "Tất cả"],
              ["FULL_TEST", "Full Test"],
              ["PRACTICE_SINGLE", "Luyện lẻ"],
            ] as [FilterMode, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={
                "rounded-xl px-3.5 py-1.5 text-xs font-black " +
                (filter === key ? "bg-obsidian text-white" : "text-neutral-600 hover:text-obsidian")
              }
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <section className="bento-card mt-7 rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-black text-obsidian">
            <BarChart3 size={18} className="text-coral-500" /> Biểu đồ xu hướng Band
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {metricTabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setMetric(tab.key)}
                className={
                  "rounded-xl border-2 px-3 py-1 font-mono text-xs font-black " +
                  (metric === tab.key
                    ? "border-obsidian bg-coral-500 text-white"
                    : "border-obsidian/15 bg-paper text-neutral-600 hover:border-obsidian hover:text-obsidian")
                }
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="flex h-52 items-center justify-center">
            <LoaderCircle className="animate-spin text-coral-500" />
          </div>
        ) : completed.length ? (
          <AreaTrendChart items={completed} metric={metric} />
        ) : (
          <div className="mt-6 rounded-2xl border-2 border-dashed border-obsidian/20 bg-paper p-8 text-center">
            <p className="text-sm font-bold text-neutral-600">
              Hoàn thành ít nhất 1 bài luyện để biểu đồ xu hướng hiển thị.
            </p>
          </div>
        )}
      </section>

      <div className="mt-6 space-y-3">
        {filtered.map((s: any) => {
          const attemptCount = s._count?.attempts ?? s.attempts?.length ?? 0;
          return (
            <Link
              key={s.id}
              href={s.status === "COMPLETED" ? `/results/${s.id}` : `/test/${s.id}`}
              className="bento-soft group flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 hover:-translate-y-0.5 hover:border-obsidian"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-base font-black text-obsidian group-hover:text-coral-600">
                    {s.mode === "FULL_TEST" ? "Full Test 3 Part" : "Luyện lẻ"}
                  </b>
                  <span
                    className={
                      "rounded-md border px-2 py-0.5 font-mono text-[10px] font-black uppercase " +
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
                  {new Date(s.createdAt).toLocaleString("vi-VN")} · {attemptCount} câu
                </p>

                {s.status === "COMPLETED" && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 font-mono text-[11px]">
                    {[
                      ["FC", s.fcBand],
                      ["LR", s.lrBand],
                      ["GRA", s.graBand],
                      ["PR", s.prBand],
                    ].map(([code, val]) => (
                      <span
                        key={String(code)}
                        className="rounded-lg border border-obsidian/15 bg-paper px-2 py-0.5 font-bold text-obsidian"
                      >
                        {code} {typeof val === "number" ? val.toFixed(1) : "—"}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="rounded-xl border-2 border-obsidian bg-paper px-3.5 py-1.5 font-mono text-2xl font-black tabular-nums text-obsidian">
                  {typeof s.overallBand === "number" ? s.overallBand.toFixed(1) : "—"}
                </span>
                <ArrowUpRight size={17} className="text-neutral-400 group-hover:text-coral-500" />
              </div>
            </Link>
          );
        })}

        {!loading && filtered.length === 0 && (
          <div className="bento-card rounded-3xl p-10 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-obsidian bg-amber-300 text-obsidian">
              <Mic2 size={22} strokeWidth={2.5} />
            </div>
            <p className="mt-3 text-sm font-black text-obsidian">Chưa có phiên luyện nào trong mục này</p>
            <Link href="/practice" className="btn-primary mt-4 inline-block rounded-xl px-6 py-2.5 text-sm font-black">
              Bắt đầu luyện ngay
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
