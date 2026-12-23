"use client";

import {
  CheckCircle2,
  Clock,
  MessageSquare,
  Quote,
  Sparkles,
  XCircle,
} from "lucide-react";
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

const KIND_META = {
  REACTION: {
    label: "Reaction",
    icon: MessageSquare,
    badgeClass: "bg-[#F5F0E8] text-[#57534E] border-[#E7E0D6]",
    edgeClass: "border-l-[#D6CCC0]",
  },
  THEORY: {
    label: "Theory",
    icon: Sparkles,
    badgeClass: "bg-[#FEF3C7]/85 text-[#92400E] border-[#F59E0B]/35",
    edgeClass: "border-l-[#D97706]",
  },
  QUOTE: {
    label: "Quote",
    icon: Quote,
    badgeClass: "bg-[#EDE9FE]/70 text-[#5B21B6] border-[#C4B5FD]/55",
    edgeClass: "border-l-[#7C3AED]",
  },
} as const;

export function ReactionCard({
  reaction,
  unitLabel,
  isNewlyUnlocked = false,
  revealIndex = 0,
  canToggleVerdict = false,
  isUpdatingVerdict = false,
  authorColor = "#D97706",
  onToggleVerdict,
}: ReactionCardProps) {
  const kindInfo = KIND_META[reaction.kind];
  const KindIcon = kindInfo.icon;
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
          ? { animationDelay: `${Math.min(revealIndex * 90, 540)}ms` }
          : undefined
      }
      className={`rounded-xl border border-l-[3px] bg-[#FFFDF9] p-3.5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] transition-all ${
        kindInfo.edgeClass
      } ${
        isNewlyUnlocked
          ? "animate-capsule-unlock border-[#D97706]"
          : "border-[#E7E0D6] hover:border-[#D6CCC0] hover:shadow-[0_3px_10px_rgba(28,25,23,0.05)]"
      }`}
    >
      {/* Card Header */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold text-white shadow-2xs"
            style={{ backgroundColor: authorColor }}
            aria-hidden="true"
          >
            {initials}
          </span>
          <span className="text-xs font-semibold text-[#1C1917]">
            {reaction.authorName}
          </span>
          <span className="rounded-md bg-[#FAF7F2] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#1C1917] ring-1 ring-[#E7E0D6]">
            {shortUnit} {reaction.progressUnit}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isNewlyUnlocked && (
            <span className="rounded-full bg-[#D1FAE5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#059669]">
              Unlocked!
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${kindInfo.badgeClass}`}
          >
            <KindIcon className="h-3 w-3" />
            {kindInfo.label}
          </span>
        </div>
      </div>

      {/* Note Body */}
      {reaction.kind === "QUOTE" ? (
        <blockquote className="rounded-r-lg bg-[#FAF7F2]/70 py-1.5 pr-2.5 pl-3 font-serif text-[15.5px] italic leading-relaxed text-[#1C1917]">
          {reaction.body}
        </blockquote>
      ) : (
        <p className="text-[14px] leading-relaxed text-[#1C1917]">
          {reaction.body}
        </p>
      )}

      {/* Theory Verdict Row */}
      {reaction.kind === "THEORY" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E0D6]/70 pt-2.5">
          <div className="flex items-center gap-1.5">
            {reaction.verdict === "NAILED_IT" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Nailed It
                {reaction.resolvedAtUnit
                  ? ` (${shortUnit} ${reaction.resolvedAtUnit})`
                  : ""}
              </span>
            )}
            {reaction.verdict === "AGED_POORLY" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
                <XCircle className="h-3.5 w-3.5" />
                Aged Poorly
                {reaction.resolvedAtUnit
                  ? ` (${shortUnit} ${reaction.resolvedAtUnit})`
                  : ""}
              </span>
            )}
            {reaction.verdict === "PENDING" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F5F0E8] px-2.5 py-0.5 text-[11px] font-medium text-[#57534E]">
                <Clock className="h-3 w-3" />
                Verdict Pending
              </span>
            )}
          </div>

          {canToggleVerdict && onToggleVerdict && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={isUpdatingVerdict}
                onClick={() =>
                  onToggleVerdict(
                    reaction.id,
                    reaction.verdict === "NAILED_IT" ? "PENDING" : "NAILED_IT"
                  )
                }
                className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                  reaction.verdict === "NAILED_IT"
                    ? "bg-[#15803D] text-white"
                    : "border border-[#E7E0D6] bg-[#FAF7F2] text-[#15803D] hover:bg-[#DCFCE7]"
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
                className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                  reaction.verdict === "AGED_POORLY"
                    ? "bg-[#B91C1C] text-white"
                    : "border border-[#E7E0D6] bg-[#FAF7F2] text-[#B91C1C] hover:bg-[#FEE2E2]"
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
