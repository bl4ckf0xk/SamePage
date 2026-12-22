"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, Unlock, Loader2 } from "lucide-react";
import type { LockedVault } from "@/lib/validation";

interface ProgressSliderProps {
  currentProgress: number;
  totalUnits: number;
  unitLabel: string;
  lockedVaults: LockedVault[];
  accentColor?: string;
  disabled?: boolean;
  isUpdating?: boolean;
  readerName?: string;
  onCommitProgress: (nextProgress: number) => void;
}

export function ProgressSlider({
  currentProgress,
  totalUnits,
  unitLabel,
  lockedVaults,
  accentColor = "#2563EB",
  disabled = false,
  isUpdating = false,
  readerName,
  onCommitProgress,
}: ProgressSliderProps) {
  const [prevProgress, setPrevProgress] = useState(currentProgress);
  const [draftProgress, setDraftProgress] = useState(currentProgress);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommittedRef = useRef(currentProgress);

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

  const commitIfChanged = (value: number) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const clamped = Math.max(1, Math.min(totalUnits, Math.round(value)));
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
    if (disabled || isUpdating) return;
    setDraftProgress(targetUnit);
    commitIfChanged(targetUnit);
  };

  const pct =
    totalUnits <= 1
      ? 100
      : Math.max(0, Math.min(100, ((draftProgress - 1) / (totalUnits - 1)) * 100));

  const totalLocked = lockedVaults.reduce((sum, v) => sum + v.lockedCount, 0);
  const shortUnit = unitLabel === "Chapter" ? "Ch." : unitLabel === "Episode" ? "Ep." : unitLabel;

  return (
    <div className="rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/80 p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-[#57534E]">
            {readerName ? `${readerName}'s Reading Gate` : "Your Progress Gate"}
          </span>
          {isUpdating && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 font-mono text-[11px] font-medium text-[#92400E]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Querying Postgres…
            </span>
          )}
        </div>
        <div className="flex items-baseline gap-1 font-mono text-sm font-semibold text-[#1C1917]">
          <span>
            {unitLabel} {draftProgress}
          </span>
          <span className="text-xs font-normal text-[#57534E]">
            / {totalUnits}
          </span>
        </div>
      </div>

      {/* Tactile range scrubber */}
      <div className="relative py-1">
        <input
          type="range"
          min={1}
          max={totalUnits}
          step={1}
          value={draftProgress}
          disabled={disabled}
          aria-label={`${readerName ?? "Reader"} ${unitLabel.toLowerCase()} progress`}
          onChange={(e) => handleSliderChange(Number(e.target.value))}
          onPointerUp={() => commitIfChanged(draftProgress)}
          onTouchEnd={() => commitIfChanged(draftProgress)}
          onKeyUp={() => commitIfChanged(draftProgress)}
          className="samepage-slider w-full"
          style={{
            background: `linear-gradient(to right, ${accentColor} 0%, ${accentColor} ${pct}%, #E7E0D6 ${pct}%, #E7E0D6 100%)`,
            borderRadius: "9999px",
            height: "8px",
          }}
        />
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

      {/* Locked Vault Milestone Pills */}
      <div className="mt-3 border-t border-[#E7E0D6]/80 pt-2.5">
        {lockedVaults.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-[11px] font-medium text-[#92400E]">
              Locked Vaults ({totalLocked} withheld):
            </span>
            {lockedVaults.map((vault) => (
              <button
                key={vault.progressUnit}
                type="button"
                disabled={disabled || isUpdating}
                onClick={() => handleVaultClick(vault.progressUnit)}
                title={`Jump to ${unitLabel} ${vault.progressUnit} to unlock`}
                data-testid={`locked-vault-${vault.progressUnit}`}
                className="animate-vault-pulse inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#D97706]/40 bg-[#FEF3C7] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#92400E] transition-all hover:border-[#D97706] hover:bg-[#FDE68A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Lock className="h-3 w-3 text-[#D97706]" />
                <span>
                  {shortUnit} {vault.progressUnit}
                </span>
                <span className="rounded-full bg-[#D97706]/15 px-1.5 text-[10px]">
                  {vault.lockedCount} locked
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
