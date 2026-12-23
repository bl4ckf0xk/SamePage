"use client";

import { WaxSealEmblem } from "@/components/WaxSealEmblem";

interface ProofOfReadCardProps {
  readerName: string;
  currentUnit: number;
  unitLabel?: string;
  pageLabel?: string;
  statusMode: "verified" | "sealed" | "broken";
  sealedAheadUnit?: number | null;
  brokenUnit?: number | null;
  verifiedUnit?: number | null;
  onUnsealAhead?: (unit: number) => void;
}

export function ProofOfReadCard({
  readerName,
  currentUnit,
  unitLabel = "Chapter",
  pageLabel,
  statusMode,
  sealedAheadUnit = null,
  brokenUnit = null,
  verifiedUnit = null,
  onUnsealAhead,
}: ProofOfReadCardProps) {
  const shortUnit =
    unitLabel === "Chapter"
      ? "Ch."
      : unitLabel === "Episode"
        ? "Ep."
        : unitLabel;

  const headline =
    statusMode === "broken" && brokenUnit
      ? `${unitLabel.toUpperCase()} ${brokenUnit} SEAL BROKEN`
      : statusMode === "verified" && verifiedUnit
        ? `${unitLabel.toUpperCase()} ${verifiedUnit} VERIFIED`
        : `${unitLabel.toUpperCase()} ${currentUnit} VERIFIED`;

  const subtitle =
    statusMode === "broken" && brokenUnit
      ? `${readerName} peeked past ${shortUnit} ${brokenUnit} · logged on roster`
      : `${readerName} completed ${shortUnit} ${currentUnit}${
          pageLabel ? ` · ${pageLabel.toLowerCase()} read` : ""
        }`;

  return (
    <div className="wax-certificate-frame rounded-[10px] px-4 py-4 text-center">
      <div className="flex justify-center">
        <WaxSealEmblem variant={statusMode} size="lg" />
      </div>

      <div className="mt-2.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#991B1B]">
        PROOF-OF-READ
      </div>

      <div className="mt-0.5 font-serif text-[14.5px] font-semibold tracking-[-0.01em] text-[#7F1D1D]">
        {headline}
      </div>

      <p className="mt-1 text-[10.5px] leading-snug text-[#8A8178]">
        {subtitle}
      </p>

      {sealedAheadUnit && onUnsealAhead && (
        <button
          type="button"
          onClick={() => onUnsealAhead(sealedAheadUnit)}
          data-testid={`unseal-certificate-btn-${sealedAheadUnit}`}
          className="mt-3 inline-flex min-h-[32px] w-full cursor-pointer items-center justify-center gap-1 rounded-md border border-[#991B1B]/30 bg-[#991B1B] px-3 font-mono text-[10px] font-semibold text-[#FFFDF9] transition-colors hover:bg-[#7F1D1D]"
        >
          <span>Unseal {shortUnit} {sealedAheadUnit} Checkpoint →</span>
        </button>
      )}
    </div>
  );
}
