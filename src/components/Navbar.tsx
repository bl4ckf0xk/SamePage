"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, BookOpen, LogIn, LogOut, Users } from "lucide-react";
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
    <header className="sticky top-0 z-40 border-b border-[#E8E1D7]/90 bg-[#FAF7F2]/92 backdrop-blur-md">
      <div className="mx-auto flex h-[56px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          className="group flex shrink-0 items-center gap-3 text-[#1A1917] transition-opacity hover:opacity-90"
        >
          <div className="flex items-center gap-2">
            <span className="font-serif text-[22px] font-medium tracking-[0.06em] uppercase">
              SAMEPAGE
            </span>
            <BookOpen
              className="h-4 w-4 text-[#57534E] transition-colors group-hover:text-[#D97706]"
              strokeWidth={1.7}
            />
          </div>
          <span className="hidden border-l border-[#D6CCC0] pl-3 font-mono text-[10px] uppercase tracking-[0.12em] text-[#8A8178] lg:inline">
            SPOILER-FREE BOOK CLUB PLATFORM
          </span>
        </Link>

        <nav className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <Link
            href="/"
            className={`inline-flex min-h-[36px] items-center rounded-full px-3 text-[12.5px] font-medium transition-colors ${
              isHome
                ? "border border-[#E8E1D7] bg-[#FFFDF9] font-semibold text-[#1A1917]"
                : "text-[#57534E] hover:bg-[#F4EFE6]/70 hover:text-[#1A1917]"
            }`}
          >
            Reading Room
          </Link>
          <Link
            href="/clubs"
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors ${
              isClubs
                ? "border border-[#E8E1D7] bg-[#FFFDF9] font-semibold text-[#1A1917]"
                : "text-[#57534E] hover:bg-[#F4EFE6]/70 hover:text-[#1A1917]"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Clubs</span>
          </Link>

          {user ? (
            <div className="ml-1 flex items-center gap-1.5">
              <span
                title={user.email ?? displayLabel}
                className="hidden max-w-[130px] truncate rounded-full border border-[#E8E1D7] bg-[#FFFDF9] px-2.5 py-1 text-xs font-medium text-[#1A1917] sm:inline-block"
              >
                {displayLabel}
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={signingOut}
                data-testid="nav-signout-btn"
                className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-[#E8E1D7] bg-[#FFFDF9] px-3 text-xs font-medium text-[#57534E] transition-colors hover:border-[#991B1B]/40 hover:text-[#991B1B] disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {signingOut ? "Signing out…" : "Sign Out"}
                </span>
              </button>
            </div>
          ) : (
            <div className="ml-0.5 flex items-center gap-1.5">
              <Link
                href="/login"
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors ${
                  isLogin
                    ? "border border-[#E8E1D7] bg-[#FFFDF9] font-semibold text-[#1A1917]"
                    : "text-[#57534E] hover:bg-[#F4EFE6]/70 hover:text-[#1A1917]"
                }`}
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </Link>
              <Link
                href="/clubs"
                className="hidden min-h-[34px] items-center gap-1.5 rounded-full bg-[#1A1917] px-3.5 text-[12px] font-medium text-[#FAF7F2] transition-colors hover:bg-[#D97706] md:inline-flex"
              >
                <span>Start a Club</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
