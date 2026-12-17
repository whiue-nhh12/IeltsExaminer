"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, BookMarked, BookOpenCheck, Flame, History, Home, Mic2 } from "lucide-react";

const navItems = [
  { href: "/", label: "Studio", icon: Home },
  { href: "/practice", label: "Phòng thi", icon: Mic2 },
  { href: "/vocab", label: "Từ vựng", icon: BookMarked },
  { href: "/reading-vocab", label: "Reading C1-C2", icon: BookOpenCheck },
  { href: "/history", label: "Tiến độ", icon: History },
];

export default function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-50 border-b-2 border-obsidian/10 bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="group flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-obsidian bg-coral-500 text-white shadow-[3px_3px_0px_#111318] group-hover:-translate-y-0.5">
            <Mic2 size={19} strokeWidth={2.5} />
          </span>
          <div className="leading-none">
            <p className="text-base font-black tracking-tight text-obsidian">
              SPEAK<span className="text-coral-500">LAB</span>
            </p>
            <p className="mt-1 hidden font-mono text-[10px] font-bold uppercase tracking-widest text-neutral-500 sm:block">
              IELTS BAND ENGINE
            </p>
          </div>
        </Link>

        <nav
          className="hidden items-center gap-1.5 rounded-2xl border-2 border-obsidian bg-white p-1 shadow-[3px_3px_0px_#111318] md:flex"
          aria-label="Điều hướng chính"
        >
          {navItems.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname?.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={
                  "inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-extrabold " +
                  (active
                    ? "bg-obsidian text-white"
                    : "text-neutral-600 hover:bg-paper hover:text-obsidian")
                }
              >
                <Icon size={14} strokeWidth={2.4} />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/vocab"
            className="btn-ghost rounded-xl px-3 py-2 text-xs font-extrabold md:hidden"
          >
            Từ vựng
          </Link>
          <Link
            href="/reading-vocab"
            className="btn-ghost rounded-xl px-3 py-2 text-xs font-extrabold md:hidden"
          >
            Reading
          </Link>
          <Link
            href="/history"
            className="btn-ghost rounded-xl px-3 py-2 text-xs font-extrabold md:hidden"
          >
            Tiến độ
          </Link>
          <Link
            href="/practice"
            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold"
          >
            <Flame size={14} strokeWidth={2.5} />
            Vào thi ngay
            <ArrowUpRight size={14} strokeWidth={2.5} />
          </Link>
        </div>
      </div>
    </header>
  );
}
