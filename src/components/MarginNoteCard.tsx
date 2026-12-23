"use client";

import { CheckCircle2, Clock, XCircle } from "lucide-react";
import type { ReactionItem, TheoryVerdict } from "@/lib/validation";

interface MarginNoteCardProps {
  reaction: ReactionItem;
  unitLabel: string;
  tethered?: boolean;
  isNewlyUnlocked?: boolean;
  revealIndex?: number;
  canToggleVerdict?: boolean;
  isUpdatingVerdict?: boolean;
  onToggleVerdict?: (reactionId: string, nextVerdict: TheoryVerdict) => void;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return "Just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function MarginNoteCard({
  reaction,
  unitLabel,
  tethered = false,
  isNewlyUnlocked = false,
  revealIndex = 0,
  canToggleVerdict = false,
  isUpdatingVerdict = false,
  onToggleVerdict,
}: MarginNoteCardProps) {
  const shortUnit =
    unitLabel === "Chapter"
      ? "Ch."
      : unitLabel === "Episode"
        ? "Ep."
        : unitLabel;

  return (
    <article
      style={
        isNewlyUnlocked
          ? { animationDelay: `${Math.min(revealIndex * 80, 480)}ms` }
          : undefined
      }
      className={`relative rounded-[10px] border border-[#E8E1D7] bg-[#FFFDF9] p-3.5 shadow-[0_2px_10px_-6px_rgba(28,25,23,0.12)] transition-colors ${
        isNewlyUnlocked ? "animate-capsule-unlock border-[#059669]/30" : ""
      }`}
    >
      {/* 1px Horizontal Hairline Leader connecting highlighted prose across the vertical divider */}
      {tethered && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-4 top-6 hidden h-px w-4 bg-[#D6CCC0] xl:block"
        />
      )}

      {/* Optional Highlighted Passage Anchor */}
      {reaction.highlightQuote && (
        <p className="mb-2 border-l-2 border-[#D97706] bg-[#FEF3C7]/45 px-2 py-1 font-serif text-[11.5px] italic leading-snug text-[#57534E]">
          &ldquo;{reaction.highlightQuote}&rdquo;
        </p>
      )}

      {/* Note Body */}
      <p
        className={
          reaction.kind === "QUOTE"
            ? "font-serif text-[13.5px] italic leading-[1.55] text-[#1A1917]"
            : "text-[12.5px] leading-[1.55] text-[#1A1917]"
        }
      >
        {reaction.body}
      </p>

      {/* Quiet Editorial Footer Metadata */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[10.5px] text-[#8A8178]">
        <span className="truncate">
          <span className="font-medium text-[#57534E]">
            {reaction.authorName.split(" ")[0]}
          </span>{" "}
          · {shortUnit} {reaction.progressUnit} ·{" "}
          {formatRelativeTime(reaction.createdAt)}
        </span>

        {reaction.kind !== "REACTION" && (
          <span
            className={`font-mono text-[9.5px] font-semibold uppercase tracking-[0.05em] ${
              reaction.kind === "THEORY"
                ? "text-[#C2670A]"
                : "text-[#6D28D9]"
            }`}
          >
            {reaction.kind}
          </span>
        )}
      </div>

      {/* Theory Verdict Row */}
      {reaction.kind === "THEORY" && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-[#E8E1D7]/75 pt-2">
          <div>
            {reaction.verdict === "NAILED_IT" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-[#065F46]">
                <CheckCircle2 className="h-2.5 w-2.5 text-[#059669]" />
                Nailed It
              </span>
            )}
            {reaction.verdict === "AGED_POORLY" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-[#B91C1C]">
                <XCircle className="h-2.5 w-2.5" />
                Aged Poorly
              </span>
            )}
            {reaction.verdict === "PENDING" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F4EFE6] px-2 py-0.5 font-mono text-[9.5px] font-medium text-[#57534E]">
                <Clock className="h-2.5 w-2.5" />
                Pending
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
                className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-50 ${
                  reaction.verdict === "NAILED_IT"
                    ? "bg-[#15803D] text-white"
                    : "border border-[#E8E1D7] text-[#57534E] hover:border-[#15803D]/50 hover:text-[#15803D]"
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
                className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-50 ${
                  reaction.verdict === "AGED_POORLY"
                    ? "bg-[#B91C1C] text-white"
                    : "border border-[#E8E1D7] text-[#57534E] hover:border-[#B91C1C]/50 hover:text-[#B91C1C]"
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
