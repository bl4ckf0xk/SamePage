"use client";

import { useMemo, useState } from "react";
import {
  Check,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type { ChapterCheckpoint, ReactionKind } from "@/lib/validation";
import type { PresetChip } from "@/components/ReactionComposer";

interface MarginNoteComposerProps {
  unitLabel: string;
  activeUnit: number;
  currentProgress: number;
  actorName: string;
  actingUserId?: string;
  privacyNotice?: string;
  selectedHighlight?: string | null;
  onClearHighlight?: () => void;
  checkpoints?: ChapterCheckpoint[];
  presetChips?: readonly PresetChip[];
  isSubmitting?: boolean;
  isSavingCheckpoint?: boolean;
  error?: string | null;
  onSubmit: (payload: {
    progressUnit: number;
    kind: ReactionKind;
    body: string;
    highlightQuote?: string | null;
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
  { value: "REACTION", label: "Note" },
  { value: "THEORY", label: "Theory" },
  { value: "QUOTE", label: "Quote" },
];

export function MarginNoteComposer({
  unitLabel,
  activeUnit,
  currentProgress,
  actorName,
  actingUserId,
  privacyNotice,
  selectedHighlight = null,
  onClearHighlight,
  checkpoints = [],
  presetChips = [],
  isSubmitting = false,
  isSavingCheckpoint = false,
  error = null,
  onSubmit,
  onSaveCheckpoint,
  onDeleteCheckpoint,
}: MarginNoteComposerProps) {
  const [kind, setKind] = useState<ReactionKind>("REACTION");
  const [body, setBody] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  // Proof-of-Read Seal drawer state
  const [sealOpen, setSealOpen] = useState(false);
  const [sealQuestion, setSealQuestion] = useState("");
  const [sealAnswersRaw, setSealAnswersRaw] = useState("");
  const [sealHint, setSealHint] = useState("");
  const [sealError, setSealError] = useState<string | null>(null);
  const [sealSavedMsg, setSealSavedMsg] = useState<string | null>(null);

  const safeUnit = Math.max(1, Math.min(activeUnit, Math.max(1, currentProgress)));
  const shortUnit =
    unitLabel === "Chapter"
      ? "Ch."
      : unitLabel === "Episode"
        ? "Ep."
        : unitLabel;

  const existingCheckpoint = useMemo(
    () => checkpoints.find((c) => c.progressUnit === safeUnit) ?? null,
    [checkpoints, safeUnit]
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
      setLocalError(`Write a quick note on ${unitLabel} ${safeUnit}.`);
      return;
    }
    setLocalError(null);
    const ok = await onSubmit({
      progressUnit: safeUnit,
      kind,
      body: trimmed,
      highlightQuote: selectedHighlight,
    });
    if (ok) {
      setBody("");
      onClearHighlight?.();
    }
  };

  const handleQuickPreset = async () => {
    if (isSubmitting || presetChips.length === 0) return;
    setLocalError(null);
    const chip = presetChips[0];
    await onSubmit({
      progressUnit: Math.min(chip.progressUnit, Math.max(1, currentProgress)),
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
      setSealError("Write a short Proof-of-Read question (min 4 chars).");
      return;
    }
    if (parsedAliases.length === 0) {
      setSealError("Enter at least one accepted short answer.");
      return;
    }
    const ok = await onSaveCheckpoint({
      progressUnit: safeUnit,
      question: q,
      answers: parsedAliases,
      hint: sealHint.trim() ? sealHint.trim() : null,
    });
    if (ok) {
      setSealOpen(false);
      setSealAnswersRaw("");
      setSealSavedMsg(`${shortUnit} ${safeUnit} wax-sealed!`);
      setTimeout(() => setSealSavedMsg(null), 3500);
    }
  };

  const handleRemoveSeal = async () => {
    if (!onDeleteCheckpoint || isSavingCheckpoint) return;
    const ok = await onDeleteCheckpoint(safeUnit);
    if (ok) {
      setSealOpen(false);
      setSealQuestion("");
      setSealAnswersRaw("");
      setSealHint("");
      setSealSavedMsg(`Removed seal on ${shortUnit} ${safeUnit}.`);
      setTimeout(() => setSealSavedMsg(null), 3500);
    }
  };

  const canEditExistingSeal =
    !existingCheckpoint ||
    !actingUserId ||
    existingCheckpoint.createdBy === actingUserId;

  const displayError = localError || error;

  return (
    <div className="rounded-[10px] border border-[#E8E1D7] bg-[#FAF7F2]/80 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-[#1A1917]">
          Note Composer
        </span>
        {onSaveCheckpoint && currentProgress >= 1 && (
          <button
            type="button"
            onClick={handleToggleSealDrawer}
            data-testid="toggle-seal-drawer-btn"
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-medium transition-colors ${
              sealOpen || existingCheckpoint
                ? "border-[#991B1B]/30 bg-[#FFFDF9] text-[#991B1B]"
                : "border-[#E8E1D7] bg-[#FFFDF9] text-[#57534E] hover:border-[#991B1B]/40 hover:text-[#991B1B]"
            }`}
          >
            <KeyRound className="h-2.5 w-2.5" />
            <span>
              {existingCheckpoint
                ? `${shortUnit} ${safeUnit} Sealed`
                : `Seal ${shortUnit} ${safeUnit}`}
            </span>
          </button>
        )}
      </div>

      {/* Primary Action Pill matching Design Board 01 */}
      {presetChips.length > 0 && (
        <button
          type="button"
          disabled={isSubmitting || currentProgress < 1}
          onClick={() => void handleQuickPreset()}
          className="mt-2.5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#E8E1D7] bg-[#FFFDF9] px-3 py-1.5 text-[11px] font-medium text-[#1A1917] shadow-[0_1px_2px_rgba(28,25,23,0.03)] transition-colors hover:border-[#D97706]/50 hover:bg-[#FEF3C7]/35 disabled:opacity-50"
        >
          <Plus className="h-3 w-3 text-[#57534E]" />
          <span>
            Add spoiler-free note to {unitLabel} {safeUnit}
          </span>
        </button>
      )}

      {/* Privacy / RLS Shield Notice */}
      {privacyNotice && (
        <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-[#8A8178]">
          <Lock className="h-3 w-3 shrink-0 text-[#8A8178]" />
          <span>{privacyNotice}</span>
        </p>
      )}

      {/* Highlighted Passage Preview (when user selects text in manuscript) */}
      {selectedHighlight && (
        <div className="mt-2 flex items-start justify-between gap-2 rounded-md border border-[#D97706]/30 bg-[#FEF3C7]/55 px-2.5 py-1.5 text-[11px] text-[#92400E]">
          <span className="line-clamp-2 font-serif italic">
            &ldquo;{selectedHighlight}&rdquo;
          </span>
          {onClearHighlight && (
            <button
              type="button"
              onClick={onClearHighlight}
              aria-label="Clear highlighted quote"
              className="shrink-0 cursor-pointer text-[#92400E]/70 hover:text-[#92400E]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {/* Compact Ivory Textarea */}
      <form onSubmit={(e) => void handleFormSubmit(e)} className="mt-2.5 space-y-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={600}
          rows={2}
          placeholder={`Drafting note on ${unitLabel} ${safeUnit} as ${actorName}…`}
          className="w-full resize-none rounded-lg border border-[#E8E1D7] bg-[#FFFDF9] px-3 py-2 text-[12px] leading-relaxed text-[#1A1917] placeholder:text-[#8A8178] focus:border-[#D97706] focus:outline-none"
        />

        {displayError && (
          <p className="rounded-md bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-medium text-[#B91C1C]">
            {displayError}
          </p>
        )}

        {sealSavedMsg && (
          <p
            data-testid="seal-saved-toast"
            className="flex items-center gap-1 rounded-md bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-medium text-[#065F46]"
          >
            <Check className="h-3 w-3 shrink-0 text-[#059669]" />
            <span>{sealSavedMsg}</span>
          </p>
        )}

        <div className="flex items-center justify-between gap-1.5">
          <div className="inline-flex rounded-md border border-[#E8E1D7] bg-[#F4EFE6]/70 p-0.5">
            {KINDS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setKind(item.value)}
                className={`cursor-pointer rounded px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                  kind === item.value
                    ? "bg-[#FFFDF9] font-semibold text-[#1A1917] shadow-2xs"
                    : "text-[#57534E] hover:text-[#1A1917]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={isSubmitting || currentProgress < 1}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#1A1917] px-2.5 py-1 text-[11px] font-medium text-[#FAF7F2] transition-colors hover:bg-[#D97706] disabled:opacity-50"
          >
            {isSubmitting ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Send className="h-3 w-3" />
            )}
            <span>Post</span>
          </button>
        </div>
      </form>

      {/* Collapsible Wax-Seal Authoring Drawer */}
      {sealOpen && onSaveCheckpoint && (
        <form
          onSubmit={(e) => void handleSaveSeal(e)}
          data-testid="seal-author-drawer"
          className="animate-banner-reveal mt-3 space-y-2 rounded-lg border border-[#991B1B]/25 bg-[#FFFDF9] p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.05em] text-[#991B1B]">
              {shortUnit} {safeUnit} Proof-of-Read Seal
            </span>
            <button
              type="button"
              onClick={() => setSealOpen(false)}
              className="cursor-pointer text-[#8A8178] hover:text-[#1A1917]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {!canEditExistingSeal ? (
            <p className="text-[11px] text-[#92400E]">
              Sealed by <strong>{existingCheckpoint?.createdByName}</strong>:{" "}
              &ldquo;{existingCheckpoint?.question}&rdquo;
            </p>
          ) : (
            <>
              <input
                type="text"
                maxLength={240}
                value={sealQuestion}
                onChange={(e) => setSealQuestion(e.target.value)}
                data-testid="seal-question-input"
                placeholder={`Checkpoint question for ${shortUnit} ${safeUnit}…`}
                className="w-full rounded-md border border-[#D6CCC0] bg-[#FAF7F2]/60 px-2.5 py-1.5 text-[11.5px] text-[#1A1917] focus:border-[#991B1B] focus:bg-[#FFFDF9] focus:outline-none"
              />
              <input
                type="text"
                maxLength={180}
                value={sealAnswersRaw}
                onChange={(e) => setSealAnswersRaw(e.target.value)}
                data-testid="seal-answers-input"
                placeholder="Accepted answer(s), comma-separated…"
                className="w-full rounded-md border border-[#D6CCC0] bg-[#FAF7F2]/60 px-2.5 py-1.5 text-[11.5px] text-[#1A1917] focus:border-[#991B1B] focus:bg-[#FFFDF9] focus:outline-none"
              />
              <input
                type="text"
                maxLength={140}
                value={sealHint}
                onChange={(e) => setSealHint(e.target.value)}
                data-testid="seal-hint-input"
                placeholder="Optional hint…"
                className="w-full rounded-md border border-[#D6CCC0] bg-[#FAF7F2]/60 px-2.5 py-1.5 text-[11.5px] text-[#1A1917] focus:border-[#991B1B] focus:bg-[#FFFDF9] focus:outline-none"
              />
              {sealError && (
                <p className="text-[11px] font-medium text-[#B91C1C]">
                  {sealError}
                </p>
              )}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                {existingCheckpoint && onDeleteCheckpoint ? (
                  <button
                    type="button"
                    disabled={isSavingCheckpoint}
                    onClick={() => void handleRemoveSeal()}
                    data-testid="seal-delete-btn"
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#B91C1C] hover:underline"
                  >
                    <Trash2 className="h-3 w-3" />
                    Remove
                  </button>
                ) : (
                  <span className="font-mono text-[9.5px] text-[#8A8178]">
                    SHA-256 in Postgres
                  </span>
                )}
                <button
                  type="submit"
                  disabled={isSavingCheckpoint}
                  data-testid="seal-save-btn"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#991B1B] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#7F1D1D] disabled:opacity-50"
                >
                  {isSavingCheckpoint ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <KeyRound className="h-3 w-3" />
                  )}
                  Save Seal
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </div>
  );
}
