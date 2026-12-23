"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import type {
  CheckpointPassMode,
  ClubFeedResponse,
  ReactionItem,
  ReactionKind,
  TheoryVerdict,
} from "@/lib/validation";
import { FinaleCardModal } from "@/components/FinaleCardModal";
import {
  ProgressSlider,
  type ResolveCheckpointOutcome,
  type ResolveCheckpointPayload,
} from "@/components/ProgressSlider";
import { ReactionCard } from "@/components/ReactionCard";
import { ReactionComposer } from "@/components/ReactionComposer";
import { RlsProofDrawer } from "@/components/RlsProofDrawer";
import { fetchWithWakeup } from "@/lib/fetch-with-wakeup";

const AVATAR_COLORS = [
  "#2563EB",
  "#D97706",
  "#059669",
  "#B91C1C",
  "#7C3AED",
  "#0F766E",
] as const;

interface ClubRoomClientProps {
  code: string;
}

export function ClubRoomClient({ code }: ClubRoomClientProps) {
  const [feed, setFeed] = useState<ClubFeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [wakingMessage, setWakingMessage] = useState<string | null>(null);
  const [status, setStatus] = useState<
    "ok" | "unauthenticated" | "not_member" | "error"
  >("ok");
  const [error, setError] = useState<string | null>(null);

  // Join prompt state (when signed in, but not yet a member)
  const [joinName, setJoinName] = useState("");
  const [joinColor, setJoinColor] = useState<string>("#2563EB");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Room interaction state
  const [isUpdatingProgress, setIsUpdatingProgress] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [isSavingCheckpoint, setIsSavingCheckpoint] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [updatingVerdictId, setUpdatingVerdictId] = useState<string | null>(
    null
  );
  const [newlyUnlockedIds, setNewlyUnlockedIds] = useState<string[]>([]);
  const [unlockBanner, setUnlockBanner] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showFinaleModal, setShowFinaleModal] = useState(false);

  const fetchFeedData = useCallback(
    async (onWakingUp?: (attempt: number, max: number) => void) => {
      const [feedRes, meRes] = await Promise.all([
        fetchWithWakeup(`/api/clubs/${encodeURIComponent(code)}/feed`, {
          cache: "no-store",
          onWakingUp,
        }),
        fetchWithWakeup("/api/auth/me", { cache: "no-store", onWakingUp }),
      ]);

      let suggestedName = "";
      if (meRes.ok) {
        const meData = (await meRes.json().catch(() => ({}))) as {
          user?: { name?: string | null; email?: string | null } | null;
        };
        suggestedName =
          meData.user?.name?.trim() || meData.user?.email?.split("@")[0] || "";
      }

      if (feedRes.status === 401) {
        return {
          status: "unauthenticated" as const,
          suggestedName,
          feed: null,
          error: null,
        };
      }

      if (feedRes.status === 403 || feedRes.status === 404) {
        return {
          status: "not_member" as const,
          suggestedName,
          feed: null,
          error: null,
        };
      }

      const data = (await feedRes.json().catch(() => ({}))) as ClubFeedResponse & {
        error?: string;
      };

      if (!feedRes.ok) {
        return {
          status: "error" as const,
          suggestedName,
          feed: null,
          error: data.error || "Unable to load club feed.",
        };
      }

      return { status: "ok" as const, suggestedName, feed: data, error: null };
    },
    [code]
  );

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchFeedData((attempt, max) =>
        setWakingMessage(
          `Waking up the Free Tier PostgreSQL 17 database from idle… retrying automatically (${attempt}/${max})`
        )
      );
      setWakingMessage(null);
      if (result.suggestedName) {
        setJoinName((prev) => prev || result.suggestedName);
      }
      setStatus(result.status);
      setFeed(result.feed);
      setError(result.error);
    } catch (err) {
      setStatus("error");
      setError(
        err instanceof Error ? err.message : "Unable to load club feed."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchFeedData]);

  useEffect(() => {
    let active = true;
    fetchFeedData()
      .then((result) => {
        if (!active) return;
        if (result.suggestedName) {
          setJoinName((prev) => prev || result.suggestedName);
        }
        setStatus(result.status);
        setFeed(result.feed);
        setError(result.error);
      })
      .catch((err) => {
        if (!active) return;
        setStatus("error");
        setError(
          err instanceof Error ? err.message : "Unable to load club feed."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchFeedData]);

  const applyFeedUnlockTransition = (
    nextFeed: ClubFeedResponse,
    unlocked: string[],
    prefixNote?: string
  ) => {
    setFeed(nextFeed);
    if (unlocked.length > 0) {
      setNewlyUnlockedIds(unlocked);
      const unitLabel = nextFeed.club.unitLabel;
      const unlockedUnits = Array.from(
        new Set(
          nextFeed.unlockedReactions
            .filter((r) => unlocked.includes(r.id))
            .map((r) => r.progressUnit)
        )
      ).sort((a, b) => a - b);
      const label =
        unlockedUnits.length === 1
          ? `${unitLabel} ${unlockedUnits[0]}`
          : `${unitLabel}s ${unlockedUnits[0]}–${
              unlockedUnits[unlockedUnits.length - 1]
            }`;
      setUnlockBanner(
        `${prefixNote ? `${prefixNote} ` : "Time-capsule unlocked! "}PostgreSQL released ${
          unlocked.length
        } ${unlocked.length === 1 ? "note" : "notes"} from ${label}.`
      );
    } else if (prefixNote) {
      setNewlyUnlockedIds([]);
      setUnlockBanner(prefixNote);
    } else {
      setNewlyUnlockedIds([]);
      setUnlockBanner(null);
    }
  };

  const handleJoinFromInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joining) return;
    setJoinError(null);

    const trimmedName = joinName.trim();
    if (!trimmedName) {
      setJoinError("Please enter your display name to join.");
      return;
    }

    setJoining(true);
    try {
      const res = await fetchWithWakeup("/api/clubs/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inviteCode: code,
          displayName: trimmedName,
          avatarColor: joinColor,
        }),
        onWakingUp: (attempt, max) =>
          setWakingMessage(
            `Waking up the Free Tier PostgreSQL 17 database from idle… retrying (${attempt}/${max})`
          ),
      });
      setWakingMessage(null);
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setJoinError(
          data.error || "Invalid invite code. Double-check and try again."
        );
        return;
      }
      await loadFeed();
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : "Network error while joining."
      );
    } finally {
      setJoining(false);
    }
  };

  const handleCopyInviteLink = async () => {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/club/${code}`
        : code;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleCommitProgress = async (nextProgress: number) => {
    setIsUpdatingProgress(true);
    setError(null);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${encodeURIComponent(code)}/progress`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ currentProgress: nextProgress }),
          onWakingUp: (attempt, max) =>
            setWakingMessage(
              `Waking up the Free Tier PostgreSQL 17 database from idle… retrying (${attempt}/${max})`
            ),
        }
      );
      setWakingMessage(null);
      const data = (await res.json().catch(() => ({}))) as {
        feed?: ClubFeedResponse;
        newlyUnlockedIds?: string[];
        error?: string;
      };
      if (!res.ok || !data.feed) {
        throw new Error(data.error || "Failed to update progress.");
      }

      applyFeedUnlockTransition(data.feed, data.newlyUnlockedIds ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update progress."
      );
    } finally {
      setIsUpdatingProgress(false);
    }
  };

  const handleResolveCheckpoint = async (
    payload: ResolveCheckpointPayload
  ): Promise<ResolveCheckpointOutcome> => {
    setError(null);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${encodeURIComponent(code)}/checkpoints`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          onWakingUp: (attempt, max) =>
            setWakingMessage(
              `Waking up the Free Tier PostgreSQL 17 database from idle… retrying (${attempt}/${max})`
            ),
        }
      );
      setWakingMessage(null);
      const data = (await res.json().catch(() => ({}))) as {
        passed?: boolean;
        reason?: string;
        passMode?: CheckpointPassMode;
        feed?: ClubFeedResponse;
        newlyUnlockedIds?: string[];
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || "Could not verify chapter checkpoint.");
        return { passed: false, reason: "ERROR" };
      }

      if (!data.passed || !data.feed) {
        return { passed: false, reason: data.reason ?? "WRONG_ANSWER" };
      }

      const unitLabel = data.feed.club.unitLabel;
      const prefix =
        data.passMode === "BROKEN_SEAL"
          ? `Seal broken on ${unitLabel} ${payload.checkpointUnit} (marked on roster).`
          : `Proof-of-Read verified for ${unitLabel} ${payload.checkpointUnit}!`;
      applyFeedUnlockTransition(
        data.feed,
        data.newlyUnlockedIds ?? [],
        prefix
      );
      return { passed: true };
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error while verifying."
      );
      return { passed: false, reason: "NETWORK_ERROR" };
    }
  };

  const handleSaveCheckpoint = async (payload: {
    progressUnit: number;
    question: string;
    answers: string[];
    hint: string | null;
  }): Promise<boolean> => {
    setIsSavingCheckpoint(true);
    setPostError(null);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${encodeURIComponent(code)}/checkpoints`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          onWakingUp: (attempt, max) =>
            setWakingMessage(
              `Waking up the Free Tier PostgreSQL 17 database from idle… retrying (${attempt}/${max})`
            ),
        }
      );
      setWakingMessage(null);
      const data = (await res.json().catch(() => ({}))) as {
        feed?: ClubFeedResponse;
        error?: string;
      };
      if (!res.ok || !data.feed) {
        setPostError(data.error || "Could not save chapter checkpoint.");
        return false;
      }
      setFeed(data.feed);
      return true;
    } catch (err) {
      setPostError(
        err instanceof Error ? err.message : "Network error saving seal."
      );
      return false;
    } finally {
      setIsSavingCheckpoint(false);
    }
  };

  const handleDeleteCheckpoint = async (
    progressUnit: number
  ): Promise<boolean> => {
    setIsSavingCheckpoint(true);
    setPostError(null);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${encodeURIComponent(code)}/checkpoints`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ progressUnit }),
          onWakingUp: (attempt, max) =>
            setWakingMessage(
              `Waking up the Free Tier PostgreSQL 17 database from idle… retrying (${attempt}/${max})`
            ),
        }
      );
      setWakingMessage(null);
      const data = (await res.json().catch(() => ({}))) as {
        feed?: ClubFeedResponse;
        error?: string;
      };
      if (!res.ok || !data.feed) {
        setPostError(data.error || "Could not remove chapter checkpoint.");
        return false;
      }
      setFeed(data.feed);
      return true;
    } catch (err) {
      setPostError(
        err instanceof Error ? err.message : "Network error removing seal."
      );
      return false;
    } finally {
      setIsSavingCheckpoint(false);
    }
  };

  const handlePostReaction = async (payload: {
    progressUnit: number;
    kind: ReactionKind;
    body: string;
  }): Promise<boolean> => {
    setIsPosting(true);
    setPostError(null);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${encodeURIComponent(code)}/reactions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          onWakingUp: (attempt, max) =>
            setWakingMessage(
              `Waking up the Free Tier PostgreSQL 17 database from idle… retrying (${attempt}/${max})`
            ),
        }
      );
      setWakingMessage(null);
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPostError(data.error || "Could not post note.");
        return false;
      }
      await loadFeed();
      return true;
    } catch (err) {
      setPostError(
        err instanceof Error ? err.message : "Network error while posting."
      );
      return false;
    } finally {
      setIsPosting(false);
    }
  };

  const handleToggleVerdict = async (
    reactionId: string,
    nextVerdict: TheoryVerdict
  ) => {
    setUpdatingVerdictId(reactionId);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${encodeURIComponent(code)}/reactions`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reactionId, verdict: nextVerdict }),
          onWakingUp: (attempt, max) =>
            setWakingMessage(
              `Waking up the Free Tier PostgreSQL 17 database from idle… retrying (${attempt}/${max})`
            ),
        }
      );
      setWakingMessage(null);
      if (res.ok) {
        await loadFeed();
      }
    } finally {
      setUpdatingVerdictId(null);
    }
  };

  const memberColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of feed?.members ?? []) {
      map.set(m.userId, m.avatarColor);
    }
    return map;
  }, [feed]);

  const checkpointByUnit = useMemo(() => {
    const map = new Map<number, string>();
    for (const cp of feed?.checkpoints ?? []) {
      map.set(cp.progressUnit, cp.createdByName);
    }
    return map;
  }, [feed]);

  // Summarize each member's broken seals vs verified passes for the Reader Roster
  const memberSealBadges = useMemo(() => {
    const brokenMap = new Map<string, number[]>();
    const verifiedMap = new Map<string, number[]>();
    for (const p of feed?.checkpointPasses ?? []) {
      if (p.passMode === "BROKEN_SEAL") {
        const arr = brokenMap.get(p.userId) ?? [];
        arr.push(p.progressUnit);
        brokenMap.set(p.userId, arr);
      } else if (p.passMode === "VERIFIED") {
        const arr = verifiedMap.get(p.userId) ?? [];
        arr.push(p.progressUnit);
        verifiedMap.set(p.userId, arr);
      }
    }
    return { brokenMap, verifiedMap };
  }, [feed]);

  const newlyUnlockedSet = useMemo(
    () => new Set(newlyUnlockedIds),
    [newlyUnlockedIds]
  );

  // Group unlocked reactions by progressUnit, descending
  const groupedReactions = useMemo(() => {
    if (!feed) return [];
    const groups = new Map<number, ReactionItem[]>();
    for (const item of feed.unlockedReactions) {
      const list = groups.get(item.progressUnit) ?? [];
      list.push(item);
      groups.set(item.progressUnit, list);
    }
    return Array.from(groups.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([unit, items]) => ({
        unit,
        items: [...items].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        ),
      }));
  }, [feed]);

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
        {wakingMessage && (
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-[#D97706]/35 bg-[#FEF3C7] px-4 py-3 text-sm text-[#92400E]">
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-[#D97706]" />
            <span>{wakingMessage}</span>
          </div>
        )}
        <div className="mb-4 h-28 animate-pulse rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9]" />
        <div className="mb-4 h-32 animate-pulse rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9]" />
        <div className="h-44 animate-pulse rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9]" />
      </main>
    );
  }

  if (status === "unauthenticated") {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9] p-6 text-center shadow-xs sm:p-8">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#92400E]">
            <KeyRound className="h-6 w-6" />
          </span>
          <h1 className="font-serif text-2xl font-semibold text-[#1C1917]">
            Sign in to open club{" "}
            <span className="font-mono text-[#D97706]">{code}</span>
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            You&apos;ve been invited to a private spoiler-free club on SamePage.
            Sign in or create a free account to join and protect your progress.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
            <Link
              href={`/login?next=${encodeURIComponent(`/club/${code}`)}`}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-sm font-semibold text-[#FAF7F2] transition-colors hover:bg-[#D97706]"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign In / Join</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF7F2] px-5 py-2.5 text-sm font-semibold text-[#1C1917] hover:border-[#D97706]"
            >
              <span>Try Sandbox</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (status === "not_member") {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9] p-6 shadow-xs sm:p-8">
          <div className="text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#92400E]">
              <BookOpen className="h-6 w-6" />
            </span>
            <h1 className="font-serif text-2xl font-semibold text-[#1C1917]">
              You&apos;ve been invited to join{" "}
              <span className="font-mono text-[#D97706]">{code}</span>
            </h1>
            <p className="mt-1.5 text-sm text-[#57534E]">
              Enter your display name to join at Chapter/Episode 1. PostgreSQL
              will lock every future note until you catch up.
            </p>
          </div>

          <form
            onSubmit={(e) => void handleJoinFromInvite(e)}
            className="mt-6 space-y-4"
          >
            <div>
              <label
                htmlFor="invite-display-name"
                className="mb-1.5 block text-xs font-semibold text-[#1C1917]"
              >
                Your Display Name
              </label>
              <input
                id="invite-display-name"
                type="text"
                required
                maxLength={60}
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                placeholder="e.g. Jordan"
                className="w-full rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#D97706] focus:bg-[#FFFDF9] focus:outline-none"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                Avatar Color
              </span>
              <div className="flex flex-wrap gap-2">
                {AVATAR_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setJoinColor(hex)}
                    className={`h-8 w-8 cursor-pointer rounded-full border-2 transition-transform hover:scale-105 ${
                      joinColor === hex
                        ? "border-[#1C1917] ring-2 ring-[#FEF3C7]"
                        : "border-transparent"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {joinError && (
              <p className="rounded-lg bg-[#FEE2E2] px-3 py-2 text-xs font-medium text-[#991B1B]">
                {joinError}
              </p>
            )}

            <button
              type="submit"
              disabled={joining}
              data-testid="invite-join-btn"
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1C1917] px-4 py-2.5 text-sm font-semibold text-[#FAF7F2] transition-colors hover:bg-[#D97706] disabled:opacity-60"
            >
              {joining ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              <span>{joining ? "Joining…" : "Join Club at Chapter 1"}</span>
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-[#57534E]">
            <Link
              href="/clubs"
              className="font-semibold text-[#92400E] hover:underline"
            >
              ← Back to My Clubs
            </Link>
          </p>
        </div>
      </main>
    );
  }

  if (status === "error" || !feed) {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-[#B91C1C]/30 bg-[#FEE2E2] p-6 text-center text-[#991B1B]">
          <AlertTriangle className="mx-auto mb-2 h-6 w-6" />
          <p className="text-sm font-medium">
            {error || "Unable to load club."}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => void loadFeed()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#991B1B] px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
            <Link
              href="/clubs"
              className="inline-flex items-center rounded-lg border border-[#991B1B]/30 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#991B1B]"
            >
              My Clubs
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const {
    club,
    membership,
    members,
    lockedVaults,
    checkpoints,
    checkpointPasses,
    rlsProof,
  } = feed;
  const shortUnit =
    club.unitLabel === "Chapter"
      ? "Ch."
      : club.unitLabel === "Episode"
        ? "Ep."
        : club.unitLabel;
  const withheldCount = rlsProof.lockedRowsWithheldByPostgres;

  return (
    <div className="flex flex-1 flex-col pb-20">
      <main className="mx-auto w-full max-w-4xl flex-1 space-y-5 px-4 py-5 sm:px-6 sm:py-6">
        {/* Back link */}
        <div>
          <Link
            href="/clubs"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] transition-colors hover:text-[#1C1917]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to My Clubs</span>
          </Link>
        </div>

        {/* Club Header Card */}
        <section className="overflow-hidden rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9] shadow-xs">
          <div
            className="h-2 w-full"
            style={{ backgroundColor: club.coverAccent }}
          />
          <div className="p-4 sm:p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-[#E7E0D6] bg-[#FAF7F2] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-[#57534E]">
                    {club.mediaType}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#059669]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    RLS Enforced
                  </span>
                  {checkpoints.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#FFEDD5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#9A3412]">
                      <KeyRound className="h-3 w-3" />
                      {checkpoints.length}{" "}
                      {checkpoints.length === 1
                        ? "Proof Seal"
                        : "Proof Seals"}
                    </span>
                  )}
                </div>
                <h1 className="font-serif text-2xl font-semibold tracking-tight text-[#1C1917] sm:text-3xl">
                  {club.title}
                </h1>
                <p className="mt-0.5 text-sm text-[#57534E]">
                  {club.authorOrCreator ? `by ${club.authorOrCreator} · ` : ""}
                  {club.totalUnits} {club.unitLabel}s · Invite Code:{" "}
                  <strong className="font-mono text-[#1C1917]">
                    {club.inviteCode}
                  </strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyInviteLink()}
                  data-testid="copy-invite-link-btn"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E7E0D6] bg-[#FAF7F2] px-3 py-2 text-xs font-semibold text-[#1C1917] transition-colors hover:border-[#D97706] hover:bg-[#FEF3C7]/60"
                >
                  {copiedInvite ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#059669]" />
                      <span>Copied Link!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Invite Link</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowFinaleModal(true)}
                  data-testid="club-finale-modal-btn"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D97706]/40 bg-[#FEF3C7] px-3 py-2 text-xs font-semibold text-[#92400E] transition-colors hover:border-[#D97706] hover:bg-[#FDE68A]"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Finale Recap Card</span>
                </button>
              </div>
            </div>

            {/* Member Progress & Accountability Roster Strip */}
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E7E0D6]/80 pt-3.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                Readers ({members.length}):
              </span>
              {members.map((m) => {
                const initials = m.displayName
                  .split(" ")
                  .map((p) => p[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();
                const isMe = m.id === membership.id;
                const brokenUnits =
                  memberSealBadges.brokenMap.get(m.userId) ?? [];
                const verifiedUnits =
                  memberSealBadges.verifiedMap.get(m.userId) ?? [];
                const latestBroken =
                  brokenUnits.length > 0
                    ? brokenUnits[brokenUnits.length - 1]
                    : null;
                const latestVerified =
                  verifiedUnits.length > 0
                    ? verifiedUnits[verifiedUnits.length - 1]
                    : null;

                return (
                  <span
                    key={m.id}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs ${
                      isMe
                        ? "border-[#1C1917]/30 bg-[#FAF7F2] font-semibold text-[#1C1917]"
                        : "border-[#E7E0D6] bg-[#FFFDF9] text-[#57534E]"
                    }`}
                  >
                    <span
                      className="flex h-5 w-5 items-center justify-center rounded-full font-mono text-[9px] font-bold text-white"
                      style={{ backgroundColor: m.avatarColor }}
                    >
                      {initials}
                    </span>
                    <span>{m.displayName}</span>
                    <span className="font-mono text-[11px] text-[#92400E]">
                      {shortUnit} {m.currentProgress}
                    </span>
                    {latestBroken !== null ? (
                      <span
                        title={`${m.displayName} broke the Proof-of-Read seal on ${club.unitLabel} ${brokenUnits.join(", ")}`}
                        data-testid={`roster-broke-seal-${m.userId}`}
                        className="inline-flex items-center gap-0.5 rounded-full bg-[#FFEDD5] px-1.5 py-0.2 font-mono text-[10px] font-semibold text-[#9A3412]"
                      >
                        <Eye className="h-2.5 w-2.5" />
                        Broke Seal ({shortUnit} {latestBroken})
                      </span>
                    ) : latestVerified !== null ? (
                      <span
                        title={`${m.displayName} verified Proof-of-Read up to ${club.unitLabel} ${latestVerified}`}
                        data-testid={`roster-verified-seal-${m.userId}`}
                        className="inline-flex items-center gap-0.5 rounded-full bg-[#D1FAE5] px-1.5 py-0.2 font-mono text-[10px] font-semibold text-[#065F46]"
                      >
                        <CheckCircle2 className="h-2.5 w-2.5 text-[#059669]" />
                        Verified
                      </span>
                    ) : null}
                  </span>
                );
              })}
            </div>
          </div>
        </section>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-[#B91C1C]/30 bg-[#FEE2E2] px-4 py-2.5 text-xs font-medium text-[#991B1B]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Personal Progress Slider + Bookmark Rail + Wax-Seal Gate */}
        <ProgressSlider
          currentProgress={membership.currentProgress}
          totalUnits={club.totalUnits}
          unitLabel={club.unitLabel}
          lockedVaults={lockedVaults}
          checkpoints={checkpoints}
          checkpointPasses={checkpointPasses}
          members={members}
          actingUserId={membership.userId}
          accentColor={club.coverAccent}
          isUpdating={isUpdatingProgress}
          onCommitProgress={(next) => void handleCommitProgress(next)}
          onResolveCheckpoint={handleResolveCheckpoint}
        />

        {/* Unlock Banner */}
        {unlockBanner && (
          <div
            data-testid="club-unlock-banner"
            className="animate-banner-reveal flex items-center gap-2 rounded-xl border border-[#D97706]/40 bg-[#FEF3C7] px-3.5 py-2.5 text-xs font-semibold text-[#92400E]"
          >
            <Unlock className="h-4 w-4 shrink-0 text-[#D97706]" />
            <span>{unlockBanner}</span>
          </div>
        )}

        {/* Withheld Horizon Notice */}
        {withheldCount > 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-[#D97706]/50 bg-[#FEF3C7]/45 px-3.5 py-2.5 text-xs text-[#92400E]">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]" />
            <p className="leading-relaxed">
              <strong>
                {withheldCount} future{" "}
                {withheldCount === 1 ? "note is" : "notes are"}
              </strong>{" "}
              physically locked inside PostgreSQL 17. Advance your slider or
              answer a wax-sealed checkpoint above to unlock them.
            </p>
          </div>
        )}

        {/* Reaction Composer + Proof-of-Read Seal Drawer */}
        <ReactionComposer
          unitLabel={club.unitLabel}
          currentProgress={membership.currentProgress}
          actorName={membership.displayName}
          actingUserId={membership.userId}
          checkpoints={checkpoints}
          isSubmitting={isPosting}
          isSavingCheckpoint={isSavingCheckpoint}
          error={postError}
          onSubmit={handlePostReaction}
          onSaveCheckpoint={handleSaveCheckpoint}
          onDeleteCheckpoint={handleDeleteCheckpoint}
        />

        {/* Chapter-Grouped Unlocked Stream */}
        <section className="space-y-5">
          {groupedReactions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D6CCC0] bg-[#FFFDF9]/80 px-6 py-10 text-center">
              <p className="font-serif text-lg text-[#1C1917]">
                No notes unlocked at or before {club.unitLabel}{" "}
                {membership.currentProgress} yet.
              </p>
              <p className="mt-1 text-xs text-[#57534E]">
                Post your first reaction, theory, or quote above—or slide
                forward to unlock friends&apos; sealed vaults.
              </p>
            </div>
          ) : (
            groupedReactions.map((group) => {
              const sealedBy = checkpointByUnit.get(group.unit);
              return (
                <div key={group.unit} className="space-y-2.5">
                  <div className="flex items-center gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-serif text-lg font-semibold text-[#1C1917]">
                        {club.unitLabel} {group.unit}
                      </h2>
                      {sealedBy && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#9A3412]/30 bg-[#FFEDD5]/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#9A3412]">
                          <KeyRound className="h-2.5 w-2.5" />
                          Sealed by {sealedBy}
                        </span>
                      )}
                    </div>
                    <div className="h-px flex-1 bg-[#E7E0D6]" />
                    <span className="font-mono text-[11px] text-[#57534E]">
                      {group.items.length}{" "}
                      {group.items.length === 1 ? "note" : "notes"}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {group.items.map((reaction, idx) => (
                      <ReactionCard
                        key={reaction.id}
                        reaction={reaction}
                        unitLabel={club.unitLabel}
                        isNewlyUnlocked={newlyUnlockedSet.has(reaction.id)}
                        revealIndex={idx}
                        canToggleVerdict={reaction.kind === "THEORY"}
                        isUpdatingVerdict={updatingVerdictId === reaction.id}
                        authorColor={
                          memberColorMap.get(reaction.authorId) ??
                          club.coverAccent
                        }
                        onToggleVerdict={handleToggleVerdict}
                      />
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </section>
      </main>

      <RlsProofDrawer feed={feed} actorLabel={membership.displayName} />

      <FinaleCardModal
        isOpen={showFinaleModal}
        onClose={() => setShowFinaleModal(false)}
        club={club}
        members={members}
        reactions={feed.unlockedReactions}
      />
    </div>
  );
}
