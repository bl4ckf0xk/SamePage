"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { getAmplifyBrowserClient } from "@/lib/amplify-browser";
import { fetchWithWakeup } from "@/lib/fetch-with-wakeup";

interface LoginClientProps {
  nextPath: string;
  initialMode?: "signin" | "signup";
}

function mapAuthError(
  code: string | undefined,
  status: number | undefined,
  fallbackMessage: string | undefined
): string {
  if (status === 0) {
    return "Cannot reach the authentication server. Please check your connection and try again.";
  }
  if (
    status === 503 ||
    code === "DATABASE_UNAVAILABLE" ||
    code === "DB_UNAVAILABLE"
  ) {
    return "Database is waking up from idle. Please retry in a few seconds.";
  }

  switch (code) {
    case "PASSWORD_TOO_SHORT":
      return "Password must be at least 8 characters long.";
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "An account with this email already exists. Try signing in instead.";
    case "INVALID_EMAIL_OR_PASSWORD":
      return "Incorrect email or password.";
    case "INVALID_EMAIL":
      return "Please enter a valid email address.";
    default:
      return fallbackMessage || "Authentication failed. Please try again.";
  }
}

export function LoginClient({
  nextPath,
  initialMode = "signin",
}: LoginClientProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function checkExistingSession() {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as {
          user?: { id: string } | null;
        };
        if (active && data.user) {
          router.replace(nextPath);
          return;
        }
      } catch {
        // Proceed to show login form
      } finally {
        if (active) setCheckingSession(false);
      }
    }
    void checkExistingSession();
    return () => {
      active = false;
    };
  }, [nextPath, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }
    if (mode === "signup") {
      if (!trimmedName) {
        setError("Please enter your display name.");
        return;
      }
      if (password.length < 8) {
        setError("Password must be at least 8 characters long.");
        return;
      }
    } else if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "signup") {
        const browserClient = getAmplifyBrowserClient();
        const { error: signUpError } = await browserClient.auth.signUp.email({
          email: trimmedEmail,
          password,
          name: trimmedName,
        });

        if (signUpError) {
          const errObj = signUpError as {
            code?: string;
            status?: number;
            message?: string;
          };
          setError(mapAuthError(errObj.code, errObj.status, errObj.message));
          return;
        }
      }

      // Bridge session cookie onto the Next.js origin so SSR & Route Handlers see it.
      const signInRes = await fetchWithWakeup("/api/auth/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });
      const signInData = (await signInRes.json().catch(() => ({}))) as {
        code?: string;
        error?: string;
      };

      if (!signInRes.ok) {
        setError(
          mapAuthError(signInData.code, signInRes.status, signInData.error)
        );
        return;
      }

      // Keep browser client session synchronized in cookie/token mode.
      try {
        await getAmplifyBrowserClient().auth.signIn.email({
          email: trimmedEmail,
          password,
        });
      } catch {
        // Non-fatal: SSR session cookie is already active
      }

      router.push(nextPath);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to complete authentication. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="text-center">
        <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#1C1917] text-[#FAF7F2] shadow-xs">
          <BookOpen className="h-5 w-5" />
        </span>
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#1C1917]">
          {mode === "signin" ? "Welcome back" : "Join SamePage"}
        </h1>
        <p className="mt-1.5 text-sm text-[#57534E]">
          {nextPath.startsWith("/club/")
            ? "Sign in to accept your club invite and unlock spoiler-free notes."
            : "Create or join private spoiler-free reading, show, and anime clubs."}
        </p>
      </div>

      <div className="rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9] p-5 shadow-xs sm:p-6">
        {/* Segmented tabs */}
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[#E7E0D6] bg-[#FAF7F2] p-1">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError(null);
            }}
            data-testid="tab-signin"
            className={`cursor-pointer rounded-lg py-2 text-xs font-semibold transition-colors ${
              mode === "signin"
                ? "bg-[#1C1917] text-[#FAF7F2] shadow-xs"
                : "text-[#57534E] hover:text-[#1C1917]"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            data-testid="tab-signup"
            className={`cursor-pointer rounded-lg py-2 text-xs font-semibold transition-colors ${
              mode === "signup"
                ? "bg-[#1C1917] text-[#FAF7F2] shadow-xs"
                : "text-[#57534E] hover:text-[#1C1917]"
            }`}
          >
            Create Account
          </button>
        </div>

        {checkingSession ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#57534E]">
            <Loader2 className="h-4 w-4 animate-spin text-[#D97706]" />
            <span>Checking session…</span>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="mb-1.5 block text-xs font-semibold text-[#1C1917]"
                >
                  Display Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Elena Rostova"
                  className="w-full rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#57534E]/60 focus:border-[#D97706] focus:bg-[#FFFDF9] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-semibold text-[#1C1917]"
              >
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#57534E]/60 focus:border-[#D97706] focus:bg-[#FFFDF9] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-xs font-semibold text-[#1C1917]"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                required
                minLength={mode === "signup" ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === "signup"
                    ? "At least 8 characters"
                    : "Enter your password"
                }
                className="w-full rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#57534E]/60 focus:border-[#D97706] focus:bg-[#FFFDF9] focus:outline-none"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[#B91C1C]/25 bg-[#FEE2E2] px-3 py-2.5 text-xs font-medium text-[#991B1B]"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              data-testid="auth-submit-btn"
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1C1917] px-4 py-2.5 text-sm font-semibold text-[#FAF7F2] shadow-xs transition-colors hover:bg-[#D97706] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    {mode === "signin" ? "Signing in…" : "Creating account…"}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {mode === "signin" ? "Sign In" : "Create Account"}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        )}

        <div className="mt-4 flex items-center justify-center gap-1.5 border-t border-[#E7E0D6]/80 pt-3.5 font-mono text-[11px] text-[#57534E]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
          <span>AWS Amplify Gen 3 Auth · PG17 RLS</span>
        </div>
      </div>

      <p className="text-center text-xs text-[#57534E]">
        Want to test without signing up?{" "}
        <Link
          href="/"
          className="font-semibold text-[#92400E] underline decoration-[#D97706]/50 underline-offset-2 hover:text-[#D97706]"
        >
          Try the Live Sandbox →
        </Link>
      </p>
    </div>
  );
}
