"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Eye,
  Image as ImageIcon,
  Lock,
  RefreshCw,
  RotateCcw,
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
import { EditorialManuscriptPane } from "@/components/EditorialManuscriptPane";
import { FinaleCardModal } from "@/components/FinaleCardModal";
import { MarginNoteCard } from "@/components/MarginNoteCard";
import { MarginNoteComposer } from "@/components/MarginNoteComposer";
import {
  ProgressSlider,
  type ResolveCheckpointOutcome,
  type ResolveCheckpointPayload,
} from "@/components/ProgressSlider";
import { ProofOfReadCard } from "@/components/ProofOfReadCard";
import type { PresetChip } from "@/components/ReactionComposer";
import { RlsProofDrawer } from "@/components/RlsProofDrawer";
import { fetchWithWakeup } from "@/lib/fetch-with-wakeup";
import {
  THE_GLASS_LIGHTHOUSE_MANUSCRIPT,
  getSandboxChapterManuscript,
} from "@/lib/sandbox-manuscripts";

const MAYA_PRESET_CHIPS: readonly PresetChip[] = [
  {
    label: "Add spoiler-free note to Chapter 14",
    kind: "REACTION",
    progressUnit: 14,
    body: "The shift in Finch's tone when he opens the iron safe is chilling—page 44 stayed completely dry in beeswax!",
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

  const [mayaSelectedHighlight, setMayaSelectedHighlight] = useState<
    string | null
  >(null);
  const [mayaViewingUnit, setMayaViewingUnit] = useState<number>(14);
  const [mayaShowAllNotes, setMayaShowAllNotes] = useState(false);
  const [leoShowAllNotes, setLeoShowAllNotes] = useState(false);
  const [newlyUnlockedIds, setNewlyUnlockedIds] = useState<string[]>([]);
  const [unlockBanner, setUnlockBanner] = useState<string | null>(null);
  const [mayaToast, setMayaToast] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"maya" | "leo">("maya");
  const [showFinaleModal, setShowFinaleModal] = useState(false);
  const [leoExternalJump, setLeoExternalJump] = useState<{
    unit: number;
    seq: number;
  } | null>(null);

  const triggerLeoJump = (unit: number) => {
    setLeoExternalJump((prev) => ({ unit, seq: (prev?.seq ?? 0) + 1 }));
  };

  const onWakingUp = useCallback((attempt: number, max: number) => {
    setWakingMessage(
      `Waking up your reading room… retrying automatically (${attempt}/${max})`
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
        } ${unlockedIds.length === 1 ? "note" : "notes"} from ${chapterLabel}.`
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
      setError(err instanceof Error ? err.message : "Failed to reset sandbox.");
    } finally {
      setIsResetting(false);
    }
  };

  const handleMayaPost = async (payload: {
    progressUnit: number;
    kind: ReactionKind;
    body: string;
    highlightQuote?: string | null;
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

      const created = (data as { reaction?: ReactionItem }).reaction;
      if (created) {
        // Show Maya's note immediately; reconcile Leo's withheld counts in the background
        setMayaFeed((prev) =>
          prev
            ? {
                ...prev,
                unlockedReactions: [
                  ...prev.unlockedReactions,
                  { ...created, highlightQuote: payload.highlightQuote ?? null },
                ],
              }
            : prev
        );
        void fetchBothFeeds(inviteCode).catch(() => undefined);
      } else {
        await fetchBothFeeds(inviteCode);
      }
      const leoGate = leoFeed?.membership.currentProgress ?? 6;
      if (payload.progressUnit > leoGate) {
        setMayaToast(
          `Saved to Ch. ${payload.progressUnit} — physically withheld from Leo (Ch. ${leoGate}) by PostgreSQL 17 RLS.`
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
    const snapshot = leoFeed;
    setIsUpdatingLeo(true);
    // Optimistic update: Leo's page turns instantly; PostgreSQL confirms in the background.
    if (snapshot) {
      setLeoFeed({
        ...snapshot,
        membership: { ...snapshot.membership, currentProgress: nextProgress },
      });
    }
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
      if (snapshot) setLeoFeed(snapshot); // roll back the optimistic move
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
          ? `Leo broke the Ch. ${payload.checkpointUnit} seal.`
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
        const d = (await res.json().catch(() => ({}))) as {
          reaction?: ReactionItem;
        };
        const updated = d.reaction;
        if (updated) {
          setMayaFeed((prev) =>
            prev
              ? {
                  ...prev,
                  unlockedReactions: prev.unlockedReactions.map((r) =>
                    r.id === reactionId
                      ? {
                          ...r,
                          verdict: updated.verdict,
                          resolvedAtUnit: updated.resolvedAtUnit,
                        }
                      : r
                  ),
                }
              : prev
          );
          void fetchBothFeeds(inviteCode).catch(() => undefined);
        } else {
          await fetchBothFeeds(inviteCode);
        }
      }
    } finally {
      setUpdatingVerdictId(null);
    }
  };

  const mayaProgress = mayaFeed?.membership.currentProgress ?? 14;
  const leoProgress = leoFeed?.membership.currentProgress ?? 6;
  const totalUnits = mayaFeed?.club.totalUnits ?? 20;
  const mayaPct = Math.round((mayaProgress / totalUnits) * 100);
  const leoPct = Math.round((leoProgress / totalUnits) * 100);
  const safeMayaUnit = Math.max(1, Math.min(mayaViewingUnit, mayaProgress));

  const mayaChapter = useMemo(
    () => getSandboxChapterManuscript(safeMayaUnit),
    [safeMayaUnit]
  );
  const leoChapter = useMemo(
    () => getSandboxChapterManuscript(leoProgress),
    [leoProgress]
  );

  const mayaToc = useMemo(
    () =>
      THE_GLASS_LIGHTHOUSE_MANUSCRIPT.slice(0, mayaProgress).map((ch) => ({
        unit: ch.progressUnit,
        title: ch.chapterTitle,
        isLocked: false,
        isSealed: false,
      })),
    [mayaProgress]
  );

  const leoToc = useMemo(() => {
    const sealedUnits = new Set(
      (leoFeed?.checkpoints ?? []).map((cp) => cp.progressUnit)
    );
    const passedUnits = new Set(
      (leoFeed?.checkpointPasses ?? [])
        .filter((p) => p.userId === leoFeed?.membership.userId)
        .map((p) => p.progressUnit)
    );
    return THE_GLASS_LIGHTHOUSE_MANUSCRIPT.slice(0, totalUnits).map((ch) => ({
      unit: ch.progressUnit,
      title: ch.chapterTitle,
      isLocked: ch.progressUnit > leoProgress,
      isSealed:
        ch.progressUnit > leoProgress &&
        sealedUnits.has(ch.progressUnit) &&
        !passedUnits.has(ch.progressUnit),
    }));
  }, [leoFeed, leoProgress, totalUnits]);

  const mayaNotesForView = useMemo(() => {
    if (!mayaFeed) return [];
    const sorted = [...mayaFeed.unlockedReactions].sort((a, b) => {
      if (b.progressUnit !== a.progressUnit) {
        return b.progressUnit - a.progressUnit;
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
    if (mayaShowAllNotes) return sorted;
    const currentChNotes = sorted.filter(
      (r) => r.progressUnit === safeMayaUnit
    );
    return currentChNotes.length > 0 ? currentChNotes.slice(0, 3) : sorted.slice(0, 3);
  }, [mayaFeed, safeMayaUnit, mayaShowAllNotes]);

  const leoNotesForView = useMemo(() => {
    if (!leoFeed) return [];
    const sorted = [...leoFeed.unlockedReactions].sort((a, b) => {
      if (b.progressUnit !== a.progressUnit) {
        return b.progressUnit - a.progressUnit;
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
    if (leoShowAllNotes) return sorted;
    const currentChNotes = sorted.filter((r) => r.progressUnit === leoProgress);
    return currentChNotes.length > 0 ? currentChNotes.slice(0, 3) : sorted.slice(0, 2);
  }, [leoFeed, leoProgress, leoShowAllNotes]);

  const leoSealStatus = useMemo(() => {
    const leoUserId = leoFeed?.membership.userId;
    if (!leoUserId) return null;
    const passes = (leoFeed?.checkpointPasses ?? []).filter(
      (p) => p.userId === leoUserId
    );
    const broken = passes.find((p) => p.passMode === "BROKEN_SEAL");
    if (broken) {
      return { mode: "broken" as const, unit: broken.progressUnit };
    }
    const verified = passes.find((p) => p.passMode === "VERIFIED");
    if (verified) {
      return { mode: "verified" as const, unit: verified.progressUnit };
    }
    return null;
  }, [leoFeed]);

  const nextLeoSealedUnit = useMemo(() => {
    if (!leoFeed) return null;
    const leoUserId = leoFeed.membership.userId;
    let maxPassed = 0;
    for (const p of leoFeed.checkpointPasses) {
      if (p.userId === leoUserId && p.progressUnit > maxPassed) {
        maxPassed = p.progressUnit;
      }
    }
    const unpassed = leoFeed.checkpoints
      .filter(
        (cp) =>
          cp.progressUnit > leoProgress &&
          cp.createdBy !== leoUserId &&
          cp.progressUnit > maxPassed
      )
      .sort((a, b) => a.progressUnit - b.progressUnit);
    return unpassed[0]?.progressUnit ?? null;
  }, [leoFeed, leoProgress]);

  const nextLockedVaultUnit = useMemo(() => {
    const vaults = leoFeed?.lockedVaults ?? [];
    if (vaults.length > 0) return vaults[vaults.length - 1].progressUnit;
    return nextLeoSealedUnit;
  }, [leoFeed, nextLeoSealedUnit]);

  const newlyUnlockedSet = useMemo(
    () => new Set(newlyUnlockedIds),
    [newlyUnlockedIds]
  );

  const leoWithheldCount = leoFeed?.rlsProof.lockedRowsWithheldByPostgres ?? 0;

  return (
    <div className="flex flex-1 flex-col pb-20">
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-5 sm:px-6 sm:pt-6">
        {/* Free-Tier Cold-Start Wakeup Banner */}
        {wakingMessage && !error && (
          <div className="mb-3 flex items-center gap-2.5 rounded-[10px] border border-[#D97706]/30 bg-[#FEF3C7] px-3.5 py-2 text-xs font-medium text-[#92400E]">
            <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-[#D97706]" />
            <span>{wakingMessage}</span>
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#B91C1C]/25 bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#991B1B]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void initializeSandbox()}
              className="inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-lg bg-[#991B1B] px-3 text-xs font-semibold text-white hover:bg-[#7F1D1D]"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          </div>
        )}

        {/* DIRECTION A: UNIFIED DUAL-PANE EDITORIAL READING INTERFACE */}
        <div className="overflow-hidden rounded-[14px] border border-[#E8E1D7] bg-[#FFFDF9] shadow-[0_14px_40px_-20px_rgba(28,25,23,0.16)]">
          {/* Masthead Band 1 */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E8E1D7] px-4 py-2.5 sm:px-6">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-2 font-serif text-[15px] font-medium text-[#1A1917]">
                <BookOpen className="h-4 w-4 text-[#57534E]" strokeWidth={1.7} />
                SamePage Book Club
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E8E1D7] bg-[#FAF7F2] px-2.5 py-1 text-[11.5px] text-[#1A1917]">
                <span className="font-medium">
                  {mayaFeed?.club.title ?? "The Glass Lighthouse"}
                </span>
                <span className="text-[#8A8178]">·</span>
                <span className="text-[#57534E]">
                  {mayaFeed?.club.authorOrCreator || "Clara Vance"}
                </span>
                <span className="hidden text-[#8A8178] sm:inline">·</span>
                <span className="hidden text-[#8A8178] sm:inline">
                  Autumn Reading
                </span>
              </span>
            </div>

            <div className="hidden items-center gap-2 font-mono text-[10.5px] font-medium tracking-[0.06em] text-[#1A1917] lg:flex">
              <span className="h-2 w-2 rounded-full bg-[#059669]" />
              <span>READING ROOM // LIVE DUAL-PANE VIEW</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden font-mono text-[10.5px] text-[#57534E] xl:inline">
                Spoiler Shield:{" "}
                <strong className="font-semibold text-[#1A1917]">
                  STRICT [ON]
                </strong>{" "}
                · Synchronized Mode
              </span>
              <button
                type="button"
                onClick={() => setShowFinaleModal(true)}
                disabled={loading || !mayaFeed}
                data-testid="open-finale-modal-btn"
                title="Share Finale Card"
                className="inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded-md border border-[#E8E1D7] bg-[#FAF7F2] px-2 text-[11px] font-medium text-[#57534E] transition-colors hover:border-[#D6CCC0] hover:text-[#1A1917] disabled:opacity-45"
              >
                <ImageIcon className="h-3 w-3 text-[#D97706]" />
                <span className="hidden sm:inline">Finale</span>
              </button>
              <button
                type="button"
                onClick={() => void handleResetSandbox()}
                disabled={isResetting || loading}
                data-testid="reset-sandbox-btn"
                title="Reset live sandbox"
                className="inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded-md border border-[#E8E1D7] bg-[#FAF7F2] px-2 text-[11px] font-medium text-[#57534E] transition-colors hover:border-[#D6CCC0] hover:text-[#1A1917] disabled:opacity-45"
              >
                <RotateCcw
                  className={`h-3 w-3 ${isResetting ? "animate-spin" : ""}`}
                />
                <span className="hidden sm:inline">
                  {isResetting ? "Resetting" : "Reset"}
                </span>
              </button>
            </div>
          </div>

          {/* Masthead Band 2: Running Chapter Headers */}
          <div className="hidden border-b border-[#E8E1D7] bg-[#FAF7F2]/55 lg:grid lg:grid-cols-2 lg:divide-x lg:divide-[#E8E1D7]">
            <div className="flex items-center justify-between px-6 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#8A8178]">
              <span>MAYA · CHAPTER {mayaProgress}</span>
              <span>the-glass-lighthouse.epub</span>
            </div>
            <div className="flex items-center justify-between px-6 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#8A8178]">
              <span>LEO · CHAPTER {leoProgress}</span>
              <span>
                {leoWithheldCount} withheld by PG17 RLS
              </span>
            </div>
          </div>

          {/* Mobile Segmented Switcher (<1024px) */}
          <div className="border-b border-[#E8E1D7] bg-[#FAF7F2]/55 p-2.5 lg:hidden">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E8E1D7] bg-[#F4EFE6] p-1">
              <button
                type="button"
                onClick={() => setMobilePane("maya")}
                className={`flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-[9px] text-xs font-semibold transition-all ${
                  mobilePane === "maya"
                    ? "bg-[#FFFDF9] text-[#1A1917] shadow-2xs"
                    : "text-[#57534E]"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-[#D97706]" />
                <span>Maya · Ch. {mayaProgress}</span>
              </button>
              <button
                type="button"
                onClick={() => setMobilePane("leo")}
                className={`flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-[9px] text-xs font-semibold transition-all ${
                  mobilePane === "leo"
                    ? "bg-[#FFFDF9] text-[#1A1917] shadow-2xs"
                    : "text-[#57534E]"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-[#1D4ED8]" />
                <span>Leo · Ch. {leoProgress}</span>
                {leoWithheldCount > 0 && (
                  <span className="rounded-full bg-[#FEF3C7] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#92400E]">
                    {leoWithheldCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Loading Skeleton */}
          {loading ? (
            <div className="grid lg:grid-cols-2 lg:divide-x lg:divide-[#E8E1D7]">
              {[0, 1].map((col) => (
                <div key={col} className="space-y-4 p-6">
                  <div className="h-10 animate-pulse rounded-lg bg-[#F4EFE6]" />
                  <div className="h-8 w-2/3 animate-pulse rounded-lg bg-[#FAF7F2]" />
                  <div className="h-44 animate-pulse rounded-lg bg-[#FAF7F2]" />
                  <div className="h-32 animate-pulse rounded-lg bg-[#FAF7F2]" />
                </div>
              ))}
            </div>
          ) : (
            /* Seamless Dual-Page Spread with Single 1px Center Hairline */
            <div className="grid items-stretch lg:grid-cols-2 lg:divide-x lg:divide-[#E8E1D7]">
              {/* ============================================================
                  LEFT PAGE: MAYA LIN (LEADING READER — CH. 14)
                 ============================================================ */}
              <section
                aria-label="Maya Lin Reader Pane"
                data-testid="maya-pane"
                className={`flex flex-col ${
                  mobilePane === "maya" ? "flex" : "hidden lg:flex"
                }`}
              >
                {/* Reader Identity Band */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E1D7] px-6 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D97706]/30 bg-[#FEF3C7]/70 font-serif text-[13px] font-semibold text-[#92400E]">
                      ML
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-semibold text-[#1A1917]">
                        <span>Maya Lin</span>
                        <span className="font-normal text-[#8A8178]">·</span>
                        <span>
                          Ch. {mayaProgress} of {totalUnits}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8A8178]">
                        {mayaChapter.pageLabel} · {mayaPct}% Completed
                      </p>
                    </div>
                  </div>

                  <span className="rounded-full border border-[#E8E1D7] bg-[#FAF7F2] px-3 py-1 text-[11px] font-medium text-[#57534E]">
                    Current Progress · Leading Read
                  </span>
                </div>

                {/* Open-Book Manuscript + Tethered Marginalia Split */}
                <EditorialManuscriptPane
                  unitLabel="Chapter"
                  chapterNumber={safeMayaUnit}
                  totalUnits={totalUnits}
                  chapterTitle={mayaChapter.chapterTitle}
                  pageLabel={mayaChapter.pageLabel}
                  paragraphs={mayaChapter.paragraphs}
                  highlights={[
                    ...mayaChapter.highlights,
                    ...(mayaSelectedHighlight ? [mayaSelectedHighlight] : []),
                  ]}
                  canGoPrev={safeMayaUnit > 1}
                  canGoNext={safeMayaUnit < mayaProgress}
                  onPrevChapter={() =>
                    setMayaViewingUnit((u) => Math.max(1, u - 1))
                  }
                  onNextChapter={() =>
                    setMayaViewingUnit((u) => Math.min(mayaProgress, u + 1))
                  }
                  chapterList={mayaToc}
                  onSelectChapter={(u) => setMayaViewingUnit(u)}
                  onHighlightSelection={(snippet) =>
                    setMayaSelectedHighlight(snippet)
                  }
                  marginSlot={
                    <>
                      {/* Top Marginalia Notes */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-serif text-[14.5px] italic text-[#1A1917]">
                            Maya&apos;s Notes (Ch. {safeMayaUnit})
                          </h3>
                          <button
                            type="button"
                            onClick={() =>
                              setMayaShowAllNotes((prev) => !prev)
                            }
                            className="cursor-pointer font-mono text-[10px] text-[#8A8178] underline decoration-[#D6CCC0] underline-offset-2 hover:text-[#1A1917]"
                          >
                            {mayaShowAllNotes
                              ? `Ch. ${safeMayaUnit} only`
                              : `All (${mayaFeed?.unlockedReactions.length ?? 0})`}
                          </button>
                        </div>

                        {mayaToast && (
                          <div className="animate-banner-reveal flex items-center gap-1.5 rounded-lg border border-[#059669]/25 bg-[#ECFDF5] px-2.5 py-2 text-[11px] font-medium text-[#065F46]">
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                            <span>{mayaToast}</span>
                          </div>
                        )}

                        <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-0.5">
                          {mayaNotesForView.map((reaction, idx) => (
                            <MarginNoteCard
                              key={reaction.id}
                              reaction={reaction}
                              unitLabel={mayaFeed?.club.unitLabel ?? "Chapter"}
                              tethered={idx === 0 && !mayaShowAllNotes}
                              canToggleVerdict={reaction.kind === "THEORY"}
                              isUpdatingVerdict={
                                updatingVerdictId === reaction.id
                              }
                              onToggleVerdict={handleToggleVerdict}
                            />
                          ))}
                        </div>
                      </div>

                      {/* Docked Bottom Note Composer (matching Design Board 01) */}
                      <MarginNoteComposer
                        unitLabel={mayaFeed?.club.unitLabel ?? "Chapter"}
                        activeUnit={safeMayaUnit}
                        currentProgress={mayaProgress}
                        actorName="Maya"
                        actingUserId={mayaFeed?.membership.userId}
                        privacyNotice={
                          safeMayaUnit > leoProgress
                            ? `Hidden from Leo (Leo is at Chapter ${leoProgress})`
                            : `Visible to Leo (Leo caught up to Chapter ${leoProgress})`
                        }
                        selectedHighlight={mayaSelectedHighlight}
                        onClearHighlight={() => setMayaSelectedHighlight(null)}
                        checkpoints={mayaFeed?.checkpoints ?? []}
                        presetChips={MAYA_PRESET_CHIPS}
                        isSubmitting={isPostingMaya}
                        isSavingCheckpoint={isSavingMayaSeal}
                        error={mayaPostError}
                        onSubmit={handleMayaPost}
                        onSaveCheckpoint={handleMayaSaveCheckpoint}
                        onDeleteCheckpoint={handleMayaDeleteCheckpoint}
                      />
                    </>
                  }
                />
              </section>

              {/* ============================================================
                  RIGHT PAGE: LEO VANCE (PACED READER — CH. 6 → SCRUBBABLE)
                 ============================================================ */}
              <section
                aria-label="Leo Vance Reader Pane"
                data-testid="leo-pane"
                className={`flex flex-col ${
                  mobilePane === "leo" ? "flex" : "hidden lg:flex"
                }`}
              >
                {/* Reader Identity Band */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E1D7] px-6 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#1D4ED8]/25 bg-[#EFF6FF] font-serif text-[13px] font-semibold text-[#1D4ED8]">
                      LV
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-semibold text-[#1A1917]">
                        <span>Leo Vance</span>
                        <span className="font-normal text-[#8A8178]">·</span>
                        <span>
                          Ch. {leoProgress} of {totalUnits}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8A8178]">
                        {leoChapter.pageLabel} · {leoPct}% Completed
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {leoSealStatus?.mode === "broken" && (
                      <span
                        data-testid="sandbox-leo-broke-seal-badge"
                        className="inline-flex items-center gap-1 rounded-full border border-[#991B1B]/25 bg-[#FFF7ED] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#991B1B]"
                      >
                        <Eye className="h-2.5 w-2.5" />
                        Broke Seal (Ch. {leoSealStatus.unit})
                      </span>
                    )}
                    {leoSealStatus?.mode === "verified" && (
                      <span
                        data-testid="sandbox-leo-verified-badge"
                        className="inline-flex items-center gap-1 rounded-full border border-[#059669]/25 bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#065F46]"
                      >
                        <CheckCircle2 className="h-2.5 w-2.5 text-[#059669]" />
                        Verified Ch. {leoSealStatus.unit}
                      </span>
                    )}
                    <span className="rounded-full border border-[#E8E1D7] bg-[#FAF7F2] px-3 py-1 text-[11px] font-medium text-[#57534E]">
                      Paced Reading
                    </span>
                  </div>
                </div>

                {/* Full-Width Cobalt Bookmark Scrubber Rail */}
                <ProgressSlider
                  variant="flat"
                  hideVaults={true}
                  externalJump={leoExternalJump}
                  currentProgress={leoProgress}
                  totalUnits={totalUnits}
                  unitLabel={leoFeed?.club.unitLabel ?? "Chapter"}
                  lockedVaults={leoFeed?.lockedVaults ?? []}
                  checkpoints={leoFeed?.checkpoints ?? []}
                  checkpointPasses={leoFeed?.checkpointPasses ?? []}
                  members={leoFeed?.members ?? []}
                  actingUserId={leoFeed?.membership.userId}
                  accentColor="#1D4ED8"
                  isUpdating={isUpdatingLeo}
                  readerName="Leo"
                  onCommitProgress={(next) =>
                    void handleLeoProgressCommit(next)
                  }
                  onResolveCheckpoint={handleLeoResolveCheckpoint}
                />

                {/* Open-Book Manuscript (turns page as Leo scrubs!) + Shielded Margin & Wax-Seal Certificate */}
                <EditorialManuscriptPane
                  unitLabel="Chapter"
                  chapterNumber={leoProgress}
                  totalUnits={totalUnits}
                  chapterTitle={leoChapter.chapterTitle}
                  pageLabel={leoChapter.pageLabel}
                  paragraphs={leoChapter.paragraphs}
                  highlights={leoChapter.highlights}
                  canGoPrev={leoProgress > 1 && !isUpdatingLeo}
                  canGoNext={leoProgress < totalUnits && !isUpdatingLeo}
                  nextIsLocked={leoProgress < mayaProgress}
                  nextIsSealed={nextLeoSealedUnit === leoProgress + 1}
                  onPrevChapter={() => {
                    if (leoProgress > 1) triggerLeoJump(leoProgress - 1);
                  }}
                  onNextChapter={() => {
                    if (leoProgress < totalUnits) triggerLeoJump(leoProgress + 1);
                  }}
                  chapterList={leoToc}
                  onSelectChapter={(u) => triggerLeoJump(u)}
                  inlineLockedVaultLabel={
                    leoProgress < mayaProgress
                      ? `Locked Vault · Ch. ${leoProgress + 1}–${mayaProgress} Spoiler Protected (Maya's Progress)`
                      : null
                  }
                  onInlineVaultClick={() => {
                    if (nextLockedVaultUnit) {
                      triggerLeoJump(nextLockedVaultUnit);
                    }
                  }}
                  marginSlot={
                    <>
                      {/* Top Shielded Pill + Unlocked Notes */}
                      <div className="space-y-3">
                        {leoWithheldCount > 0 ? (
                          <button
                            type="button"
                            disabled={isUpdatingLeo}
                            onClick={() => {
                              if (nextLockedVaultUnit) {
                                triggerLeoJump(nextLockedVaultUnit);
                              }
                            }}
                            data-testid={`locked-vault-${nextLockedVaultUnit ?? 14}`}
                            className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#D97706]/30 bg-[#FEF3C7]/60 px-3 py-1.5 text-[11px] font-medium text-[#92400E] transition-colors hover:border-[#D97706] hover:bg-[#FEF3C7] disabled:opacity-50"
                          >
                            <Lock className="h-3 w-3 shrink-0 text-[#D97706]" />
                            <span>
                              {leoWithheldCount} Notes Shielded · Unlock at
                              Chapter {nextLockedVaultUnit ?? mayaProgress}
                            </span>
                          </button>
                        ) : (
                          <div className="flex items-center justify-center gap-1.5 rounded-full border border-[#059669]/25 bg-[#ECFDF5] px-3 py-1.5 text-[11px] font-medium text-[#065F46]">
                            <Unlock className="h-3 w-3 shrink-0 text-[#059669]" />
                            <span>All vaults unlocked through Ch. {leoProgress}</span>
                          </div>
                        )}

                        {unlockBanner && (
                          <div
                            data-testid="unlock-banner"
                            className="animate-banner-reveal flex items-center gap-1.5 rounded-lg border border-[#059669]/25 bg-[#ECFDF5] px-2.5 py-2 text-[11px] font-medium text-[#065F46]"
                          >
                            <Unlock className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                            <span>{unlockBanner}</span>
                          </div>
                        )}

                        {/* Unlocked Marginalia for Leo's Current Chapter */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-serif text-[13.5px] italic text-[#57534E]">
                              Unlocked Notes (Ch. {leoProgress})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setLeoShowAllNotes((prev) => !prev)
                              }
                              className="cursor-pointer font-mono text-[10px] text-[#8A8178] underline decoration-[#D6CCC0] underline-offset-2 hover:text-[#1A1917]"
                            >
                              {leoShowAllNotes
                                ? `Ch. ${leoProgress} only`
                                : `All (${leoFeed?.unlockedReactions.length ?? 0})`}
                            </button>
                          </div>

                          <div className="max-h-[220px] space-y-2 overflow-y-auto pr-0.5">
                            {leoNotesForView.map((reaction, idx) => (
                              <MarginNoteCard
                                key={reaction.id}
                                reaction={reaction}
                                unitLabel={leoFeed?.club.unitLabel ?? "Chapter"}
                                tethered={idx === 0 && !leoShowAllNotes}
                                isNewlyUnlocked={newlyUnlockedSet.has(
                                  reaction.id
                                )}
                                revealIndex={idx}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Docked Bottom Crimson Wax-Seal Proof-of-Read Certificate */}
                      <ProofOfReadCard
                        readerName="Leo"
                        currentUnit={leoProgress}
                        unitLabel="Chapter"
                        pageLabel={leoChapter.pageLabel}
                        statusMode={leoSealStatus?.mode ?? "verified"}
                        sealedAheadUnit={nextLeoSealedUnit}
                        brokenUnit={
                          leoSealStatus?.mode === "broken"
                            ? leoSealStatus.unit
                            : null
                        }
                        verifiedUnit={
                          leoSealStatus?.mode === "verified"
                            ? leoSealStatus.unit
                            : null
                        }
                        onUnsealAhead={(unit) => triggerLeoJump(unit)}
                      />
                    </>
                  }
                />
              </section>
            </div>
          )}
        </div>
      </main>

      <RlsProofDrawer
        feed={leoFeed}
        actorLabel="Leo"
        modeLabel="DUAL-PANE READING INTERFACE"
      />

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
