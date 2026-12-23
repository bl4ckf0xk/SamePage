"use client";

import { useMemo, useState } from "react";
import { Check, KeyRound, Loader2, Send, Trash2, X } from "lucide-react";
import type { ChapterCheckpoint, ReactionKind } from "@/lib/validation";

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
  actingUserId?: string;
  checkpoints?: ChapterCheckpoint[];
  presetChips?: readonly PresetChip[];
  isSubmitting?: boolean;
  isSavingCheckpoint?: boolean;
  error?: string | null;
  variant?: "card" | "flat";
  onSubmit: (payload: {
    progressUnit: number;
    kind: ReactionKind;
    body: string;
  }) => Promise<boolean>;
  onSaveCheckpoint?: (payload: {
    progressUnit: number;
    question: string;
    answers: string[];
    hint: string | null;
  }) => Promise<boolean>;
  onDeleteCheckpoint?: (progressUnit: number) => Promise<boolean>;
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
  actingUserId,
  checkpoints = [],
  presetChips = [],
  isSubmitting = false,
  isSavingCheckpoint = false,
  error = null,
  variant = "card",
  onSubmit,
  onSaveCheckpoint,
  onDeleteCheckpoint,
}: ReactionComposerProps) {
  const [kind, setKind] = useState<ReactionKind>("REACTION");
  const [prevProgress, setPrevProgress] = useState<number>(currentProgress);
  const [progressUnit, setProgressUnit] = useState<number>(
    Math.max(1, currentProgress)
  );
  const [body, setBody] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  // Proof-of-Read Seal drawer state
  const [sealOpen, setSealOpen] = useState(false);
  const [sealQuestion, setSealQuestion] = useState("");
  const [sealAnswersRaw, setSealAnswersRaw] = useState("");
  const [sealHint, setSealHint] = useState("");
  const [sealError, setSealError] = useState<string | null>(null);
  const [sealSavedMsg, setSealSavedMsg] = useState<string | null>(null);

  if (prevProgress !== currentProgress) {
    setPrevProgress(currentProgress);
    setProgressUnit(currentProgress < 1 ? 1 : currentProgress);
  }

  const existingCheckpoint = useMemo(
    () => checkpoints.find((c) => c.progressUnit === progressUnit) ?? null,
    [checkpoints, progressUnit]
  );

  const parsedAliases = useMemo(
    () =>
      sealAnswersRaw
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
        .slice(0, 8),
    [sealAnswersRaw]
  );

  const shortUnit =
    unitLabel === "Chapter"
      ? "Ch."
      : unitLabel === "Episode"
        ? "Ep."
        : unitLabel;

  const handleToggleSealDrawer = () => {
    if (!sealOpen && existingCheckpoint) {
      setSealQuestion(existingCheckpoint.question);
      setSealHint(existingCheckpoint.hint ?? "");
      setSealAnswersRaw("");
    }
    setSealError(null);
    setSealOpen((prev) => !prev);
  };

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

  const handleSaveSeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveCheckpoint || isSavingCheckpoint) return;
    setSealError(null);

    const q = sealQuestion.trim();
    if (q.length < 4) {
      setSealError("Write a short Proof-of-Read question (at least 4 chars).");
      return;
    }
    if (parsedAliases.length === 0) {
      setSealError(
        "Enter at least one short answer (e.g. 'beeswax' or 'beeswax, wax')."
      );
      return;
    }

    const ok = await onSaveCheckpoint({
      progressUnit,
      question: q,
      answers: parsedAliases,
      hint: sealHint.trim() ? sealHint.trim() : null,
    });

    if (ok) {
      setSealOpen(false);
      setSealAnswersRaw("");
      setSealSavedMsg(
        `${shortUnit} ${progressUnit} wax-sealed! Friends must verify before sliding past.`
      );
      setTimeout(() => setSealSavedMsg(null), 4000);
    }
  };

  const handleRemoveSeal = async () => {
    if (!onDeleteCheckpoint || isSavingCheckpoint) return;
    setSealError(null);
    const ok = await onDeleteCheckpoint(progressUnit);
    if (ok) {
      setSealOpen(false);
      setSealQuestion("");
      setSealAnswersRaw("");
      setSealHint("");
      setSealSavedMsg(
        `Removed Proof-of-Read seal from ${shortUnit} ${progressUnit}.`
      );
      setTimeout(() => setSealSavedMsg(null), 3500);
    }
  };

  const canEditExistingSeal =
    !existingCheckpoint ||
    !actingUserId ||
    existingCheckpoint.createdBy === actingUserId;

  const displayError = localError || error;

  const containerClass =
    variant === "flat"
      ? "border-b border-[#E8E1D7] bg-[#FAF7F2]/40 px-5 py-3.5"
      : "rounded-[10px] border border-[#E8E1D7] bg-[#FAF7F2]/80 p-3.5";

  return (
    <div className={containerClass}>
      {/* 1-Click Preset Spoiler Chips (restrained warm hairline style) */}
      {presetChips.length > 0 && (
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {presetChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={isSubmitting || currentProgress < 1}
              onClick={() => void handlePresetClick(chip)}
              className="min-h-[36px] cursor-pointer rounded-full border border-[#E8E1D7] bg-[#FFFDF9] px-3 text-[11.5px] font-medium text-[#57534E] transition-colors hover:border-[#C2670A]/60 hover:bg-[#FAF7F2] hover:text-[#1C1917] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[28px]"
            >
              + {chip.label}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={600}
          rows={2}
          placeholder={`Drafting a ${unitLabel} ${progressUnit} ${kind.toLowerCase()} as ${actorName}…`}
          className="w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-[#1C1917] placeholder:text-[#8A8178] focus:outline-none"
        />

        {displayError && (
          <p className="rounded-md bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-medium text-[#B91C1C]">
            {displayError}
          </p>
        )}

        {sealSavedMsg && (
          <p
            data-testid="seal-saved-toast"
            className="flex items-center gap-1.5 rounded-lg bg-[#ECFDF5] px-2.5 py-1.5 text-xs font-medium text-[#065F46]"
          >
            <Check className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
            <span>{sealSavedMsg}</span>
          </p>
        )}

        {/* Controls Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8E1D7]/80 pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Kind segmented control */}
            <div className="inline-flex rounded-lg border border-[#E8E1D7]/80 bg-[#F4EFE6]/70 p-0.5">
              {KINDS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setKind(item.value)}
                  className={`min-h-[34px] cursor-pointer rounded-md px-2.5 text-[11px] font-medium transition-colors sm:min-h-[26px] ${
                    kind === item.value
                      ? "bg-[#FFFDF9] font-semibold text-[#1C1917] shadow-[0_1px_2px_rgba(28,25,23,0.05)]"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Proof-of-Read Seal Toggle Pill */}
            {onSaveCheckpoint && currentProgress >= 1 && (
              <button
                type="button"
                onClick={handleToggleSealDrawer}
                data-testid="toggle-seal-drawer-btn"
                className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition-colors sm:min-h-[28px] ${
                  sealOpen || existingCheckpoint
                    ? "border-[#991B1B]/30 bg-[#FFFDF9] font-semibold text-[#991B1B] hover:border-[#991B1B]"
                    : "border-[#E8E1D7] bg-[#FFFDF9] text-[#57534E] hover:border-[#C2670A] hover:text-[#1C1917]"
                }`}
              >
                <KeyRound className="h-3 w-3" />
                <span>
                  {existingCheckpoint
                    ? `${shortUnit} ${progressUnit} Sealed`
                    : `Seal ${shortUnit} ${progressUnit}`}
                </span>
              </button>
            )}

            {/* Unit selector */}
            <select
              value={progressUnit}
              onChange={(e) => {
                const next = Number(e.target.value);
                setProgressUnit(next);
                const cp =
                  checkpoints.find((c) => c.progressUnit === next) ?? null;
                if (sealOpen) {
                  setSealQuestion(cp?.question ?? "");
                  setSealHint(cp?.hint ?? "");
                  setSealAnswersRaw("");
                }
              }}
              aria-label={`Tag ${unitLabel.toLowerCase()}`}
              className="min-h-[34px] rounded-lg border border-[#E8E1D7] bg-[#FFFDF9] px-2 font-mono text-[11px] font-medium text-[#1C1917] focus:border-[#C2670A] focus:outline-none sm:min-h-[28px]"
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
          </div>

          <button
            type="submit"
            disabled={isSubmitting || currentProgress < 1}
            className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#1C1917] bg-[#1C1917] px-3 text-[11.5px] font-medium text-[#FAF7F2] transition-colors hover:border-[#C2670A] hover:bg-[#C2670A] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[30px] sm:w-auto"
          >
            {isSubmitting ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Send className="h-3 w-3" />
            )}
            <span>
              Post to {shortUnit} {progressUnit}
            </span>
          </button>
        </div>
      </form>

      {/* Collapsible Wax-Seal Proof-of-Read Authoring Drawer */}
      {sealOpen && onSaveCheckpoint && (
        <form
          onSubmit={(e) => void handleSaveSeal(e)}
          data-testid="seal-author-drawer"
          className="animate-banner-reveal mt-3 space-y-2.5 rounded-[10px] border border-[#991B1B]/25 bg-[#FFFDF9] p-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-[#991B1B]" />
                <span className="text-xs font-bold text-[#991B1B]">
                  {existingCheckpoint
                    ? `Proof-of-Read Seal on ${unitLabel} ${progressUnit}`
                    : `Add Proof-of-Read Seal to ${unitLabel} ${progressUnit}`}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#57534E]">
                Ask a quick story detail so friends verify before sliding past{" "}
                {shortUnit} {progressUnit}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSealOpen(false)}
              aria-label="Close seal drawer"
              className="flex min-h-[32px] min-w-[32px] cursor-pointer items-center justify-center rounded-md text-[#8A8178] hover:bg-[#F4EFE6] hover:text-[#1C1917]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {!canEditExistingSeal ? (
            <p className="rounded-lg bg-[#FAF7F2] px-3 py-2 text-xs text-[#92400E]">
              Sealed by <strong>{existingCheckpoint?.createdByName}</strong>:{" "}
              &ldquo;{existingCheckpoint?.question}&rdquo;
            </p>
          ) : (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#1C1917]">
                  Checkpoint Question
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={sealQuestion}
                  onChange={(e) => setSealQuestion(e.target.value)}
                  data-testid="seal-question-input"
                  placeholder={`e.g. What kept page 44 dry inside the iron safe in ${shortUnit} ${progressUnit}?`}
                  className="min-h-[40px] w-full rounded-lg border border-[#D6CCC0] bg-[#FAF7F2]/60 px-3 text-xs text-[#1C1917] focus:border-[#991B1B] focus:bg-[#FFFDF9] focus:outline-none sm:min-h-[34px]"
                />
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#1C1917]">
                    Accepted Answer(s){" "}
                    <span className="font-normal text-[#8A8178]">
                      (comma-separated)
                    </span>
                  </label>
                  <input
                    type="text"
                    maxLength={180}
                    value={sealAnswersRaw}
                    onChange={(e) => setSealAnswersRaw(e.target.value)}
                    data-testid="seal-answers-input"
                    placeholder={
                      existingCheckpoint
                        ? "Enter new accepted answer(s)…"
                        : "e.g. beeswax, wax"
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#D6CCC0] bg-[#FAF7F2]/60 px-3 text-xs text-[#1C1917] focus:border-[#991B1B] focus:bg-[#FFFDF9] focus:outline-none sm:min-h-[34px]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#1C1917]">
                    Optional Hint
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={sealHint}
                    onChange={(e) => setSealHint(e.target.value)}
                    data-testid="seal-hint-input"
                    placeholder="e.g. 1 word, starts with B"
                    className="min-h-[40px] w-full rounded-lg border border-[#D6CCC0] bg-[#FAF7F2]/60 px-3 text-xs text-[#1C1917] focus:border-[#991B1B] focus:bg-[#FFFDF9] focus:outline-none sm:min-h-[34px]"
                  />
                </div>
              </div>

              {parsedAliases.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#8A8178]">
                  <span>SHA-256 aliases:</span>
                  {parsedAliases.map((alias) => (
                    <span
                      key={alias}
                      className="rounded-full bg-[#FEF2F2] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#991B1B]"
                    >
                      {alias}
                    </span>
                  ))}
                </div>
              )}

              {sealError && (
                <p className="rounded-md bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-medium text-[#B91C1C]">
                  {sealError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {existingCheckpoint && onDeleteCheckpoint ? (
                  <button
                    type="button"
                    disabled={isSavingCheckpoint}
                    onClick={() => void handleRemoveSeal()}
                    data-testid="seal-delete-btn"
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-[#B91C1C]/30 bg-[#FFFDF9] px-2.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50 sm:min-h-[32px]"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Remove Seal</span>
                  </button>
                ) : (
                  <span className="font-mono text-[10px] text-[#8A8178]">
                    Stored in private.checkpoint_secrets
                  </span>
                )}

                <button
                  type="submit"
                  disabled={isSavingCheckpoint}
                  data-testid="seal-save-btn"
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#991B1B] px-3.5 text-xs font-semibold text-[#FFFDF9] transition-colors hover:bg-[#7F1D1D] disabled:opacity-60 sm:min-h-[32px]"
                >
                  {isSavingCheckpoint ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <KeyRound className="h-3 w-3" />
                  )}
                  <span>
                    {existingCheckpoint
                      ? `Update ${shortUnit} ${progressUnit} Seal`
                      : `Seal ${shortUnit} ${progressUnit}`}
                  </span>
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </div>
  );
}
