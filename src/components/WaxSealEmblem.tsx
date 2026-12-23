"use client";

interface WaxSealEmblemProps {
  variant?: "sealed" | "verified" | "broken";
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * Direction A Signature Crimson Wax-Seal Medallion with embossed "S" monogram.
 * Keeps the iconic deep crimson wax aesthetic for both sealed and verified states
 * (matching Design Board 01's "PROOF-OF-READ · CHAPTER 6 VERIFIED" certificate),
 * shifting to warm amber-bronze only if a reader explicitly broke the seal.
 */
export function WaxSealEmblem({
  variant = "sealed",
  size = "md",
  className = "",
}: WaxSealEmblemProps) {
  const px = size === "sm" ? 30 : size === "lg" ? 64 : 46;

  const palette =
    variant === "broken"
      ? {
          outer: "#78350F",
          mid: "#B45309",
          highlight: "#D97706",
          ring: "#FDE68A",
          glyph: "#FFFBEB",
        }
      : {
          outer: "#7F1D1D",
          mid: "#991B1B",
          highlight: "#C23B3B",
          ring: "#FECACA",
          glyph: "#FFF7ED",
        };

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 drop-shadow-[0_4px_8px_rgba(127,29,29,0.28)] ${className}`}
    >
      {/* Organic scalloped wax rosette */}
      <path
        d="M32 3C35.2 3 37.5 5.8 40.6 6.7C43.7 7.6 47.2 6.7 49.6 8.8C52 10.9 52.1 14.5 53.9 17.2C55.7 19.9 59.2 21.3 59.9 24.5C60.6 27.7 58.6 30.7 58.6 33.9C58.6 37.1 60.6 40.1 59.7 43.2C58.8 46.3 55.3 47.6 53.4 50C51.5 52.4 51.3 56 48.6 57.8C45.9 59.6 42.5 58.5 39.5 59.4C36.5 60.3 34.4 63 31.2 63C28 63 25.9 60.3 22.9 59.4C19.9 58.5 16.5 59.6 13.8 57.8C11.1 56 10.9 52.4 9 50C7.1 47.6 3.6 46.3 2.7 43.2C1.8 40.1 3.8 37.1 3.8 33.9C3.8 30.7 1.8 27.7 2.5 24.5C3.2 21.3 6.7 19.9 8.5 17.2C10.3 14.5 10.4 10.9 12.8 8.8C15.2 6.7 18.7 7.6 21.8 6.7C24.9 5.8 28.8 3 32 3Z"
        fill={palette.outer}
      />
      {/* Raised wax inner dome */}
      <circle cx="31.5" cy="33" r="21" fill={palette.mid} />
      {/* Top-left wax sheen */}
      <path
        d="M15 24C18 16.5 25.5 12.5 34 13"
        stroke={palette.highlight}
        strokeOpacity="0.6"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {/* Embossed inner seal rings */}
      <circle
        cx="31.5"
        cy="33"
        r="16.5"
        stroke={palette.ring}
        strokeOpacity="0.42"
        strokeWidth="1.2"
      />
      <circle
        cx="31.5"
        cy="33"
        r="13.5"
        stroke={palette.ring}
        strokeOpacity="0.28"
        strokeWidth="0.9"
        strokeDasharray="1.8 2.2"
      />
      {/* Embossed "S" Monogram Crest (SamePage) */}
      <text
        x="31.5"
        y="40.5"
        textAnchor="middle"
        fill={palette.glyph}
        fontSize="22"
        fontWeight="600"
        fontFamily="Georgia, 'Times New Roman', serif"
        letterSpacing="-0.02em"
      >
        S
      </text>
    </svg>
  );
}
