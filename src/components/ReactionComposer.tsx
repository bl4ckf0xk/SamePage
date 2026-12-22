"use client";

import { useState } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";
import type { ReactionKind } from "@/lib/validation";

export interface PresetChip {
  label: string;
  kind: ReactionKind;
  progressUnit: number;
  body: string;
}

interface ReactionComposerProps {
  unitLabel: string;
  currentProgress: number;
  actorName: string;
  presetChips?: readonly PresetChip[];
  isSubmitting?: boolean;
  error?: string | null;
  onSubmit: (payload: {
    progressUnit: number;
    kind: ReactionKind;
    body: string;
  }) => Promise<boolean>;
}

const KINDS: Array<{ value: ReactionKind; label: string }> = [
  { value: "REACTION", label: "Reaction" },
  { value: "THEORY", label: "Theory" },
  { value: "QUOTE", label: "Quote" },
];

export function ReactionComposer({
  unitLabel,
  currentProgress,
  actorName,
  presetChips = [],
  isSubmitting = false,
  error = null,
  onSubmit,
}: ReactionComposerProps) {
  const [kind, setKind] = useState<ReactionKind>("REACTION");
  const [prevProgress, setPrevProgress] = useState<number>(currentProgress);
  const [progressUnit, setProgressUnit] = useState<number>(
    Math.max(1, currentProgress)
  );
  const [body, setBody] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  if (prevProgress !== currentProgress) {
    setPrevProgress(currentProgress);
    setProgressUnit(currentProgress < 1 ? 1 : currentProgress);
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) {
      setLocalError("Write a quick note or tap a 1-click spoiler chip above.");
      return;
    }
    setLocalError(null);
    const ok = await onSubmit({ progressUnit, kind, body: trimmed });
    if (ok) {
      setBody("");
    }
  };

  const handlePresetClick = async (chip: PresetChip) => {
    if (isSubmitting) return;
    setLocalError(null);
    const safeUnit = Math.min(chip.progressUnit, Math.max(1, currentProgress));
    await onSubmit({
      progressUnit: safeUnit,
      kind: chip.kind,
      body: chip.body,
    });
  };

  const displayError = localError || error;
  const shortUnit =
    unitLabel === "Chapter"
      ? "Ch."
      : unitLabel === "Episode"
        ? "Ep."
        : unitLabel;

  return (
    <div className="rounded-xl border border-[#E7E0D6] bg-[#FFFDF9] p-3.5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
      {/* 1-Click Preset Spoiler Chips */}
      {presetChips.length > 0 && (
        <div className="mb-3">
          <div className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-[#57534E]">
            <Sparkles className="h-3 w-3 text-[#D97706]" />
            <span>1-Click Live RLS Test (posts as {actorName}):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {presetChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={isSubmitting || currentProgress < 1}
                onClick={() => void handlePresetClick(chip)}
                className="cursor-pointer rounded-full border border-[#D97706]/35 bg-[#FEF3C7]/70 px-2.5 py-1 text-xs font-medium text-[#92400E] transition-all hover:border-[#D97706] hover:bg-[#FEF3C7] disabled:cursor-not-allowed disabled:opacity-50"
              >
                + {chip.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Kind segmented control */}
          <div className="inline-flex rounded-lg border border-[#E7E0D6] bg-[#FAF7F2] p-0.5">
            {KINDS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setKind(item.value)}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  kind === item.value
                    ? "bg-[#1C1917] text-[#FAF7F2] shadow-xs"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Unit selector (capped at currentProgress) */}
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534E]">
            <span>Tag:</span>
            <select
              value={progressUnit}
              onChange={(e) => setProgressUnit(Number(e.target.value))}
              aria-label={`Tag ${unitLabel.toLowerCase()}`}
              className="rounded-md border border-[#E7E0D6] bg-[#FAF7F2] px-2 py-1 font-mono text-xs font-semibold text-[#1C1917] focus:border-[#D97706] focus:outline-none"
            >
              {Array.from(
                { length: Math.max(1, currentProgress) },
                (_, idx) => idx + 1
              )
                .reverse()
                .map((u) => (
                  <option key={u} value={u}>
                    {shortUnit} {u}
                  </option>
                ))}
            </select>
          </label>
        </div>

        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={600}
          rows={2}
          placeholder={`Drop a ${unitLabel} ${progressUnit} ${kind.toLowerCase()} as ${actorName}…`}
          className="w-full resize-none rounded-lg border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#57534E]/70 focus:border-[#D97706] focus:bg-[#FFFDF9] focus:outline-none"
        />

        {displayError && (
          <p className="rounded-md bg-[#FEE2E2] px-2.5 py-1.5 text-xs font-medium text-[#B91C1C]">
            {displayError}
          </p>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-[#57534E]">
            {body.length}/600 · RLS allows ≤ {shortUnit} {currentProgress}
          </span>
          <button
            type="submit"
            disabled={isSubmitting || currentProgress < 1}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#1C1917] px-3.5 py-1.5 text-xs font-semibold text-[#FAF7F2] shadow-xs transition-colors hover:bg-[#D97706] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>Post to {shortUnit} {progressUnit}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
