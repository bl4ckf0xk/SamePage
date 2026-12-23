"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  Eye,
  Image as ImageIcon,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Unlock,
} from "lucide-react";
import type {
  CheckpointPassMode,
  ClubFeedResponse,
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
import {
  ReactionComposer,
  type PresetChip,
} from "@/components/ReactionComposer";
import { RlsProofDrawer } from "@/components/RlsProofDrawer";
import { fetchWithWakeup } from "@/lib/fetch-with-wakeup";

const MAYA_PRESET_CHIPS: readonly PresetChip[] = [
  {
    label: "Drop a Ch. 14 Plot Twist",
    kind: "REACTION",
    progressUnit: 14,
    body: "[Ch. 14 Twist] Wait—the brass key inside the beeswax envelope opens the submerged boathouse under the reef, not the lantern room!!",
  },
  {
    label: "Post a Wild Ch. 14 Theory",
    kind: "THEORY",
    progressUnit: 14,
    body: "[Ch. 14 Theory] Calling it now before Ch. 15: the maritime surveyor and the lighthouse keeper forged the 1928 tide ledger together.",
  },
];

export function SplitSandbox() {
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [mayaFeed, setMayaFeed] = useState<ClubFeedResponse | null>(null);
  const [leoFeed, setLeoFeed] = useState<ClubFeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [wakingMessage, setWakingMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [isPostingMaya, setIsPostingMaya] = useState(false);
  const [isSavingMayaSeal, setIsSavingMayaSeal] = useState(false);
  const [mayaPostError, setMayaPostError] = useState<string | null>(null);
  const [isUpdatingLeo, setIsUpdatingLeo] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [updatingVerdictId, setUpdatingVerdictId] = useState<string | null>(
    null
  );

  const [newlyUnlockedIds, setNewlyUnlockedIds] = useState<string[]>([]);
  const [unlockBanner, setUnlockBanner] = useState<string | null>(null);
  const [mayaToast, setMayaToast] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"maya" | "leo">("maya");
  const [showFinaleModal, setShowFinaleModal] = useState(false);

  const onWakingUp = useCallback((attempt: number, max: number) => {
    setWakingMessage(
      `Waking up the Free Tier PostgreSQL 17 database from idle… retrying automatically (${attempt}/${max})`
    );
  }, []);

  const fetchBothFeeds = useCallback(
    async (code: string) => {
      const [mayaRes, leoRes] = await Promise.all([
        fetchWithWakeup(`/api/clubs/${code}/feed?sandboxActor=maya`, {
          cache: "no-store",
          onWakingUp,
        }),
        fetchWithWakeup(`/api/clubs/${code}/feed?sandboxActor=leo`, {
          cache: "no-store",
          onWakingUp,
        }),
      ]);

      if (!mayaRes.ok || !leoRes.ok) {
        const errBody = await (!mayaRes.ok ? mayaRes : leoRes)
          .json()
          .catch(() => ({}));
        throw new Error(
          errBody.error || "Unable to load sandbox feeds from PostgreSQL."
        );
      }

      const [mayaData, leoData] = (await Promise.all([
        mayaRes.json(),
        leoRes.json(),
      ])) as [ClubFeedResponse, ClubFeedResponse];

      setWakingMessage(null);
      setMayaFeed(mayaData);
      setLeoFeed(leoData);
    },
    [onWakingUp]
  );

  const initializeSandbox = useCallback(async () => {
    setLoading(true);
    setError(null);
    setWakingMessage(null);
    try {
      const sessionRes = await fetchWithWakeup("/api/sandbox/session", {
        cache: "no-store",
        onWakingUp,
      });
      const sessionData = await sessionRes.json().catch(() => ({}));
      if (!sessionRes.ok || !sessionData.inviteCode) {
        throw new Error(
          sessionData.error || "Failed to initialize isolated sandbox."
        );
      }
      setInviteCode(sessionData.inviteCode);
      await fetchBothFeeds(sessionData.inviteCode);
    } catch (err) {
      setWakingMessage(null);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to connect to the SamePage backend."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchBothFeeds, onWakingUp]);

  useEffect(() => {
    let active = true;
    async function boot() {
      try {
        const sessionRes = await fetchWithWakeup("/api/sandbox/session", {
          cache: "no-store",
          onWakingUp: (attempt, max) => {
            if (active) onWakingUp(attempt, max);
          },
        });
        const sessionData = await sessionRes.json().catch(() => ({}));
        if (!sessionRes.ok || !sessionData.inviteCode) {
          throw new Error(
            sessionData.error || "Failed to initialize isolated sandbox."
          );
        }
        if (!active) return;
        setInviteCode(sessionData.inviteCode);
        await fetchBothFeeds(sessionData.inviteCode);
      } catch (err) {
        if (!active) return;
        setWakingMessage(null);
        setError(
          err instanceof Error
            ? err.message
            : "Unable to connect to the SamePage backend."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void boot();
    return () => {
      active = false;
    };
  }, [fetchBothFeeds, onWakingUp]);

  const applyLeoUnlockState = (
    updatedFeed: ClubFeedResponse,
    unlockedIds: string[],
    prefixNote?: string
  ) => {
    setLeoFeed(updatedFeed);
    setMayaFeed((prev) =>
      prev
        ? {
            ...prev,
            members: updatedFeed.members,
            checkpointPasses: updatedFeed.checkpointPasses,
          }
        : prev
    );

    if (unlockedIds.length > 0) {
      setNewlyUnlockedIds(unlockedIds);
      const unlockedChapters = Array.from(
        new Set(
          updatedFeed.unlockedReactions
            .filter((r) => unlockedIds.includes(r.id))
            .map((r) => r.progressUnit)
        )
      ).sort((a, b) => a - b);

      const chapterLabel =
        unlockedChapters.length === 1
          ? `Chapter ${unlockedChapters[0]}`
          : `Chapters ${unlockedChapters[0]}–${unlockedChapters[unlockedChapters.length - 1]}`;

      setUnlockBanner(
        `${prefixNote ? `${prefixNote} ` : "Time-capsule unlocked! "}PostgreSQL released ${
          unlockedIds.length
        } ${
          unlockedIds.length === 1 ? "note" : "notes"
        } from ${chapterLabel}.`
      );
    } else if (prefixNote) {
      setNewlyUnlockedIds([]);
      setUnlockBanner(prefixNote);
    } else {
      setNewlyUnlockedIds([]);
      setUnlockBanner(null);
    }
  };

  const handleResetSandbox = async () => {
    if (isResetting) return;
    setIsResetting(true);
    setError(null);
    setUnlockBanner(null);
    setNewlyUnlockedIds([]);
    setMayaToast(null);
    try {
      const res = await fetchWithWakeup("/api/sandbox/reset", {
        method: "POST",
        onWakingUp,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.inviteCode) {
        throw new Error(data.error || "Failed to reset sandbox.");
      }
      setWakingMessage(null);
      setInviteCode(data.inviteCode);
      await fetchBothFeeds(data.inviteCode);
    } catch (err) {
      setWakingMessage(null);
      setError(
        err instanceof Error ? err.message : "Failed to reset sandbox."
      );
    } finally {
      setIsResetting(false);
    }
  };

  const handleMayaPost = async (payload: {
    progressUnit: number;
    kind: ReactionKind;
    body: string;
  }): Promise<boolean> => {
    if (!inviteCode) return false;
    setIsPostingMaya(true);
    setMayaPostError(null);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${inviteCode}/reactions?sandboxActor=maya`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          onWakingUp,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWakingMessage(null);
        setMayaPostError(data.error || "Could not post note.");
        return false;
      }

      // Immediately refresh BOTH panes so Leo's amber locked vault counter increments live!
      await fetchBothFeeds(inviteCode);
      const leoGate = leoFeed?.membership.currentProgress ?? 6;
      if (payload.progressUnit > leoGate) {
        setMayaToast(
          `Posted to Ch. ${payload.progressUnit} — physically withheld from Leo (at Ch. ${leoGate}) by PostgreSQL 17 RLS!`
        );
      } else {
        setMayaToast(`Posted to Ch. ${payload.progressUnit}.`);
      }
      setTimeout(() => setMayaToast(null), 5000);
      return true;
    } catch (err) {
      setWakingMessage(null);
      setMayaPostError(
        err instanceof Error ? err.message : "Network error while posting."
      );
      return false;
    } finally {
      setIsPostingMaya(false);
    }
  };

  const handleMayaSaveCheckpoint = async (payload: {
    progressUnit: number;
    question: string;
    answers: string[];
    hint: string | null;
  }): Promise<boolean> => {
    if (!inviteCode) return false;
    setIsSavingMayaSeal(true);
    setMayaPostError(null);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${inviteCode}/checkpoints?sandboxActor=maya`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          onWakingUp,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWakingMessage(null);
        setMayaPostError(data.error || "Could not save Proof-of-Read seal.");
        return false;
      }
      await fetchBothFeeds(inviteCode);
      return true;
    } catch (err) {
      setWakingMessage(null);
      setMayaPostError(
        err instanceof Error ? err.message : "Network error saving seal."
      );
      return false;
    } finally {
      setIsSavingMayaSeal(false);
    }
  };

  const handleMayaDeleteCheckpoint = async (
    progressUnit: number
  ): Promise<boolean> => {
    if (!inviteCode) return false;
    setIsSavingMayaSeal(true);
    setMayaPostError(null);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${inviteCode}/checkpoints?sandboxActor=maya`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ progressUnit }),
          onWakingUp,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWakingMessage(null);
        setMayaPostError(data.error || "Could not remove Proof-of-Read seal.");
        return false;
      }
      await fetchBothFeeds(inviteCode);
      return true;
    } catch (err) {
      setWakingMessage(null);
      setMayaPostError(
        err instanceof Error ? err.message : "Network error removing seal."
      );
      return false;
    } finally {
      setIsSavingMayaSeal(false);
    }
  };

  const handleLeoProgressCommit = async (nextProgress: number) => {
    if (!inviteCode) return;
    setIsUpdatingLeo(true);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${inviteCode}/progress?sandboxActor=leo`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ currentProgress: nextProgress }),
          onWakingUp,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.feed) {
        throw new Error(data.error || "Failed to update Leo's progress.");
      }

      setWakingMessage(null);
      applyLeoUnlockState(
        data.feed as ClubFeedResponse,
        (data.newlyUnlockedIds ?? []) as string[]
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update progress."
      );
    } finally {
      setIsUpdatingLeo(false);
    }
  };

  const handleLeoResolveCheckpoint = async (
    payload: ResolveCheckpointPayload
  ): Promise<ResolveCheckpointOutcome> => {
    if (!inviteCode) return { passed: false, reason: "NO_SESSION" };
    setError(null);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${inviteCode}/checkpoints?sandboxActor=leo`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          onWakingUp,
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
        setError(data.error || "Could not verify Leo's checkpoint.");
        return { passed: false, reason: "ERROR" };
      }

      if (!data.passed || !data.feed) {
        return { passed: false, reason: data.reason ?? "WRONG_ANSWER" };
      }

      const prefix =
        data.passMode === "BROKEN_SEAL"
          ? `Leo broke the Ch. ${payload.checkpointUnit} seal (marked on Maya's roster!).`
          : `Proof-of-Read verified for Ch. ${payload.checkpointUnit}!`;
      applyLeoUnlockState(data.feed, data.newlyUnlockedIds ?? [], prefix);
      return { passed: true };
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error while verifying."
      );
      return { passed: false, reason: "NETWORK_ERROR" };
    }
  };

  const handleToggleVerdict = async (
    reactionId: string,
    nextVerdict: TheoryVerdict
  ) => {
    if (!inviteCode) return;
    setUpdatingVerdictId(reactionId);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${inviteCode}/reactions?sandboxActor=maya`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reactionId, verdict: nextVerdict }),
          onWakingUp,
        }
      );
      setWakingMessage(null);
      if (res.ok) {
        await fetchBothFeeds(inviteCode);
      }
    } finally {
      setUpdatingVerdictId(null);
    }
  };

  const memberColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of mayaFeed?.members ?? leoFeed?.members ?? []) {
      map.set(m.userId, m.avatarColor);
    }
    return map;
  }, [mayaFeed, leoFeed]);

  // Display highest chapter first so newly posted Ch. 14 spoilers & newly unlocked vaults appear immediately at top!
  const mayaReactionsSorted = useMemo(() => {
    if (!mayaFeed) return [];
    return [...mayaFeed.unlockedReactions].sort((a, b) => {
      if (b.progressUnit !== a.progressUnit) {
        return b.progressUnit - a.progressUnit;
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [mayaFeed]);

  const leoReactionsSorted = useMemo(() => {
    if (!leoFeed) return [];
    return [...leoFeed.unlockedReactions].sort((a, b) => {
      if (b.progressUnit !== a.progressUnit) {
        return b.progressUnit - a.progressUnit;
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [leoFeed]);

  const leoSealStatus = useMemo(() => {
    const leoUserId = leoFeed?.membership.userId;
    if (!leoUserId) return null;
    const passes = (leoFeed?.checkpointPasses ?? []).filter(
      (p) => p.userId === leoUserId
    );
    const broken = passes.find((p) => p.passMode === "BROKEN_SEAL");
    if (broken) {
      return { mode: "BROKEN_SEAL" as const, unit: broken.progressUnit };
    }
    const verified = passes.find((p) => p.passMode === "VERIFIED");
    if (verified) {
      return { mode: "VERIFIED" as const, unit: verified.progressUnit };
    }
    return null;
  }, [leoFeed]);

  const newlyUnlockedSet = useMemo(
    () => new Set(newlyUnlockedIds),
    [newlyUnlockedIds]
  );

  const leoWithheldCount = leoFeed?.rlsProof.lockedRowsWithheldByPostgres ?? 0;

  return (
    <div className="flex flex-1 flex-col pb-20">
      {/* Tight Above-the-Fold Editorial Hero */}
      <section className="border-b border-[#E7E0D6] bg-[#FFFDF9]/80">
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl space-y-1.5">
              <div className="inline-flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D97706]/35 bg-[#FEF3C7] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#92400E]">
                  <Sparkles className="h-3 w-3 text-[#D97706]" />
                  Try It Live Right Now — Zero Sign-Up
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#57534E]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
                  PostgreSQL 17 RLS + Proof-of-Read Seals
                </span>
              </div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-[#1C1917] sm:text-3xl">
                Read together at your own pace—with{" "}
                <span className="italic text-[#D97706]">zero</span> spoilers.
              </h1>
              <p className="text-sm leading-relaxed text-[#57534E]">
                Post a Chapter 14 spoiler as{" "}
                <strong className="font-semibold text-[#1C1917]">Maya</strong>{" "}
                on the left, then drag{" "}
                <strong className="font-semibold text-[#1C1917]">
                  Leo&apos;s
                </strong>{" "}
                slider on the right from Chapter 6 → 14 to test PostgreSQL&apos;s{" "}
                <strong className="font-semibold text-[#9A3412]">
                  Proof-of-Read Wax Seal
                </strong>
                .
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowFinaleModal(true)}
                disabled={loading || !mayaFeed}
                data-testid="open-finale-modal-btn"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D97706]/40 bg-[#FEF3C7] px-3.5 py-2 text-xs font-semibold text-[#92400E] shadow-xs transition-colors hover:border-[#D97706] hover:bg-[#FDE68A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Finale Recap Card</span>
              </button>
              <button
                type="button"
                onClick={() => void handleResetSandbox()}
                disabled={isResetting || loading}
                data-testid="reset-sandbox-btn"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E7E0D6] bg-[#FFFDF9] px-3.5 py-2 text-xs font-semibold text-[#1C1917] shadow-xs transition-colors hover:border-[#D97706] hover:bg-[#FAF7F2] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RotateCcw
                  className={`h-3.5 w-3.5 ${isResetting ? "animate-spin" : ""}`}
                />
                <span>{isResetting ? "Resetting…" : "Reset Sandbox"}</span>
              </button>
              <Link
                href="/clubs"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1917] px-4 py-2 text-xs font-semibold text-[#FAF7F2] shadow-xs transition-colors hover:bg-[#D97706]"
              >
                <span>Start Your Own Club</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Main Sandbox Container */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6">
        {/* Book Context Strip */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FFFDF9] px-4 py-2.5 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FEF3C7] text-[#92400E]">
              <BookMarked className="h-4 w-4" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-base font-semibold text-[#1C1917]">
                  {mayaFeed?.club.title ?? "The Glass Lighthouse"}
                </h2>
                <span className="text-xs text-[#57534E]">
                  by {mayaFeed?.club.authorOrCreator || "Clara Vance"}
                </span>
              </div>
              <p className="font-mono text-[11px] text-[#57534E]">
                20-Chapter Mystery · Isolated Sandbox{" "}
                {inviteCode ? `(${inviteCode})` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 font-semibold text-[#92400E]">
              <span className="h-2 w-2 rounded-full bg-[#D97706]" />
              Maya: Ch. {mayaFeed?.membership.currentProgress ?? 14}
              {(mayaFeed?.checkpoints.length ?? 0) > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFEDD5] px-1.5 text-[10px] text-[#9A3412]">
                  <KeyRound className="h-2.5 w-2.5" />
                  Sealed Ch. {mayaFeed?.checkpoints[0]?.progressUnit ?? 14}
                </span>
              )}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DBEAFE] px-2.5 py-0.5 font-semibold text-[#1D4ED8]">
              <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
              Leo: Ch. {leoFeed?.membership.currentProgress ?? 6}
              {leoSealStatus?.mode === "BROKEN_SEAL" && (
                <span
                  data-testid="sandbox-leo-broke-seal-badge"
                  className="inline-flex items-center gap-0.5 rounded-full bg-[#FFEDD5] px-1.5 text-[10px] text-[#9A3412]"
                >
                  <Eye className="h-2.5 w-2.5" />
                  Broke Seal (Ch. {leoSealStatus.unit})
                </span>
              )}
              {leoSealStatus?.mode === "VERIFIED" && (
                <span
                  data-testid="sandbox-leo-verified-badge"
                  className="inline-flex items-center gap-0.5 rounded-full bg-[#D1FAE5] px-1.5 text-[10px] text-[#065F46]"
                >
                  <CheckCircle2 className="h-2.5 w-2.5 text-[#059669]" />
                  Verified Ch. {leoSealStatus.unit}
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Free-Tier Cold-Start Wakeup Banner */}
        {wakingMessage && !error && (
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-[#D97706]/35 bg-[#FEF3C7] px-4 py-3 text-sm text-[#92400E]">
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-[#D97706]" />
            <span>{wakingMessage}</span>
          </div>
        )}

        {/* Error / Cold-Start Banner */}
        {error && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#B91C1C]/30 bg-[#FEE2E2] px-4 py-3 text-sm text-[#991B1B]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void initializeSandbox()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#991B1B] px-3 py-1 text-xs font-semibold text-white hover:bg-[#7F1D1D]"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          </div>
        )}

        {/* Mobile Sticky Reader Switcher (<768px) */}
        <div className="sticky top-14 z-30 mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/95 p-1 backdrop-blur-sm md:hidden">
          <button
            type="button"
            onClick={() => setMobilePane("maya")}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
              mobilePane === "maya"
                ? "bg-[#1C1917] text-[#FAF7F2]"
                : "text-[#57534E]"
            }`}
          >
            <span>Maya · Ch. {mayaFeed?.membership.currentProgress ?? 14}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePane("leo")}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
              mobilePane === "leo"
                ? "bg-[#1C1917] text-[#FAF7F2]"
                : "text-[#57534E]"
            }`}
          >
            <span>Leo · Ch. {leoFeed?.membership.currentProgress ?? 6}</span>
            {leoWithheldCount > 0 && (
              <span className="rounded-full bg-[#D97706] px-1.5 py-0.5 font-mono text-[10px] text-white">
                {leoWithheldCount}
              </span>
            )}
          </button>
        </div>

        {/* Loading Skeleton */}
        {loading ? (
          <div className="grid gap-5 md:grid-cols-2">
            {[0, 1].map((col) => (
              <div
                key={col}
                className="space-y-3 rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9] p-4"
              >
                <div className="h-12 animate-pulse rounded-xl bg-[#F5F0E8]" />
                <div className="h-28 animate-pulse rounded-xl bg-[#FAF7F2]" />
                <div className="h-24 animate-pulse rounded-xl bg-[#FAF7F2]" />
                <div className="h-24 animate-pulse rounded-xl bg-[#FAF7F2]" />
              </div>
            ))}
          </div>
        ) : (
          /* Split-Screen Dual Reader Panes */
          <div className="grid gap-5 md:grid-cols-2">
            {/* LEFT PANE: MAYA LIN (Chapter 14) */}
            <section
              aria-label="Maya Lin Reader Pane"
              data-testid="maya-pane"
              className={`flex flex-col rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9] shadow-xs ${
                mobilePane === "maya" ? "flex" : "hidden md:flex"
              }`}
            >
              {/* Maya Pane Header */}
              <div className="flex items-center justify-between gap-2 rounded-t-2xl border-b border-[#E7E0D6] bg-[#FAF7F2]/80 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#D97706] font-mono text-xs font-bold text-white shadow-2xs">
                    ML
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[#1C1917]">
                        Maya Lin
                      </h3>
                      <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#92400E]">
                        Ahead · Ch. {mayaFeed?.membership.currentProgress ?? 14}
                        /{mayaFeed?.club.totalUnits ?? 20}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#57534E]">
                      Can post spoilers, seal chapters &amp; mark theory
                      verdicts
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[11px] font-medium text-[#57534E]">
                  {mayaFeed?.unlockedReactions.length ?? 0} notes
                </span>
              </div>

              <div className="flex flex-1 flex-col gap-3.5 p-4">
                {/* Maya Composer with 1-click spoiler chips + Proof-of-Read Seal drawer */}
                <ReactionComposer
                  unitLabel={mayaFeed?.club.unitLabel ?? "Chapter"}
                  currentProgress={mayaFeed?.membership.currentProgress ?? 14}
                  actorName="Maya"
                  actingUserId={mayaFeed?.membership.userId}
                  checkpoints={mayaFeed?.checkpoints ?? []}
                  presetChips={MAYA_PRESET_CHIPS}
                  isSubmitting={isPostingMaya}
                  isSavingCheckpoint={isSavingMayaSeal}
                  error={mayaPostError}
                  onSubmit={handleMayaPost}
                  onSaveCheckpoint={handleMayaSaveCheckpoint}
                  onDeleteCheckpoint={handleMayaDeleteCheckpoint}
                />

                {mayaToast && (
                  <div className="animate-banner-reveal flex items-center gap-2 rounded-lg border border-[#059669]/30 bg-[#D1FAE5] px-3 py-2 text-xs font-medium text-[#065F46]">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#059669]" />
                    <span>{mayaToast}</span>
                  </div>
                )}

                {/* Maya Feed */}
                <div className="space-y-2.5">
                  {mayaReactionsSorted.map((reaction) => (
                    <ReactionCard
                      key={reaction.id}
                      reaction={reaction}
                      unitLabel={mayaFeed?.club.unitLabel ?? "Chapter"}
                      canToggleVerdict={reaction.kind === "THEORY"}
                      isUpdatingVerdict={updatingVerdictId === reaction.id}
                      authorColor={
                        memberColorMap.get(reaction.authorId) ?? "#D97706"
                      }
                      onToggleVerdict={handleToggleVerdict}
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* RIGHT PANE: LEO VANCE (Starts at Chapter 6) */}
            <section
              aria-label="Leo Vance Reader Pane"
              data-testid="leo-pane"
              className={`flex flex-col rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9] shadow-xs ${
                mobilePane === "leo" ? "flex" : "hidden md:flex"
              }`}
            >
              {/* Leo Pane Header */}
              <div className="flex items-center justify-between gap-2 rounded-t-2xl border-b border-[#E7E0D6] bg-[#FAF7F2]/80 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2563EB] font-mono text-xs font-bold text-white shadow-2xs">
                    LV
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-bold text-[#1C1917]">
                        Leo Vance
                      </h3>
                      <span className="rounded-full bg-[#DBEAFE] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1D4ED8]">
                        Catching Up · Ch.{" "}
                        {leoFeed?.membership.currentProgress ?? 6}/
                        {leoFeed?.club.totalUnits ?? 20}
                      </span>
                      {leoSealStatus?.mode === "BROKEN_SEAL" && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFEDD5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#9A3412]">
                          <Eye className="h-2.5 w-2.5" />
                          Broke Seal
                        </span>
                      )}
                      {leoSealStatus?.mode === "VERIFIED" && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#D1FAE5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#065F46]">
                          <CheckCircle2 className="h-2.5 w-2.5 text-[#059669]" />
                          Verified Ch. {leoSealStatus.unit}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#57534E]">
                      PostgreSQL withholds all notes above Ch.{" "}
                      {leoFeed?.membership.currentProgress ?? 6}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[11px] font-medium text-[#57534E]">
                  {leoFeed?.unlockedReactions.length ?? 0} visible
                </span>
              </div>

              <div className="flex flex-1 flex-col gap-3.5 p-4">
                {/* Tactile Progress Slider + Bookmark Rail + Ch. 14 Proof-of-Read Gate */}
                <ProgressSlider
                  currentProgress={leoFeed?.membership.currentProgress ?? 6}
                  totalUnits={leoFeed?.club.totalUnits ?? 20}
                  unitLabel={leoFeed?.club.unitLabel ?? "Chapter"}
                  lockedVaults={leoFeed?.lockedVaults ?? []}
                  checkpoints={leoFeed?.checkpoints ?? []}
                  checkpointPasses={leoFeed?.checkpointPasses ?? []}
                  members={leoFeed?.members ?? []}
                  actingUserId={leoFeed?.membership.userId}
                  accentColor="#2563EB"
                  isUpdating={isUpdatingLeo}
                  readerName="Leo"
                  onCommitProgress={(next) => void handleLeoProgressCommit(next)}
                  onResolveCheckpoint={handleLeoResolveCheckpoint}
                />

                {/* Time-Capsule Unlock Reveal Banner */}
                {unlockBanner && (
                  <div
                    data-testid="unlock-banner"
                    className="animate-banner-reveal flex items-center gap-2 rounded-xl border border-[#D97706]/40 bg-[#FEF3C7] px-3.5 py-2.5 text-xs font-semibold text-[#92400E]"
                  >
                    <Unlock className="h-4 w-4 shrink-0 text-[#D97706]" />
                    <span>{unlockBanner}</span>
                  </div>
                )}

                {/* Locked Horizon Callout (when future notes are withheld) */}
                {leoWithheldCount > 0 && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-[#D97706]/50 bg-[#FEF3C7]/45 px-3.5 py-2.5 text-xs text-[#92400E]">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                    <p className="leading-relaxed">
                      <strong>
                        {leoWithheldCount} future{" "}
                        {leoWithheldCount === 1 ? "note is" : "notes are"}
                      </strong>{" "}
                      sealed inside PostgreSQL 17. Ch. 9 &amp; 12 slide open
                      freely, while{" "}
                      <strong className="text-[#9A3412]">Ch. 14</strong> is
                      guarded by Maya&apos;s Proof-of-Read wax seal!
                    </p>
                  </div>
                )}

                {/* Leo Feed */}
                <div className="space-y-2.5">
                  {leoReactionsSorted.map((reaction, idx) => (
                    <ReactionCard
                      key={reaction.id}
                      reaction={reaction}
                      unitLabel={leoFeed?.club.unitLabel ?? "Chapter"}
                      isNewlyUnlocked={newlyUnlockedSet.has(reaction.id)}
                      revealIndex={idx}
                      authorColor={
                        memberColorMap.get(reaction.authorId) ?? "#2563EB"
                      }
                    />
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Collapsible Live PostgreSQL 17 RLS Wire Proof Drawer */}
      <RlsProofDrawer feed={leoFeed} actorLabel="Leo" />

      {/* Client-side HTML5 Canvas Finale Recap PNG Modal */}
      {mayaFeed && (
        <FinaleCardModal
          isOpen={showFinaleModal}
          onClose={() => setShowFinaleModal(false)}
          club={mayaFeed.club}
          members={mayaFeed.members}
          reactions={mayaFeed.unlockedReactions}
        />
      )}
    </div>
  );
}
