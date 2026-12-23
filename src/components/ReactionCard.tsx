"use client";

import { CheckCircle2, Clock, XCircle } from "lucide-react";
import type { ReactionItem, TheoryVerdict } from "@/lib/validation";

interface ReactionCardProps {
  reaction: ReactionItem;
  unitLabel: string;
  isNewlyUnlocked?: boolean;
  revealIndex?: number;
  canToggleVerdict?: boolean;
  isUpdatingVerdict?: boolean;
  authorColor?: string;
  onToggleVerdict?: (reactionId: string, nextVerdict: TheoryVerdict) => void;
}

const KIND_STYLE = {
  REACTION: {
    label: "Reaction",
    textClass: "text-[#8A8178]",
  },
  THEORY: {
    label: "Theory",
    textClass: "text-[#C2670A] font-semibold",
  },
  QUOTE: {
    label: "Quote",
    textClass: "text-[#6D28D9] font-semibold",
  },
} as const;

export function ReactionCard({
  reaction,
  unitLabel,
  isNewlyUnlocked = false,
  revealIndex = 0,
  canToggleVerdict = false,
  isUpdatingVerdict = false,
  authorColor = "#C2670A",
  onToggleVerdict,
}: ReactionCardProps) {
  const kindInfo = KIND_STYLE[reaction.kind];
  const shortUnit =
    unitLabel === "Chapter"
      ? "Ch."
      : unitLabel === "Episode"
        ? "Ep."
        : unitLabel;

  const initials = reaction.authorName
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <article
      style={
        isNewlyUnlocked
          ? { animationDelay: `${Math.min(revealIndex * 80, 480)}ms` }
          : undefined
      }
      className={`border-t border-[#E8E1D7] py-3.5 first:border-t-0 first:pt-1 transition-colors ${
        isNewlyUnlocked
          ? "animate-capsule-unlock rounded-[10px] border-t-transparent px-3"
          : ""
      }`}
    >
      {/* Editorial Meta Row */}
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[9px] font-semibold text-white"
            style={{ backgroundColor: authorColor }}
            aria-hidden="true"
          >
            {initials}
          </span>
          <span className="text-[12.5px] font-semibold text-[#1C1917]">
            {reaction.authorName}
          </span>
          <span className="font-mono text-[11px] text-[#8A8178]">
            {shortUnit} {reaction.progressUnit}
          </span>
          {isNewlyUnlocked && (
            <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#065F46]">
              Unlocked
            </span>
          )}
        </div>

        <span
          className={`font-mono text-[10.5px] uppercase tracking-[0.04em] ${kindInfo.textClass}`}
        >
          {kindInfo.label}
        </span>
      </div>

      {/* Note Body */}
      {reaction.kind === "QUOTE" ? (
        <blockquote className="rounded-[10px] border border-[#E8E1D7] border-l-2 border-l-[#C2670A] bg-[#FAF7F2]/80 px-3.5 py-2.5 font-serif text-[16px] italic leading-[1.55] text-[#1C1917]">
          {reaction.body}
        </blockquote>
      ) : (
        <p className="text-[14px] leading-[1.58] text-[#1C1917]">
          {reaction.body}
        </p>
      )}

      {/* Theory Verdict Row */}
      {reaction.kind === "THEORY" && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {reaction.verdict === "NAILED_IT" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#065F46]">
                <CheckCircle2 className="h-3 w-3 text-[#059669]" />
                Nailed It
                {reaction.resolvedAtUnit
                  ? ` (${shortUnit} ${reaction.resolvedAtUnit})`
                  : ""}
              </span>
            )}
            {reaction.verdict === "AGED_POORLY" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#B91C1C]">
                <XCircle className="h-3 w-3" />
                Aged Poorly
                {reaction.resolvedAtUnit
                  ? ` (${shortUnit} ${reaction.resolvedAtUnit})`
                  : ""}
              </span>
            )}
            {reaction.verdict === "PENDING" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F4EFE6] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-[#57534E]">
                <Clock className="h-3 w-3" />
                Verdict Pending
              </span>
            )}
          </div>

          {canToggleVerdict && onToggleVerdict && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isUpdatingVerdict}
                onClick={() =>
                  onToggleVerdict(
                    reaction.id,
                    reaction.verdict === "NAILED_IT" ? "PENDING" : "NAILED_IT"
                  )
                }
                className={`min-h-[34px] cursor-pointer rounded-md px-2.5 text-[11px] font-medium transition-colors disabled:opacity-50 sm:min-h-[26px] sm:px-2 ${
                  reaction.verdict === "NAILED_IT"
                    ? "bg-[#15803D] text-white"
                    : "border border-[#E8E1D7] bg-transparent text-[#57534E] hover:border-[#15803D]/50 hover:text-[#15803D]"
                }`}
              >
                Nailed It
              </button>
              <button
                type="button"
                disabled={isUpdatingVerdict}
                onClick={() =>
                  onToggleVerdict(
                    reaction.id,
                    reaction.verdict === "AGED_POORLY"
                      ? "PENDING"
                      : "AGED_POORLY"
                  )
                }
                className={`min-h-[34px] cursor-pointer rounded-md px-2.5 text-[11px] font-medium transition-colors disabled:opacity-50 sm:min-h-[26px] sm:px-2 ${
                  reaction.verdict === "AGED_POORLY"
                    ? "bg-[#B91C1C] text-white"
                    : "border border-[#E8E1D7] bg-transparent text-[#57534E] hover:border-[#B91C1C]/50 hover:text-[#B91C1C]"
                }`}
              >
                Aged Poorly
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
