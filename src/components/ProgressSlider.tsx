"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Eye,
  HelpCircle,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  ChapterCheckpoint,
  CheckpointPass,
  ClubMember,
  LockedVault,
} from "@/lib/validation";
import { WaxSealEmblem } from "@/components/WaxSealEmblem";

export interface ResolveCheckpointPayload {
  checkpointUnit: number;
  targetProgress: number;
  answer?: string;
  breakSeal?: boolean;
}

export interface ResolveCheckpointOutcome {
  passed: boolean;
  reason?: string;
}

interface ProgressSliderProps {
  currentProgress: number;
  totalUnits: number;
  unitLabel: string;
  lockedVaults: LockedVault[];
  checkpoints?: ChapterCheckpoint[];
  checkpointPasses?: CheckpointPass[];
  members?: ClubMember[];
  actingUserId?: string;
  accentColor?: string;
  disabled?: boolean;
  isUpdating?: boolean;
  readerName?: string;
  variant?: "card" | "flat";
  hideVaults?: boolean;
  externalJump?: { unit: number; seq: number } | null;
  onCommitProgress: (nextProgress: number) => void;
  onResolveCheckpoint?: (
    payload: ResolveCheckpointPayload
  ) => Promise<ResolveCheckpointOutcome>;
}

export function ProgressSlider({
  currentProgress,
  totalUnits,
  unitLabel,
  lockedVaults,
  checkpoints = [],
  checkpointPasses = [],
  members = [],
  actingUserId,
  accentColor = "#1D4ED8",
  disabled = false,
  isUpdating = false,
  readerName,
  variant = "card",
  hideVaults = false,
  externalJump = null,
  onCommitProgress,
  onResolveCheckpoint,
}: ProgressSliderProps) {
  const [prevProgress, setPrevProgress] = useState(currentProgress);
  const [draftProgress, setDraftProgress] = useState(currentProgress);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommittedRef = useRef(currentProgress);
  const lastExternalSeqRef = useRef<number>(0);

  // Active Wax-Sealed Gate challenge state
  const [activeChallenge, setActiveChallenge] = useState<{
    checkpoint: ChapterCheckpoint;
    targetProgress: number;
  } | null>(null);
  const [answerInput, setAnswerInput] = useState("");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [challengeError, setChallengeError] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [showStuckBypass, setShowStuckBypass] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);

  if (prevProgress !== currentProgress) {
    setPrevProgress(currentProgress);
    setDraftProgress(currentProgress);
  }

  useEffect(() => {
    lastCommittedRef.current = currentProgress;
  }, [currentProgress]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const maxPassedCheckpointUnit = useMemo(() => {
    if (!actingUserId) return 0;
    let maxUnit = 0;
    for (const p of checkpointPasses) {
      if (p.userId === actingUserId && p.progressUnit > maxUnit) {
        maxUnit = p.progressUnit;
      }
    }
    return maxUnit;
  }, [actingUserId, checkpointPasses]);

  const checkpointByUnit = useMemo(() => {
    const map = new Map<number, ChapterCheckpoint>();
    for (const cp of checkpoints) {
      map.set(cp.progressUnit, cp);
    }
    return map;
  }, [checkpoints]);

  const isCheckpointUnpassed = (cp: ChapterCheckpoint): boolean => {
    if (actingUserId && cp.createdBy === actingUserId) return false;
    return cp.progressUnit > maxPassedCheckpointUnit;
  };

  const findTargetGate = (targetVal: number): ChapterCheckpoint | null => {
    if (!onResolveCheckpoint || targetVal <= currentProgress) return null;
    let highest: ChapterCheckpoint | null = null;
    for (const cp of checkpoints) {
      if (
        cp.progressUnit > currentProgress &&
        cp.progressUnit <= targetVal &&
        isCheckpointUnpassed(cp)
      ) {
        if (!highest || cp.progressUnit > highest.progressUnit) {
          highest = cp;
        }
      }
    }
    return highest;
  };

  const openChallengeForTarget = (
    gate: ChapterCheckpoint,
    targetVal: number
  ) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setDraftProgress(lastCommittedRef.current);
    setActiveChallenge((prev) => {
      if (prev?.checkpoint.id !== gate.id) {
        setAnswerInput("");
        setFailedAttempts(0);
        setChallengeError(null);
        setShowHint(false);
        setShowStuckBypass(false);
      }
      return { checkpoint: gate, targetProgress: targetVal };
    });
  };

  const commitIfChanged = (value: number) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const clamped = Math.max(1, Math.min(totalUnits, Math.round(value)));
    const gate = findTargetGate(clamped);
    if (gate) {
      openChallengeForTarget(gate, clamped);
      return;
    }
    setActiveChallenge(null);
    if (clamped !== lastCommittedRef.current) {
      lastCommittedRef.current = clamped;
      onCommitProgress(clamped);
    }
  };

  const handleSliderChange = (nextVal: number) => {
    setDraftProgress(nextVal);
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      commitIfChanged(nextVal);
    }, 180);
  };

  const handleVaultClick = (targetUnit: number) => {
    if (disabled || isUpdating || isVerifying) return;
    const gate = findTargetGate(targetUnit);
    if (gate) {
      openChallengeForTarget(gate, targetUnit);
      return;
    }
    setDraftProgress(targetUnit);
    commitIfChanged(targetUnit);
  };

  useEffect(() => {
    if (!externalJump || externalJump.seq === lastExternalSeqRef.current) {
      return;
    }
    lastExternalSeqRef.current = externalJump.seq;
    handleVaultClick(externalJump.unit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalJump]);

  const handleVerifyAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChallenge || !onResolveCheckpoint || isVerifying) return;
    const trimmed = answerInput.trim();
    if (!trimmed) {
      setChallengeError("Type a short answer to verify your progress.");
      setShakeKey((k) => k + 1);
      return;
    }

    setIsVerifying(true);
    setChallengeError(null);
    try {
      const outcome = await onResolveCheckpoint({
        checkpointUnit: activeChallenge.checkpoint.progressUnit,
        targetProgress: activeChallenge.targetProgress,
        answer: trimmed,
        breakSeal: false,
      });

      if (outcome.passed) {
        setActiveChallenge(null);
        setAnswerInput("");
        setFailedAttempts(0);
      } else {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        setShakeKey((k) => k + 1);
        setChallengeError(
          outcome.reason === "RATE_LIMITED"
            ? "Too many wrong guesses in 5 minutes. Wait a few minutes or use 'Break Seal & Peek' below."
            : nextAttempts >= 2
              ? "Still doesn't match the wax seal. Check the hint or use 'Break Seal & Peek' below."
              : "Doesn't match the author's seal yet — case, punctuation & 'a/the' are ignored."
        );
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleBreakSeal = async () => {
    if (!activeChallenge || !onResolveCheckpoint || isVerifying) return;
    setIsVerifying(true);
    setChallengeError(null);
    try {
      const outcome = await onResolveCheckpoint({
        checkpointUnit: activeChallenge.checkpoint.progressUnit,
        targetProgress: activeChallenge.targetProgress,
        breakSeal: true,
      });
      if (outcome.passed) {
        setActiveChallenge(null);
        setAnswerInput("");
        setFailedAttempts(0);
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const unitToPct = (u: number) =>
    totalUnits <= 1
      ? 100
      : Math.max(0, Math.min(100, ((u - 1) / (totalUnits - 1)) * 100));

  const pct = unitToPct(draftProgress);
  const clampedCalloutPct = Math.max(14, Math.min(86, pct));
  const totalLocked = lockedVaults.reduce((sum, v) => sum + v.lockedCount, 0);
  const shortUnit =
    unitLabel === "Chapter"
      ? "Ch."
      : unitLabel === "Episode"
        ? "Ep."
        : unitLabel;

  const railMilestones = useMemo(() => {
    const map = new Map<
      number,
      {
        progressUnit: number;
        lockedCount: number;
        checkpoint: ChapterCheckpoint | null;
        isSealedForMe: boolean;
      }
    >();
    for (const v of lockedVaults) {
      const cp = checkpointByUnit.get(v.progressUnit) ?? null;
      map.set(v.progressUnit, {
        progressUnit: v.progressUnit,
        lockedCount: v.lockedCount,
        checkpoint: cp,
        isSealedForMe: cp ? isCheckpointUnpassed(cp) : false,
      });
    }
    for (const cp of checkpoints) {
      if (cp.progressUnit > currentProgress && !map.has(cp.progressUnit)) {
        map.set(cp.progressUnit, {
          progressUnit: cp.progressUnit,
          lockedCount: 0,
          checkpoint: cp,
          isSealedForMe: isCheckpointUnpassed(cp),
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => a.progressUnit - b.progressUnit
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    lockedVaults,
    checkpoints,
    checkpointByUnit,
    currentProgress,
    maxPassedCheckpointUnit,
    actingUserId,
  ]);

  const nextSealedMilestone = useMemo(
    () => railMilestones.find((ms) => ms.isSealedForMe) ?? null,
    [railMilestones]
  );

  const fellowReadersOnRail = useMemo(() => {
    if (!members.length) return [];
    return members.filter((m) => m.userId !== actingUserId).slice(0, 3);
  }, [members, actingUserId]);

  const wrapperClass =
    variant === "flat"
      ? "border-b border-[#E8E1D7] bg-[#FAF7F2]/40 px-5 py-3.5"
      : "rounded-[12px] border border-[#E8E1D7] bg-[#FAF7F2]/85 p-4";

  return (
    <div className={wrapperClass}>
      {/* Compact Rail Header */}
      {(variant === "card" || isUpdating || isVerifying) && (
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {variant === "card" && (
              <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#8A8178]">
                {readerName
                  ? `${readerName}'s Bookmark Rail`
                  : "Your Bookmark Rail"}
              </span>
            )}
            {(isUpdating || isVerifying) && (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#92400E]">
                <Loader2 className="h-3 w-3 animate-spin" />
                Querying PostgreSQL…
              </span>
            )}
          </div>
          {variant === "card" && (
            <div className="font-mono text-[13px] font-semibold text-[#1C1917]">
              {unitLabel} {draftProgress}{" "}
              <span className="font-normal text-[#8A8178]">/ {totalUnits}</span>
            </div>
          )}
        </div>
      )}

      {/* Architectural Bookmark Rail + Cobalt Bookmark-Flag Thumb */}
      <div className="relative pt-1 pb-7">
        {/* Layered Track: Base Hairline (z-0) -> Milestones & Fellow Readers (z-10) -> Cobalt Bookmark Thumb (z-15) -> Transparent Range Input (z-20) */}
        <div className="relative flex min-h-[32px] items-center">
          {/* Clean 3px Track */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 overflow-hidden rounded-full bg-[#E8E1D7]"
          >
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{ width: `${pct}%`, backgroundColor: accentColor }}
            />
          </div>

          {/* Start & End Endpoint Dots */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full"
            style={{ backgroundColor: accentColor }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-[#D6CCC0]"
          />

          {/* Fellow Readers Hollow Ring Markers */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[4px] top-1/2 z-10 -translate-y-1/2"
          >
            {fellowReadersOnRail.map((m) => {
              const mPct = unitToPct(m.currentProgress);
              return (
                <span
                  key={m.id}
                  style={{ left: `${mPct}%` }}
                  className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2px] border-[#8A8178] bg-[#FFFDF9]"
                />
              );
            })}
          </div>

          {/* Locked Vault & Wax-Seal Milestone Markers */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[4px] top-1/2 z-10 -translate-y-1/2"
          >
            {railMilestones.map((ms) => {
              const mPct = unitToPct(ms.progressUnit);
              return (
                <span
                  key={ms.progressUnit}
                  style={{ left: `${mPct}%` }}
                  className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 ${
                    ms.isSealedForMe
                      ? "h-2.5 w-2.5 rotate-45 rounded-[1.5px] border border-[#FFFDF9] bg-[#991B1B]"
                      : "h-2 w-2 rounded-full border border-[#FFFDF9] bg-[#C2670A]"
                  }`}
                />
              );
            })}
          </div>

          {/* Visual Cobalt Bookmark-Ribbon Thumb */}
          <div
            aria-hidden="true"
            style={{ left: `${pct}%` }}
            className="pointer-events-none absolute top-1/2 z-[15] -translate-x-1/2 -translate-y-1/2 transition-[left] duration-75"
          >
            <div
              className="flex h-6 w-5 items-center justify-center rounded-[5px] shadow-[0_2px_6px_rgba(29,78,216,0.32)]"
              style={{ backgroundColor: accentColor }}
            >
              <Bookmark className="h-3 w-3 fill-white text-white" />
            </div>
          </div>

          {/* Native Accessible Range Input */}
          <input
            type="range"
            min={1}
            max={totalUnits}
            step={1}
            value={draftProgress}
            disabled={disabled || isVerifying}
            aria-label={`${readerName ?? "Reader"} ${unitLabel.toLowerCase()} progress`}
            onChange={(e) => handleSliderChange(Number(e.target.value))}
            onPointerUp={() => commitIfChanged(draftProgress)}
            onTouchEnd={() => commitIfChanged(draftProgress)}
            onKeyUp={() => commitIfChanged(draftProgress)}
            className="samepage-slider relative z-20 w-full bg-transparent"
          />
        </div>

        {/* Lower Track Labels: Ch. 1, Anchored Cobalt Callout Pill, Fellow Reader Ahead, Ch. 20 */}
        <div className="pointer-events-none relative mt-0.5 flex items-center justify-between font-mono text-[10px] text-[#8A8178]">
          <span>{shortUnit} 1</span>
          <span>
            {shortUnit} {totalUnits}
          </span>
        </div>

        {/* Anchored Cobalt Current Callout Pill (matching Direction A board) */}
        <div
          aria-hidden="true"
          style={{ left: `${clampedCalloutPct}%` }}
          className="pointer-events-none absolute bottom-0 -translate-x-1/2 transition-[left] duration-75"
        >
          <span
            className="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow-[0_1px_4px_rgba(29,78,216,0.22)]"
            style={{ backgroundColor: accentColor }}
          >
            {readerName ? `${readerName} · ` : ""}
            {shortUnit} {draftProgress} (Current)
          </span>
        </div>

        {/* Fellow Reader Ahead Callout (only if separated cleanly from thumb) */}
        {fellowReadersOnRail[0] &&
          Math.abs(
            unitToPct(fellowReadersOnRail[0].currentProgress) -
              clampedCalloutPct
          ) > 22 && (
            <div
              aria-hidden="true"
              style={{
                left: `${Math.max(
                  15,
                  Math.min(
                    85,
                    unitToPct(fellowReadersOnRail[0].currentProgress)
                  )
                )}%`,
              }}
              className="pointer-events-none absolute bottom-0.5 -translate-x-1/2"
            >
              <span className="whitespace-nowrap font-mono text-[10px] text-[#8A8178]">
                {fellowReadersOnRail[0].displayName.split(" ")[0]} ·{" "}
                {shortUnit} {fellowReadersOnRail[0].currentProgress}{" "}
                {fellowReadersOnRail[0].currentProgress > draftProgress
                  ? "ahead"
                  : ""}
              </span>
            </div>
          )}
      </div>

      {/* Inline Wax-Sealed Proof-of-Read Gate Card (with Crimson Wax-Seal Medallion) */}
      {activeChallenge && (
        <div
          key={shakeKey}
          data-testid={`checkpoint-challenge-card-${activeChallenge.checkpoint.progressUnit}`}
          className={`mt-3 rounded-[12px] border border-[#991B1B]/30 bg-[#FFFDF9] p-4 shadow-[inset_0_0_0_3px_#FAF7F2,inset_0_0_0_4px_rgba(153,27,27,0.12)] ${
            shakeKey > 0 ? "animate-wax-shake" : "animate-banner-reveal"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <WaxSealEmblem variant="sealed" size="md" className="mt-0.5" />
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#991B1B]">
                    {unitLabel} {activeChallenge.checkpoint.progressUnit}{" "}
                    Proof-of-Read Seal
                  </span>
                  <span className="text-[11px] text-[#8A8178]">
                    · by {activeChallenge.checkpoint.createdByName}
                  </span>
                </div>
                <p className="mt-1 font-serif text-[16.5px] font-medium leading-snug text-[#1C1917]">
                  &ldquo;{activeChallenge.checkpoint.question}&rdquo;
                </p>
                {activeChallenge.targetProgress >
                  activeChallenge.checkpoint.progressUnit && (
                  <p className="mt-0.5 text-[11px] text-[#92400E]">
                    Passing {shortUnit}{" "}
                    {activeChallenge.checkpoint.progressUnit} unlocks up to{" "}
                    {shortUnit} {activeChallenge.targetProgress}.
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveChallenge(null)}
              aria-label="Cancel checkpoint unlock"
              className="flex min-h-[32px] min-w-[32px] shrink-0 cursor-pointer items-center justify-center rounded-md text-[#8A8178] hover:bg-[#F4EFE6] hover:text-[#1C1917]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {activeChallenge.checkpoint.hint && (
            <div className="mt-2.5 pl-0 sm:pl-[60px]">
              {showHint ? (
                <p className="inline-flex items-center gap-1.5 rounded-md bg-[#FAF7F2] px-2.5 py-1 text-xs font-medium text-[#57534E]">
                  <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[#C2670A]" />
                  <span>Hint: {activeChallenge.checkpoint.hint}</span>
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowHint(true)}
                  data-testid="checkpoint-show-hint-btn"
                  className="inline-flex min-h-[30px] cursor-pointer items-center gap-1 text-[11.5px] font-semibold text-[#92400E] underline decoration-[#C2670A]/40 underline-offset-2 hover:text-[#991B1B]"
                >
                  <HelpCircle className="h-3 w-3 text-[#C2670A]" />
                  <span>Show Hint</span>
                </button>
              )}
            </div>
          )}

          <form
            onSubmit={(e) => void handleVerifyAnswer(e)}
            className="mt-3 flex flex-col gap-2 sm:flex-row sm:pl-[60px]"
          >
            <input
              type="text"
              value={answerInput}
              onChange={(e) => setAnswerInput(e.target.value)}
              disabled={isVerifying}
              maxLength={120}
              autoFocus
              data-testid="checkpoint-answer-input"
              placeholder="Type short answer… (case & 'a/the' ignored)"
              className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[#D6CCC0] bg-[#FAF7F2]/60 px-3 text-sm text-[#1C1917] placeholder:text-[#8A8178] focus:border-[#991B1B] focus:bg-[#FFFDF9] focus:outline-none sm:min-h-[38px]"
            />
            <button
              type="submit"
              disabled={isVerifying}
              data-testid="checkpoint-verify-btn"
              className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#991B1B] px-4 text-xs font-semibold text-[#FFFDF9] transition-colors hover:bg-[#7F1D1D] disabled:opacity-60 sm:min-h-[38px]"
            >
              {isVerifying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              <span>
                Verify &amp; Unlock {shortUnit} {activeChallenge.targetProgress}
              </span>
            </button>
          </form>

          {challengeError && (
            <p
              data-testid="checkpoint-error-msg"
              className="mt-2 rounded-md bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-medium text-[#B91C1C] sm:ml-[60px]"
            >
              {challengeError}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E8E1D7] pt-2.5 sm:pl-[60px]">
            <span className="font-mono text-[10px] text-[#8A8178]">
              SHA-256 verified in Postgres · 0 answer bytes on wire
            </span>

            {failedAttempts >= 2 || showStuckBypass ? (
              <button
                type="button"
                disabled={isVerifying}
                onClick={() => void handleBreakSeal()}
                data-testid="checkpoint-break-seal-btn"
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#991B1B]/30 bg-[#FFF7ED] px-2.5 text-[11px] font-semibold text-[#991B1B] transition-colors hover:bg-[#FFEDD5] disabled:opacity-50 sm:min-h-[30px]"
              >
                <Eye className="h-3 w-3" />
                <span>
                  Break Seal &amp; Peek (stamps &ldquo;Broke Seal&rdquo; badge)
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowStuckBypass(true)}
                data-testid="checkpoint-stuck-toggle"
                className="min-h-[30px] cursor-pointer text-[11px] font-medium text-[#92400E] underline decoration-[#C2670A]/40 underline-offset-2 hover:text-[#991B1B]"
              >
                Different edition or stuck?
              </button>
            )}
          </div>
        </div>
      )}

      {/* Locked Vault & Wax-Seal Milestone Pills (hidden when rendered in SplitSandbox's dedicated margin column) */}
      {!hideVaults && (
        <div className="mt-3 border-t border-[#E8E1D7] pt-3">
          {railMilestones.length > 0 ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-0.5 text-[11px] font-medium text-[#8A8178]">
                  Locked ahead ({totalLocked}):
                </span>
                {railMilestones.map((ms) => (
                  <button
                    key={ms.progressUnit}
                    type="button"
                    disabled={disabled || isUpdating || isVerifying}
                    onClick={() => handleVaultClick(ms.progressUnit)}
                    title={
                      ms.isSealedForMe
                        ? `Proof-of-Read required to unlock ${unitLabel} ${ms.progressUnit}`
                        : `Jump to ${unitLabel} ${ms.progressUnit} to unlock`
                    }
                    data-testid={`locked-vault-${ms.progressUnit}`}
                    className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border px-3 font-mono text-[11px] font-medium transition-all hover:-translate-y-px disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-[28px] sm:px-2.5 ${
                      ms.isSealedForMe
                        ? "border-[#991B1B]/30 bg-[#FFFDF9] text-[#991B1B] hover:border-[#991B1B]"
                        : "border-[#E8E1D7] bg-[#FFFDF9] text-[#92400E] hover:border-[#C2670A]"
                    }`}
                  >
                    {ms.isSealedForMe ? (
                      <KeyRound className="h-3 w-3 text-[#991B1B]" />
                    ) : (
                      <Lock className="h-3 w-3 text-[#C2670A]" />
                    )}
                    <span>
                      {shortUnit} {ms.progressUnit}
                    </span>
                    <span className="opacity-75">
                      ·{" "}
                      {ms.lockedCount > 0
                        ? `${ms.lockedCount} ${ms.isSealedForMe ? "sealed" : "locked"}`
                        : "sealed"}
                    </span>
                  </button>
                ))}
              </div>

              {nextSealedMilestone && !activeChallenge && (
                <button
                  type="button"
                  disabled={disabled || isUpdating || isVerifying}
                  onClick={() =>
                    handleVaultClick(nextSealedMilestone.progressUnit)
                  }
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] border border-[#991B1B]/25 bg-[#FFFDF9] px-3 py-2 text-left transition-colors hover:border-[#991B1B]/50 disabled:opacity-60"
                >
                  <div className="flex items-center gap-2.5">
                    <WaxSealEmblem variant="sealed" size="sm" />
                    <div>
                      <div className="font-mono text-[10.5px] font-bold uppercase tracking-[0.05em] text-[#991B1B]">
                        Proof-of-Read Wax Seal · {unitLabel}{" "}
                        {nextSealedMilestone.progressUnit}
                      </div>
                      <p className="text-[11.5px] text-[#57534E]">
                        Tap to verify{" "}
                        {nextSealedMilestone.checkpoint?.createdByName ?? "the"}
                        &apos;s checkpoint and unseal future notes
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-[#991B1B]">
                    Unseal →
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs font-medium text-[#065F46]">
              <WaxSealEmblem variant="verified" size="sm" />
              <span>
                All future vaults unlocked up to {unitLabel} {currentProgress}.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
