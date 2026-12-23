"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Eye,
  HelpCircle,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Unlock,
  X,
} from "lucide-react";
import type {
  ChapterCheckpoint,
  CheckpointPass,
  ClubMember,
  LockedVault,
} from "@/lib/validation";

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
  accentColor = "#2563EB",
  disabled = false,
  isUpdating = false,
  readerName,
  onCommitProgress,
  onResolveCheckpoint,
}: ProgressSliderProps) {
  const [prevProgress, setPrevProgress] = useState(currentProgress);
  const [draftProgress, setDraftProgress] = useState(currentProgress);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommittedRef = useRef(currentProgress);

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

  // Highest checkpoint unit already passed by the acting reader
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

  /**
   * Target-Only Checkpoint Rule:
   * Finds the highest unpassed checkpoint in `(currentProgress, targetProgress]`.
   * Answering that single checkpoint unlocks all the way up to `targetProgress`.
   */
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
    // Snap visual thumb back to current gate until verified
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
  const totalLocked = lockedVaults.reduce((sum, v) => sum + v.lockedCount, 0);
  const shortUnit =
    unitLabel === "Chapter"
      ? "Ch."
      : unitLabel === "Episode"
        ? "Ep."
        : unitLabel;

  // Merge lockedVaults and future unpassed checkpoints so sealed chapters without notes still appear on the rail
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
  }, [lockedVaults, checkpoints, checkpointByUnit, currentProgress, maxPassedCheckpointUnit, actingUserId]);

  const fellowReadersOnRail = useMemo(() => {
    if (!members.length) return [];
    return members.filter((m) => m.userId !== actingUserId).slice(0, 4);
  }, [members, actingUserId]);

  return (
    <div className="rounded-2xl border border-[#E7E0D6] bg-gradient-to-b from-[#FFFDF9] to-[#FAF7F2]/90 p-4 shadow-[0_1px_3px_rgba(28,25,23,0.04)]">
      {/* Header Row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57534E]">
            {readerName ? `${readerName}'s Reading Gate` : "Your Progress Gate"}
          </span>
          {(isUpdating || isVerifying) && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 font-mono text-[11px] font-medium text-[#92400E]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Querying Postgres…
            </span>
          )}
        </div>
        <div className="flex items-baseline gap-1 rounded-lg border border-[#E7E0D6] bg-[#FFFDF9] px-2.5 py-0.5 font-mono text-sm font-semibold text-[#1C1917]">
          <span>
            {unitLabel} {draftProgress}
          </span>
          <span className="text-xs font-normal text-[#57534E]">
            / {totalUnits}
          </span>
        </div>
      </div>

      {/* Annotated Bookmark Rail + Range Scrubber */}
      <div className="relative pt-3 pb-1">
        {/* Fellow Reader Pins Above Rail */}
        {fellowReadersOnRail.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none relative mb-1.5 h-4 w-full"
          >
            {fellowReadersOnRail.map((m) => {
              const mPct = unitToPct(m.currentProgress);
              const initials = m.displayName
                .split(" ")
                .map((p) => p[0])
                .join("")
                .slice(0, 2)
                .toUpperCase();
              return (
                <span
                  key={m.id}
                  title={`${m.displayName} is at ${unitLabel} ${m.currentProgress}`}
                  style={{
                    left: `${mPct}%`,
                    backgroundColor: m.avatarColor,
                  }}
                  className="absolute top-0 -translate-x-1/2 rounded-full px-1.5 py-0.2 font-mono text-[9px] font-bold leading-4 text-white shadow-xs ring-1 ring-[#FFFDF9]"
                >
                  {initials} · {m.currentProgress}
                </span>
              );
            })}
          </div>
        )}

        <div className="relative flex items-center">
          {/* Milestone Tick Markers Along Track */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[9px] top-1/2 -translate-y-1/2"
          >
            {railMilestones.map((ms) => {
              const mPct = unitToPct(ms.progressUnit);
              return (
                <span
                  key={ms.progressUnit}
                  style={{ left: `${mPct}%` }}
                  className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform ${
                    ms.isSealedForMe
                      ? "h-3 w-3 rotate-45 rounded-[2px] border-[1.5px] border-[#FFFDF9] bg-[#B45309] shadow-xs"
                      : "h-2.5 w-2.5 rounded-full border-[1.5px] border-[#FFFDF9] bg-[#D97706]"
                  }`}
                />
              );
            })}
          </div>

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
            className="samepage-slider relative z-10 w-full"
            style={{
              background: `linear-gradient(to right, ${accentColor} 0%, ${accentColor} ${pct}%, #E7E0D6 ${pct}%, #E7E0D6 100%)`,
              borderRadius: "9999px",
              height: "8px",
            }}
          />
        </div>

        <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-[#57534E]">
          <span>{shortUnit} 1</span>
          <span>
            {shortUnit} {Math.round(totalUnits / 2)}
          </span>
          <span>
            {shortUnit} {totalUnits}
          </span>
        </div>
      </div>

      {/* Inline Wax-Sealed Proof-of-Read Gate Card */}
      {activeChallenge && (
        <div
          key={shakeKey}
          data-testid={`checkpoint-challenge-card-${activeChallenge.checkpoint.progressUnit}`}
          className={`mt-3 rounded-xl border-2 border-[#D97706]/60 bg-[#FFFBEB] p-3.5 shadow-xs ${
            shakeKey > 0 ? "animate-wax-shake" : "animate-banner-reveal"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#9A3412] text-[#FFEDD5] shadow-xs">
                <KeyRound className="h-3.5 w-3.5" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#9A3412]">
                    {unitLabel} {activeChallenge.checkpoint.progressUnit} Proof-of-Read Seal
                  </span>
                  <span className="text-[11px] text-[#78716C]">
                    · set by {activeChallenge.checkpoint.createdByName}
                  </span>
                </div>
                {activeChallenge.targetProgress >
                  activeChallenge.checkpoint.progressUnit && (
                  <p className="text-[11px] text-[#92400E]">
                    Target-only check: passing {shortUnit}{" "}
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
              className="cursor-pointer rounded-md p-1 text-[#78716C] hover:bg-[#FEF3C7] hover:text-[#1C1917]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Question */}
          <p className="mt-2.5 font-serif text-[15.5px] font-medium leading-snug text-[#1C1917]">
            &ldquo;{activeChallenge.checkpoint.question}&rdquo;
          </p>

          {/* Optional Hint Pill */}
          {activeChallenge.checkpoint.hint && (
            <div className="mt-2">
              {showHint ? (
                <p className="inline-flex items-center gap-1.5 rounded-lg border border-[#D97706]/35 bg-[#FEF3C7] px-2.5 py-1 text-xs font-medium text-[#92400E]">
                  <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                  <span>Hint: {activeChallenge.checkpoint.hint}</span>
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowHint(true)}
                  data-testid="checkpoint-show-hint-btn"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#D97706]/40 bg-[#FFFDF9] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E] transition-colors hover:bg-[#FEF3C7]"
                >
                  <HelpCircle className="h-3 w-3 text-[#D97706]" />
                  <span>Show Hint</span>
                </button>
              )}
            </div>
          )}

          {/* Answer Input Form */}
          <form
            onSubmit={(e) => void handleVerifyAnswer(e)}
            className="mt-2.5 flex flex-col gap-2 sm:flex-row"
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
              className="min-w-0 flex-1 rounded-lg border border-[#D97706]/50 bg-[#FFFDF9] px-3 py-1.5 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#9A3412] focus:outline-none"
            />
            <button
              type="submit"
              disabled={isVerifying}
              data-testid="checkpoint-verify-btn"
              className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#1C1917] px-3.5 py-1.5 text-xs font-semibold text-[#FAF7F2] shadow-xs transition-colors hover:bg-[#059669] disabled:opacity-60"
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
              className="mt-2 rounded-md bg-[#FEE2E2] px-2.5 py-1.5 text-xs font-medium text-[#991B1B]"
            >
              {challengeError}
            </p>
          )}

          {/* Break-Seal Social Escape Hatch */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#D97706]/25 pt-2">
            <span className="font-mono text-[10px] text-[#78716C]">
              SHA-256 verified in Postgres · 0 answer bytes on wire
            </span>

            {failedAttempts >= 2 || showStuckBypass ? (
              <button
                type="button"
                disabled={isVerifying}
                onClick={() => void handleBreakSeal()}
                data-testid="checkpoint-break-seal-btn"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#9A3412]/40 bg-[#FFEDD5] px-2.5 py-1 text-[11px] font-semibold text-[#9A3412] transition-colors hover:bg-[#FED7AA] disabled:opacity-50"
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
                className="cursor-pointer text-[11px] font-medium text-[#92400E] underline decoration-[#D97706]/50 underline-offset-2 hover:text-[#9A3412]"
              >
                Different edition or stuck?
              </button>
            )}
          </div>
        </div>
      )}

      {/* Locked Vault & Wax-Seal Milestone Pills */}
      <div className="mt-3 border-t border-[#E7E0D6]/80 pt-2.5">
        {railMilestones.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-[11px] font-medium text-[#92400E]">
              Locked Ahead ({totalLocked} withheld):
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
                className={`animate-vault-pulse inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
                  ms.isSealedForMe
                    ? "border-[#9A3412]/50 bg-[#FFEDD5] text-[#9A3412] hover:border-[#9A3412] hover:bg-[#FED7AA]"
                    : "border-[#D97706]/40 bg-[#FEF3C7] text-[#92400E] hover:border-[#D97706] hover:bg-[#FDE68A]"
                }`}
              >
                {ms.isSealedForMe ? (
                  <KeyRound className="h-3 w-3 text-[#9A3412]" />
                ) : (
                  <Lock className="h-3 w-3 text-[#D97706]" />
                )}
                <span>
                  {shortUnit} {ms.progressUnit}
                </span>
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    ms.isSealedForMe
                      ? "bg-[#9A3412]/15 text-[#9A3412]"
                      : "bg-[#D97706]/15 text-[#92400E]"
                  }`}
                >
                  {ms.lockedCount > 0
                    ? `${ms.lockedCount} ${ms.isSealedForMe ? "sealed" : "locked"}`
                    : "sealed"}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#059669]">
            <Unlock className="h-3.5 w-3.5" />
            <span>
              All future vaults unlocked up to {unitLabel} {currentProgress}!
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
