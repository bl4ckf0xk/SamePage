"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  Eye,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  PenLine,
  RefreshCw,
  Sparkles,
  Unlock,
  X,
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
import { RlsProofDrawer } from "@/components/RlsProofDrawer";
import { fetchWithWakeup } from "@/lib/fetch-with-wakeup";

const AVATAR_COLORS = [
  "#1D4ED8",
  "#D97706",
  "#059669",
  "#991B1B",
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

  // Join prompt state
  const [joinName, setJoinName] = useState("");
  const [joinColor, setJoinColor] = useState<string>("#1D4ED8");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Reading desk state
  const [viewingUnit, setViewingUnit] = useState<number | null>(null);
  const [showAllNotes, setShowAllNotes] = useState(false);
  const [selectedHighlight, setSelectedHighlight] = useState<string | null>(
    null
  );
  const [externalJump, setExternalJump] = useState<{
    unit: number;
    seq: number;
  } | null>(null);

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

  // Book upload & inline chapter excerpt state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [isUploadingBook, setIsUploadingBook] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editingPassage, setEditingPassage] = useState(false);
  const [passageTitle, setPassageTitle] = useState("");
  const [passageBody, setPassageBody] = useState("");

  // Chapter prose is fetched lazily (the feed only carries chapter metadata)
  const [proseCache, setProseCache] = useState<Record<number, string>>({});
  const proseInflightRef = useRef<Set<number>>(new Set());

  const triggerJump = (unit: number) => {
    setExternalJump((prev) => ({ unit, seq: (prev?.seq ?? 0) + 1 }));
  };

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
          `Waking up your reading room… retrying automatically (${attempt}/${max})`
        )
      );
      setWakingMessage(null);
      if (result.suggestedName) {
        setJoinName((prev) => prev || result.suggestedName);
      }
      setStatus(result.status);
      setFeed(result.feed);
      setError(result.error);
      if (result.feed) {
        setViewingUnit((prev) =>
          prev === null
            ? Math.max(1, result.feed!.membership.currentProgress)
            : Math.min(prev, Math.max(1, result.feed!.membership.currentProgress))
        );
      }
    } catch (err) {
      setStatus("error");
      setError(
        err instanceof Error ? err.message : "Unable to load club feed."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchFeedData]);

  // Silent refresh: updates the feed in place with NO full-page skeleton flash.
  const refreshFeedSilently = useCallback(async () => {
    try {
      const result = await fetchFeedData();
      if (result.status === "ok" && result.feed) {
        setFeed(result.feed);
      }
    } catch {
      // keep the current feed on transient errors
    }
  }, [fetchFeedData]);

  // Lazy-load prose for the chapter being read, and prefetch the next one
  useEffect(() => {
    if (!feed || viewingUnit === null) return;
    for (const u of [viewingUnit, viewingUnit + 1]) {
      const row = (feed.chapters ?? []).find((c) => c.progressUnit === u);
      if (!row || u > feed.membership.currentProgress) continue;
      if (proseCache[u] !== undefined || proseInflightRef.current.has(u)) {
        continue;
      }
      proseInflightRef.current.add(u);
      fetchWithWakeup(`/api/clubs/${encodeURIComponent(code)}/chapters/${u}`, {
        cache: "no-store",
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((d: { chapter?: { proseBody?: string } } | null) => {
          if (d?.chapter) {
            setProseCache((prev) => ({
              ...prev,
              [u]: d.chapter?.proseBody ?? "",
            }));
          }
        })
        .catch(() => undefined)
        .finally(() => {
          proseInflightRef.current.delete(u);
        });
    }
  }, [feed, viewingUnit, proseCache, code]);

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
        if (result.feed) {
          setViewingUnit(Math.max(1, result.feed.membership.currentProgress));
        }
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
    setViewingUnit(Math.max(1, nextFeed.membership.currentProgress));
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
            `Waking up your reading room… retrying (${attempt}/${max})`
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
    const snapshot = feed;
    const snapshotViewing = viewingUnit;
    setIsUpdatingProgress(true);
    setError(null);
    // Optimistic update: the page turns instantly; PostgreSQL confirms in the background.
    if (snapshot) {
      setFeed({
        ...snapshot,
        membership: { ...snapshot.membership, currentProgress: nextProgress },
        members: snapshot.members.map((m) =>
          m.userId === snapshot.membership.userId
            ? { ...m, currentProgress: nextProgress }
            : m
        ),
      });
      setViewingUnit(Math.max(1, nextProgress));
    }
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${encodeURIComponent(code)}/progress`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ currentProgress: nextProgress }),
          onWakingUp: (attempt, max) =>
            setWakingMessage(
              `Waking up your reading room… retrying (${attempt}/${max})`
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
      // Roll back the optimistic move
      if (snapshot) {
        setFeed(snapshot);
        setViewingUnit(snapshotViewing);
      }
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
              `Waking up your reading room… retrying (${attempt}/${max})`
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
          ? `Seal broken on ${unitLabel} ${payload.checkpointUnit} (logged on roster).`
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
        }
      );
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
        }
      );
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
    highlightQuote?: string | null;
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
        }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPostError(data.error || "Could not post note.");
        return false;
      }
      const created = (data as { reaction?: ReactionItem }).reaction;
      if (created) {
        // Append locally: no refetch and no skeleton flash
        setFeed((prev) =>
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
      } else {
        await refreshFeedSilently();
      }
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
        }
      );
      if (res.ok) {
        const d = (await res.json().catch(() => ({}))) as {
          reaction?: ReactionItem;
        };
        const updated = d.reaction;
        if (updated) {
          setFeed((prev) =>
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
        } else {
          await refreshFeedSilently();
        }
      }
    } finally {
      setUpdatingVerdictId(null);
    }
  };

  const handleBookFileUpload = async (file: File) => {
    if (isUploadingBook) return;
    setIsUploadingBook(true);
    setUploadError(null);
    setUploadSuccess(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetchWithWakeup(
        `/api/clubs/${encodeURIComponent(code)}/book`,
        {
          method: "POST",
          body: formData,
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        uploadedChapters?: number;
        storedInS3?: boolean;
        feed?: ClubFeedResponse;
        error?: string;
      };
      if (!res.ok || !data.feed) {
        setUploadError(data.error || "Failed to upload book.");
        return;
      }
      setFeed(data.feed);
      setProseCache({});
      setUploadSuccess(
        `Parsed ${data.uploadedChapters} chapters into PostgreSQL 17${
          data.storedInS3 ? " & archived original file in Amazon S3" : ""
        }.`
      );
      setTimeout(() => {
        setShowUploadModal(false);
        setUploadSuccess(null);
      }, 1500);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Network error uploading book."
      );
    } finally {
      setIsUploadingBook(false);
    }
  };

  const handleLoadSampleBook = async () => {
    if (isUploadingBook) return;
    setIsUploadingBook(true);
    setUploadError(null);
    setUploadSuccess(null);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${encodeURIComponent(code)}/book`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "load_sample" }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        uploadedChapters?: number;
        feed?: ClubFeedResponse;
        error?: string;
      };
      if (!res.ok || !data.feed) {
        setUploadError(data.error || "Failed to load sample book.");
        return;
      }
      setFeed(data.feed);
      setProseCache({});
      setShowUploadModal(false);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Network error loading sample."
      );
    } finally {
      setIsUploadingBook(false);
    }
  };

  const handleSaveInlinePassage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feed || isUploadingBook) return;
    const activeUnit = viewingUnit ?? Math.max(1, feed.membership.currentProgress);
    setIsUploadingBook(true);
    setUploadError(null);
    try {
      const res = await fetchWithWakeup(
        `/api/clubs/${encodeURIComponent(code)}/book`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "save_chapter",
            progressUnit: activeUnit,
            chapterTitle: passageTitle.trim() || `${feed.club.unitLabel} ${activeUnit}`,
            proseBody: passageBody.trim(),
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        feed?: ClubFeedResponse;
        error?: string;
      };
      if (!res.ok || !data.feed) {
        setUploadError(data.error || "Could not save chapter passage.");
        return;
      }
      setFeed(data.feed);
      setProseCache({});
      setEditingPassage(false);
      setPassageTitle("");
      setPassageBody("");
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Network error saving passage."
      );
    } finally {
      setIsUploadingBook(false);
    }
  };

  const newlyUnlockedSet = useMemo(
    () => new Set(newlyUnlockedIds),
    [newlyUnlockedIds]
  );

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

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-[1160px] flex-1 px-4 py-8 sm:px-6">
        {wakingMessage && (
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-[#D97706]/35 bg-[#FEF3C7] px-4 py-3 text-sm text-[#92400E]">
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-[#D97706]" />
            <span>{wakingMessage}</span>
          </div>
        )}
        <div className="h-[520px] animate-pulse rounded-[14px] border border-[#E8E1D7] bg-[#FFFDF9]" />
      </main>
    );
  }

  if (status === "unauthenticated") {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <div className="rounded-[14px] border border-[#E8E1D7] bg-[#FFFDF9] p-6 text-center shadow-xs sm:p-8">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#92400E]">
            <KeyRound className="h-6 w-6" />
          </span>
          <h1 className="font-serif text-2xl font-semibold text-[#1A1917]">
            Sign in to open club{" "}
            <span className="font-mono text-[#D97706]">{code}</span>
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            You&apos;ve been invited to a private spoiler-free reading room on
            SamePage. Sign in to join and protect your progress.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
            <Link
              href={`/login?next=${encodeURIComponent(`/club/${code}`)}`}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1A1917] px-5 py-2.5 text-sm font-medium text-[#FAF7F2] transition-colors hover:bg-[#D97706]"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign In / Join</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-[#E8E1D7] bg-[#FAF7F2] px-5 py-2.5 text-sm font-medium text-[#1A1917] hover:border-[#D97706]"
            >
              <span>Try Reading Room</span>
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
        <div className="rounded-[14px] border border-[#E8E1D7] bg-[#FFFDF9] p-6 shadow-xs sm:p-8">
          <div className="text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#92400E]">
              <BookOpen className="h-6 w-6" />
            </span>
            <h1 className="font-serif text-2xl font-semibold text-[#1A1917]">
              You&apos;ve been invited to join{" "}
              <span className="font-mono text-[#D97706]">{code}</span>
            </h1>
            <p className="mt-1.5 text-sm text-[#57534E]">
              Enter your display name to join at Chapter 1. PostgreSQL 17 RLS
              will shield every future note until you catch up.
            </p>
          </div>

          <form
            onSubmit={(e) => void handleJoinFromInvite(e)}
            className="mt-6 space-y-4"
          >
            <div>
              <label
                htmlFor="invite-display-name"
                className="mb-1.5 block text-xs font-semibold text-[#1A1917]"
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
                className="w-full rounded-xl border border-[#E8E1D7] bg-[#FAF7F2]/60 px-3.5 py-2.5 text-sm text-[#1A1917] focus:border-[#D97706] focus:bg-[#FFFDF9] focus:outline-none"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-[#1A1917]">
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
                        ? "border-[#1A1917] ring-2 ring-[#FEF3C7]"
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
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1A1917] px-4 py-2.5 text-sm font-semibold text-[#FAF7F2] transition-colors hover:bg-[#D97706] disabled:opacity-60"
            >
              {joining ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              <span>{joining ? "Joining…" : "Join Club at Chapter 1"}</span>
            </button>
          </form>
        </div>
      </main>
    );
  }

  if (status === "error" || !feed) {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <div className="rounded-[14px] border border-[#B91C1C]/30 bg-[#FEF2F2] p-6 text-center text-[#991B1B]">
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
  } = feed;
  const chapters = feed.chapters ?? [];
  const activeUnit = Math.max(
    1,
    Math.min(viewingUnit ?? membership.currentProgress, Math.max(1, membership.currentProgress))
  );
  const shortUnit =
    club.unitLabel === "Chapter"
      ? "Ch."
      : club.unitLabel === "Episode"
        ? "Ep."
        : club.unitLabel;

  const pct = Math.round((membership.currentProgress / club.totalUnits) * 100);
  const activeChapterRow =
    chapters.find((c) => c.progressUnit === activeUnit) ?? null;
  const paragraphs = activeChapterRow
    ? (proseCache[activeUnit] ?? activeChapterRow.proseBody ?? "")
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];
  const isLoadingProse =
    Boolean(activeChapterRow) &&
    proseCache[activeUnit] === undefined &&
    !activeChapterRow?.proseBody;

  const leaderMember = members[0] ?? membership;
  const isLeading = membership.currentProgress >= leaderMember.currentProgress;
  const behindReaders = members.filter(
    (m) => m.userId !== membership.userId && m.currentProgress < activeUnit
  );

  const myBroken = memberSealBadges.brokenMap.get(membership.userId) ?? [];
  const myVerified = memberSealBadges.verifiedMap.get(membership.userId) ?? [];
  const mySealStatus: "broken" | "verified" | "sealed" =
    myBroken.length > 0 ? "broken" : "verified";

  let maxPassedUnit = 0;
  for (const p of checkpointPasses) {
    if (p.userId === membership.userId && p.progressUnit > maxPassedUnit) {
      maxPassedUnit = p.progressUnit;
    }
  }
  const nextSealedAhead =
    checkpoints
      .filter(
        (cp) =>
          cp.progressUnit > membership.currentProgress &&
          cp.createdBy !== membership.userId &&
          cp.progressUnit > maxPassedUnit
      )
      .sort((a, b) => a.progressUnit - b.progressUnit)[0]?.progressUnit ?? null;

  const withheldCount = feed.rlsProof.lockedRowsWithheldByPostgres;
  const nextLockedUnit =
    lockedVaults.length > 0
      ? lockedVaults[0].progressUnit
      : nextSealedAhead;

  const sortedReactions = [...feed.unlockedReactions].sort((a, b) => {
    if (b.progressUnit !== a.progressUnit) {
      return b.progressUnit - a.progressUnit;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  const visibleMarginNotes = showAllNotes
    ? sortedReactions
    : sortedReactions.filter((r) => r.progressUnit === activeUnit);

  const chapterQuotesForFolio = sortedReactions.filter(
    (r) => r.progressUnit === activeUnit && r.kind === "QUOTE"
  );

  const highlightsForPage = [
    ...visibleMarginNotes
      .map((r) => r.highlightQuote)
      .filter((q): q is string => Boolean(q)),
    ...(selectedHighlight ? [selectedHighlight] : []),
  ];

  const myInitials = membership.displayName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex flex-1 flex-col pb-20">
      <main className="mx-auto w-full max-w-[1160px] flex-1 px-4 pt-4 sm:px-6 sm:pt-5">
        {error && (
          <div className="mb-3 flex items-center gap-2 rounded-[10px] border border-[#B91C1C]/30 bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#991B1B]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* DIRECTION A: SINGLE-READER EDITORIAL READING ROOM SHEET */}
        <div className="overflow-hidden rounded-[14px] border border-[#E8E1D7] bg-[#FFFDF9] shadow-[0_14px_40px_-20px_rgba(28,25,23,0.14)]">
          {/* Masthead Band 1 */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E8E1D7] px-4 py-2.5 sm:px-6">
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/clubs"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#8A8178] transition-colors hover:text-[#1A1917]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Clubs</span>
              </Link>
              <span className="text-[#E8E1D7]">|</span>
              <span className="inline-flex items-center gap-1.5 font-serif text-[15px] font-medium text-[#1A1917]">
                <BookOpen className="h-4 w-4 text-[#57534E]" strokeWidth={1.7} />
                {club.title}
              </span>
              {club.authorOrCreator && (
                <span className="hidden text-xs text-[#8A8178] sm:inline">
                  · {club.authorOrCreator}
                </span>
              )}
              <button
                type="button"
                onClick={() => void handleCopyInviteLink()}
                data-testid="copy-invite-link-btn"
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E8E1D7] bg-[#FAF7F2] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#57534E] transition-colors hover:border-[#D97706]/50 hover:text-[#1A1917]"
              >
                {copiedInvite ? (
                  <>
                    <Check className="h-3 w-3 text-[#059669]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>{club.inviteCode}</span>
                  </>
                )}
              </button>
            </div>

            <div className="hidden items-center gap-2 font-mono text-[10px] font-medium tracking-[0.06em] text-[#1A1917] lg:flex">
              <span className="h-2 w-2 rounded-full bg-[#059669]" />
              <span>READING ROOM // SYNCHRONIZED MEMBER VIEW</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setUploadError(null);
                  setShowUploadModal(true);
                }}
                data-testid="open-upload-book-btn"
                className="inline-flex min-h-[30px] cursor-pointer items-center gap-1.5 rounded-md border border-[#E8E1D7] bg-[#FAF7F2] px-2.5 text-[11px] font-medium text-[#1A1917] transition-colors hover:border-[#D97706]/60 hover:bg-[#FEF3C7]/40"
              >
                <CloudUpload className="h-3.5 w-3.5 text-[#D97706]" />
                <span>
                  {chapters.length > 0 ? "Book File" : "Upload Book"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowFinaleModal(true)}
                data-testid="club-finale-modal-btn"
                className="inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-md border border-[#E8E1D7] bg-[#FAF7F2] px-2.5 text-[11px] font-medium text-[#57534E] transition-colors hover:border-[#D6CCC0] hover:text-[#1A1917]"
              >
                <ImageIcon className="h-3.5 w-3.5 text-[#D97706]" />
                <span className="hidden sm:inline">Finale Card</span>
              </button>
            </div>
          </div>

          {/* Masthead Band 2: Running Header & Fellow Readers Progress Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E1D7] bg-[#FAF7F2]/55 px-4 py-2 sm:px-6">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[#8A8178]">
              <span>
                {membership.displayName} · {club.unitLabel} {activeUnit}
              </span>
              {club.bookFilename && (
                <>
                  <span className="text-[#D6CCC0]">·</span>
                  <span className="normal-case tracking-normal text-[#57534E]">
                    {club.bookFilename}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {members.map((m) => {
                const isMe = m.userId === membership.userId;
                const broken = memberSealBadges.brokenMap.get(m.userId) ?? [];
                const verified =
                  memberSealBadges.verifiedMap.get(m.userId) ?? [];
                return (
                  <span
                    key={m.id}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] ${
                      isMe
                        ? "border-[#1D4ED8]/30 bg-[#EFF6FF] font-medium text-[#1D4ED8]"
                        : "border-[#E8E1D7] bg-[#FFFDF9] text-[#57534E]"
                    }`}
                  >
                    <span>{m.displayName.split(" ")[0]}</span>
                    <span className="font-mono text-[10px]">
                      {shortUnit} {m.currentProgress}
                    </span>
                    {broken.length > 0 && (
                      <Eye
                        data-testid={`roster-broke-seal-${m.userId}`}
                        className="h-2.5 w-2.5 text-[#991B1B]"
                      />
                    )}
                    {broken.length === 0 && verified.length > 0 && (
                      <CheckCircle2
                        data-testid={`roster-verified-seal-${m.userId}`}
                        className="h-2.5 w-2.5 text-[#059669]"
                      />
                    )}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Single-Reader Identity Band */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E1D7] px-6 py-3.5">
            <div className="flex items-center gap-3">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-black/10 font-serif text-[13px] font-semibold text-white"
                style={{ backgroundColor: membership.avatarColor }}
              >
                {myInitials}
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold text-[#1A1917]">
                  <span>{membership.displayName}</span>
                  <span className="font-normal text-[#8A8178]">·</span>
                  <span>
                    {shortUnit} {membership.currentProgress} of{" "}
                    {club.totalUnits}
                  </span>
                </div>
                <p className="text-[11px] text-[#8A8178]">
                  {activeChapterRow?.pageLabel
                    ? `${activeChapterRow.pageLabel} · `
                    : ""}
                  {pct}% Completed · Spoiler Shield STRICT [ON]
                </p>
              </div>
            </div>

            <span className="rounded-full border border-[#E8E1D7] bg-[#FAF7F2] px-3 py-1 text-[11px] font-medium text-[#57534E]">
              {isLeading ? "Current Progress · Leading Read" : "Paced Reading"}
            </span>
          </div>

          {/* Full-Width Cobalt Bookmark Scrubber Rail */}
          <ProgressSlider
            variant="flat"
            hideVaults={true}
            externalJump={externalJump}
            currentProgress={membership.currentProgress}
            totalUnits={club.totalUnits}
            unitLabel={club.unitLabel}
            lockedVaults={lockedVaults}
            checkpoints={checkpoints}
            checkpointPasses={checkpointPasses}
            members={members}
            actingUserId={membership.userId}
            accentColor="#1D4ED8"
            isUpdating={isUpdatingProgress}
            readerName={membership.displayName.split(" ")[0]}
            onCommitProgress={(next) => void handleCommitProgress(next)}
            onResolveCheckpoint={handleResolveCheckpoint}
          />

          {/* SINGLE-PERSON EDITORIAL MANUSCRIPT + MARGINALIA SPLIT */}
          <EditorialManuscriptPane
            unitLabel={club.unitLabel}
            chapterNumber={activeUnit}
            totalUnits={club.totalUnits}
            chapterTitle={
              activeChapterRow?.chapterTitle ||
              `${club.title} — ${club.unitLabel} ${activeUnit}`
            }
            pageLabel={activeChapterRow?.pageLabel}
            paragraphs={paragraphs}
            highlights={highlightsForPage}
            canGoPrev={activeUnit > 1}
            canGoNext={activeUnit < club.totalUnits}
            nextIsLocked={activeUnit >= membership.currentProgress}
            nextIsSealed={nextSealedAhead === activeUnit + 1}
            enableKeyboardNav={true}
            chapterList={Array.from(
              { length: club.totalUnits },
              (_, idx) => {
                const u = idx + 1;
                const chRow = chapters.find((c) => c.progressUnit === u);
                const isSealed =
                  u > membership.currentProgress &&
                  checkpoints.some(
                    (cp) =>
                      cp.progressUnit === u &&
                      cp.createdBy !== membership.userId &&
                      cp.progressUnit > maxPassedUnit
                  );
                return {
                  unit: u,
                  title: chRow?.chapterTitle || `${club.unitLabel} ${u}`,
                  isLocked: u > membership.currentProgress,
                  isSealed,
                };
              }
            )}
            onSelectChapter={(u) => {
              if (u <= membership.currentProgress) {
                setViewingUnit(u);
              } else {
                triggerJump(u);
              }
            }}
            onPrevChapter={() =>
              setViewingUnit(Math.max(1, activeUnit - 1))
            }
            onNextChapter={() => {
              if (activeUnit < membership.currentProgress) {
                setViewingUnit(activeUnit + 1);
              } else if (activeUnit < club.totalUnits) {
                triggerJump(activeUnit + 1);
              }
            }}
            onHighlightSelection={(snippet) => setSelectedHighlight(snippet)}
            isLoadingProse={isLoadingProse}
            inlineLockedVaultLabel={
              !isLeading && leaderMember.currentProgress > membership.currentProgress
                ? `Locked Vault · ${shortUnit} ${membership.currentProgress + 1}–${leaderMember.currentProgress} Spoiler Protected (${leaderMember.displayName.split(" ")[0]}'s Progress)`
                : null
            }
            onInlineVaultClick={() => {
              if (nextLockedUnit) triggerJump(nextLockedUnit);
            }}
            emptyFolioSlot={
              <div className="space-y-5">
                {/* Render any QUOTE notes for this chapter as literary pull-quotes */}
                {chapterQuotesForFolio.length > 0 ? (
                  <div className="space-y-4 font-serif text-[16px] leading-[1.72] text-[#1A1917]">
                    {chapterQuotesForFolio.map((q, idx) => (
                      <p
                        key={q.id}
                        className={idx === 0 ? "editorial-dropcap" : ""}
                      >
                        <mark className="editorial-highlight text-[#1A1917]">
                          {q.body}
                        </mark>
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="editorial-dropcap font-serif text-[16px] leading-[1.72] text-[#57534E]">
                    This reading desk is ready for {club.unitLabel}{" "}
                    {activeUnit} of{" "}
                    <span className="italic text-[#1A1917]">{club.title}</span>.
                    Upload a DRM-free book file (`.epub`, `.txt`, or `.md`) to
                    archive in Amazon S3 and typeset every chapter right here—or
                    keep reading your physical copy in Companion Mode while
                    highlighting favorite quotes in the margin.
                  </p>
                )}

                {/* Inline Locked Vault Callout if teammates are ahead */}
                {!isLeading &&
                  leaderMember.currentProgress > membership.currentProgress && (
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          if (nextLockedUnit) triggerJump(nextLockedUnit);
                        }}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#D97706]/30 bg-[#FEF3C7]/70 px-3.5 py-1.5 text-[11.5px] font-medium text-[#92400E] hover:border-[#D97706]"
                      >
                        <Lock className="h-3 w-3 text-[#D97706]" />
                        <span>
                          Locked Vault · {shortUnit}{" "}
                          {membership.currentProgress + 1}–
                          {leaderMember.currentProgress} Spoiler Protected (
                          {leaderMember.displayName.split(" ")[0]}&apos;s
                          Progress)
                        </span>
                      </button>
                    </div>
                  )}

                {/* Quiet Editorial Action Strip (No heavy stacked cards) */}
                {!editingPassage ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#E8E1D7] pt-4">
                    <button
                      type="button"
                      onClick={() => setShowUploadModal(true)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#1A1917] bg-[#1A1917] px-3.5 py-1.5 text-xs font-medium text-[#FAF7F2] transition-colors hover:border-[#D97706] hover:bg-[#D97706]"
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      <span>Upload Book (.epub / .txt)</span>
                    </button>
                    <button
                      type="button"
                      disabled={isUploadingBook}
                      onClick={() => void handleLoadSampleBook()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E8E1D7] bg-[#FAF7F2] px-3.5 py-1.5 text-xs font-medium text-[#57534E] transition-colors hover:border-[#D97706]/50 hover:text-[#1A1917] disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#D97706]" />
                      <span>Load Sample Mini-Book</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPassageTitle(`${club.unitLabel} ${activeUnit}`);
                        setEditingPassage(true);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E8E1D7] bg-[#FFFDF9] px-3.5 py-1.5 text-xs font-medium text-[#57534E] transition-colors hover:border-[#D6CCC0] hover:text-[#1A1917]"
                    >
                      <PenLine className="h-3.5 w-3.5" />
                      <span>Paste {shortUnit} {activeUnit} Passage</span>
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => void handleSaveInlinePassage(e)}
                    className="space-y-2.5 border-t border-[#E8E1D7] pt-4"
                  >
                    <input
                      type="text"
                      value={passageTitle}
                      onChange={(e) => setPassageTitle(e.target.value)}
                      placeholder={`${club.unitLabel} ${activeUnit} title…`}
                      className="w-full rounded-lg border border-[#E8E1D7] bg-[#FAF7F2]/60 px-3 py-2 font-serif text-base text-[#1A1917] focus:border-[#D97706] focus:bg-[#FFFDF9] focus:outline-none"
                    />
                    <textarea
                      rows={5}
                      value={passageBody}
                      onChange={(e) => setPassageBody(e.target.value)}
                      placeholder="Paste a chapter excerpt, epigraph, or reading passage…"
                      className="w-full rounded-lg border border-[#E8E1D7] bg-[#FAF7F2]/60 px-3 py-2 font-serif text-sm leading-relaxed text-[#1A1917] focus:border-[#D97706] focus:bg-[#FFFDF9] focus:outline-none"
                    />
                    {uploadError && (
                      <p className="text-xs font-medium text-[#B91C1C]">
                        {uploadError}
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={isUploadingBook}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#1A1917] px-4 py-1.5 text-xs font-medium text-[#FAF7F2] hover:bg-[#D97706] disabled:opacity-50"
                      >
                        {isUploadingBook && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        <span>Save Passage</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPassage(false)}
                        className="cursor-pointer rounded-full px-3 py-1.5 text-xs text-[#8A8178] hover:text-[#1A1917]"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            }
            marginSlot={
              <>
                {/* Top Shielded Vault Pill + Chapter Marginalia */}
                <div className="space-y-3">
                  {withheldCount > 0 && (
                    <button
                      type="button"
                      disabled={isUpdatingProgress}
                      onClick={() => {
                        if (nextLockedUnit) triggerJump(nextLockedUnit);
                      }}
                      data-testid={`locked-vault-${nextLockedUnit ?? membership.currentProgress + 1}`}
                      className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#D97706]/30 bg-[#FEF3C7]/60 px-3 py-1.5 text-[11px] font-medium text-[#92400E] transition-colors hover:border-[#D97706] hover:bg-[#FEF3C7]"
                    >
                      <Lock className="h-3 w-3 shrink-0 text-[#D97706]" />
                      <span>
                        {withheldCount} Notes Shielded · Unlock at {shortUnit}{" "}
                        {nextLockedUnit}
                      </span>
                    </button>
                  )}

                  {unlockBanner && (
                    <div
                      data-testid="club-unlock-banner"
                      className="animate-banner-reveal flex items-center gap-1.5 rounded-lg border border-[#059669]/25 bg-[#ECFDF5] px-2.5 py-2 text-[11px] font-medium text-[#065F46]"
                    >
                      <Unlock className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                      <span>{unlockBanner}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-[14.5px] italic text-[#1A1917]">
                      {showAllNotes
                        ? `All Unlocked Notes (${sortedReactions.length})`
                        : `${club.unitLabel} ${activeUnit} Notes`}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAllNotes((prev) => !prev)}
                      className="cursor-pointer font-mono text-[10px] text-[#8A8178] underline decoration-[#D6CCC0] underline-offset-2 hover:text-[#1A1917]"
                    >
                      {showAllNotes
                        ? `${shortUnit} ${activeUnit} only`
                        : `All (${sortedReactions.length})`}
                    </button>
                  </div>

                  {visibleMarginNotes.length === 0 ? (
                    <p className="rounded-[10px] border border-dashed border-[#D6CCC0] bg-[#FFFDF9]/60 px-3.5 py-4 text-center text-xs text-[#8A8178]">
                      No notes on {club.unitLabel} {activeUnit} yet. Highlight a
                      sentence on the page or draft a note below.
                    </p>
                  ) : (
                    <div className="max-h-[280px] space-y-2.5 overflow-y-auto pr-0.5">
                      {visibleMarginNotes.map((reaction, idx) => (
                        <MarginNoteCard
                          key={reaction.id}
                          reaction={reaction}
                          unitLabel={club.unitLabel}
                          tethered={idx === 0 && !showAllNotes}
                          isNewlyUnlocked={newlyUnlockedSet.has(reaction.id)}
                          revealIndex={idx}
                          canToggleVerdict={reaction.kind === "THEORY"}
                          isUpdatingVerdict={updatingVerdictId === reaction.id}
                          onToggleVerdict={handleToggleVerdict}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Docked Bottom Note Composer + Proof-of-Read Wax-Seal Card */}
                <div className="space-y-3">
                  <MarginNoteComposer
                    unitLabel={club.unitLabel}
                    activeUnit={activeUnit}
                    currentProgress={membership.currentProgress}
                    actorName={membership.displayName.split(" ")[0]}
                    actingUserId={membership.userId}
                    privacyNotice={
                      behindReaders.length > 0
                        ? `Hidden from ${behindReaders.length} ${
                            behindReaders.length === 1 ? "reader" : "readers"
                          } behind ${shortUnit} ${activeUnit}`
                        : `Visible to readers at or past ${shortUnit} ${activeUnit}`
                    }
                    selectedHighlight={selectedHighlight}
                    onClearHighlight={() => setSelectedHighlight(null)}
                    checkpoints={checkpoints}
                    isSubmitting={isPosting}
                    isSavingCheckpoint={isSavingCheckpoint}
                    error={postError}
                    onSubmit={handlePostReaction}
                    onSaveCheckpoint={handleSaveCheckpoint}
                    onDeleteCheckpoint={handleDeleteCheckpoint}
                  />

                  <ProofOfReadCard
                    readerName={membership.displayName.split(" ")[0]}
                    currentUnit={membership.currentProgress}
                    unitLabel={club.unitLabel}
                    pageLabel={activeChapterRow?.pageLabel}
                    statusMode={mySealStatus}
                    sealedAheadUnit={nextSealedAhead}
                    brokenUnit={
                      myBroken.length > 0 ? myBroken[myBroken.length - 1] : null
                    }
                    verifiedUnit={
                      myVerified.length > 0
                        ? myVerified[myVerified.length - 1]
                        : null
                    }
                    onUnsealAhead={(unit) => triggerJump(unit)}
                  />
                </div>
              </>
            }
          />
        </div>
      </main>

      {/* Book Upload Modal (Amazon S3 Archive + EPUB/TXT/MD Parser) */}
      {showUploadModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-book-heading"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1917]/55 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-[14px] border border-[#E8E1D7] bg-[#FFFDF9] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="upload-book-heading"
                  className="font-serif text-xl font-semibold text-[#1A1917]"
                >
                  Upload Book to Reading Room
                </h2>
                <p className="mt-0.5 text-xs text-[#57534E]">
                  Chapters are parsed into PostgreSQL 17 (RLS-protected) and
                  archived in Amazon S3.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="cursor-pointer rounded-md p-1 text-[#8A8178] hover:bg-[#FAF7F2] hover:text-[#1A1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* S3 Integration Status Pill */}
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#E8E1D7] bg-[#FAF7F2] px-3 py-2 font-mono text-[10.5px]">
              <span
                className={`h-2 w-2 rounded-full ${
                  feed.s3Configured ? "bg-[#059669]" : "bg-[#D97706]"
                }`}
              />
              <span className="text-[#57534E]">
                {feed.s3Configured
                  ? "Amazon S3 Integration Connected · Raw file archival active"
                  : "Postgres Chapter Parser Active · Connect S3 bucket to archive raw files"}
              </span>
            </div>

            <div
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#D6CCC0] bg-[#FAF7F2]/60 px-4 py-7 text-center transition-colors hover:border-[#D97706] hover:bg-[#FEF3C7]/25"
            >
              {isUploadingBook ? (
                <Loader2 className="h-7 w-7 animate-spin text-[#D97706]" />
              ) : (
                <CloudUpload className="h-7 w-7 text-[#D97706]" />
              )}
              <p className="mt-2 text-xs font-semibold text-[#1A1917]">
                {isUploadingBook
                  ? "Archiving & parsing chapters…"
                  : "Choose DRM-free .epub, .txt, or .md file"}
              </p>
              <p className="mt-0.5 text-[11px] text-[#8A8178]">
                Up to 5 MB · Auto-splits chapters with drop-cap typesetting
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".epub,.txt,.md,application/epub+zip,text/plain,text/markdown"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleBookFileUpload(f);
                  e.target.value = "";
                }}
              />
            </div>

            {uploadError && (
              <p className="mt-3 rounded-lg bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]">
                {uploadError}
              </p>
            )}

            {uploadSuccess && (
              <p className="mt-3 rounded-lg bg-[#ECFDF5] px-3 py-2 text-xs font-medium text-[#065F46]">
                {uploadSuccess}
              </p>
            )}

            <div className="mt-4 border-t border-[#E8E1D7] pt-3.5">
              <button
                type="button"
                disabled={isUploadingBook}
                onClick={() => void handleLoadSampleBook()}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[#E8E1D7] bg-[#FAF7F2] px-4 py-2 text-xs font-medium text-[#1A1917] transition-colors hover:border-[#D97706]/60 hover:bg-[#FEF3C7]/40 disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5 text-[#D97706]" />
                <span>
                  Load Sample Mini-Book (The Glass Lighthouse · 20 Ch.)
                </span>
              </button>
              <p className="mt-2 text-center text-[10px] text-[#8A8178]">
                Upload only DRM-free, public-domain, or author-permitted texts
                for your private club.
              </p>
            </div>
          </div>
        </div>
      )}

      <RlsProofDrawer
        feed={feed}
        actorLabel={membership.displayName.split(" ")[0]}
        modeLabel="SINGLE-READER EDITORIAL VIEW"
      />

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
