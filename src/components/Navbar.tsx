"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  LogIn,
  LogOut,
  ShieldCheck,
  Users,
} from "lucide-react";
import { getAmplifyBrowserClient } from "@/lib/amplify-browser";

interface NavUser {
  id: string;
  email: string | null;
  name: string | null;
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<NavUser | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const isHome = pathname === "/";
  const isClubs =
    pathname?.startsWith("/clubs") || pathname?.startsWith("/club/");
  const isLogin = pathname === "/login";

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadUser() {
      try {
        const res = await fetch("/api/auth/me", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as {
          user?: NavUser | null;
        };
        if (active) {
          setUser(data.user ?? null);
        }
      } catch {
        // Ignore aborted or transient fetch errors in navbar
      }
    }

    void loadUser();
    return () => {
      active = false;
      controller.abort();
    };
  }, [pathname]);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/sign-out", { method: "POST" });
      try {
        await getAmplifyBrowserClient().auth.signOut();
      } catch {
        // Best-effort browser client sign-out
      }
      setUser(null);
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const displayLabel = user?.name?.trim()
    ? user.name.trim()
    : user?.email
      ? user.email.split("@")[0]
      : "Reader";

  return (
    <header className="sticky top-0 z-40 border-b border-[#E7E0D6] bg-[#FAF7F2]/92 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="group flex shrink-0 items-center gap-2 text-[#1C1917] transition-opacity hover:opacity-90"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1C1917] text-[#FAF7F2] shadow-xs transition-colors group-hover:bg-[#D97706]">
              <BookOpen className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <span className="font-serif text-lg font-semibold tracking-tight sm:text-xl">
              SamePage
            </span>
          </Link>
          <span className="hidden items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-[#FFFDF9] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#57534E] lg:inline-flex">
            <ShieldCheck className="h-3 w-3 text-[#059669]" />
            PostgreSQL 17 RLS
          </span>
        </div>

        <nav className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link
            href="/"
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm ${
              isHome
                ? "bg-[#E7E0D6]/70 text-[#1C1917]"
                : "text-[#57534E] hover:bg-[#E7E0D6]/40 hover:text-[#1C1917]"
            }`}
          >
            Sandbox
          </Link>
          <Link
            href="/clubs"
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:gap-1.5 sm:px-3 sm:text-sm ${
              isClubs
                ? "bg-[#E7E0D6]/70 text-[#1C1917]"
                : "text-[#57534E] hover:bg-[#E7E0D6]/40 hover:text-[#1C1917]"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Clubs</span>
          </Link>

          {user ? (
            <div className="flex items-center gap-1.5">
              <span
                title={user.email ?? displayLabel}
                className="hidden max-w-[130px] truncate rounded-full border border-[#E7E0D6] bg-[#FFFDF9] px-2.5 py-1 text-xs font-semibold text-[#1C1917] sm:inline-block"
              >
                {displayLabel}
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={signingOut}
                data-testid="nav-signout-btn"
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E7E0D6] bg-[#FFFDF9] px-2.5 py-1.5 text-xs font-semibold text-[#57534E] transition-colors hover:border-[#B91C1C]/40 hover:text-[#B91C1C] disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {signingOut ? "Signing out…" : "Sign Out"}
                </span>
              </button>
            </div>
          ) : (
            <>
              <Link
                href="/login"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3 sm:text-sm ${
                  isLogin
                    ? "bg-[#E7E0D6]/70 text-[#1C1917]"
                    : "border border-[#E7E0D6] bg-[#FFFDF9] text-[#1C1917] hover:border-[#D97706]"
                }`}
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </Link>
              <Link
                href="/clubs"
                className="hidden items-center gap-1.5 rounded-lg bg-[#1C1917] px-3.5 py-1.5 text-sm font-medium text-[#FAF7F2] shadow-xs transition-colors hover:bg-[#D97706] md:inline-flex"
              >
                <span>Start a Club</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
