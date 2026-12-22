"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, ArrowRight, ShieldCheck, Users } from "lucide-react";

export function Navbar() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const isClubs = pathname?.startsWith("/clubs") || pathname?.startsWith("/club/");

  return (
    <header className="sticky top-0 z-40 border-b border-[#E7E0D6] bg-[#FAF7F2]/92 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="group flex items-center gap-2.5 text-[#1C1917] transition-opacity hover:opacity-90"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1C1917] text-[#FAF7F2] shadow-xs transition-colors group-hover:bg-[#D97706]">
              <BookOpen className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <span className="font-serif text-xl font-semibold tracking-tight">
              SamePage
            </span>
          </Link>
          <span className="hidden items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-[#FFFDF9] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#57534E] md:inline-flex">
            <ShieldCheck className="h-3 w-3 text-[#059669]" />
            PostgreSQL 17 RLS
          </span>
        </div>

        <nav className="flex items-center gap-1.5 sm:gap-2.5">
          <Link
            href="/"
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              isHome
                ? "bg-[#E7E0D6]/70 text-[#1C1917]"
                : "text-[#57534E] hover:bg-[#E7E0D6]/40 hover:text-[#1C1917]"
            }`}
          >
            Live Sandbox
          </Link>
          <Link
            href="/clubs"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              isClubs
                ? "bg-[#E7E0D6]/70 text-[#1C1917]"
                : "text-[#57534E] hover:bg-[#E7E0D6]/40 hover:text-[#1C1917]"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>My Clubs</span>
          </Link>
          <Link
            href="/clubs"
            className="hidden items-center gap-1.5 rounded-lg bg-[#1C1917] px-3.5 py-1.5 text-sm font-medium text-[#FAF7F2] shadow-xs transition-colors hover:bg-[#D97706] sm:inline-flex"
          >
            <span>Start a Club</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </nav>
      </div>
    </header>
  );
}
