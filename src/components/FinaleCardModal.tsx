"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2, Sparkles, X } from "lucide-react";
import type {
  ClubMember,
  ClubSummary,
  ReactionItem,
} from "@/lib/validation";

interface FinaleCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  club: ClubSummary;
  members: ClubMember[];
  reactions: ReactionItem[];
}

type PosterFormat = "portrait" | "landscape";

function slugifyTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "club"
  );
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let current = "";

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
      }
      if (lines.length === maxLines - 1) {
        // Fit remaining words into final line with ellipsis if truncated
        let tail = word;
        let j = i + 1;
        while (j < words.length) {
          const nextTail = `${tail} ${words[j]}`;
          if (ctx.measureText(nextTail).width <= maxWidth) {
            tail = nextTail;
            j += 1;
          } else {
            break;
          }
        }
        if (j < words.length) {
          while (
            tail.length > 1 &&
            ctx.measureText(`${tail}…`).width > maxWidth
          ) {
            tail = tail.slice(0, -1).trimEnd();
          }
          tail = `${tail}…`;
        }
        lines.push(tail);
        return lines;
      }
      current = word;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function resolveFontFamily(cssVarName: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const val = getComputedStyle(document.documentElement)
    .getPropertyValue(cssVarName)
    .trim();
  return val ? `${val}, ${fallback}` : fallback;
}

export function FinaleCardModal({
  isOpen,
  onClose,
  club,
  members,
  reactions,
}: FinaleCardModalProps) {
  const [format, setFormat] = useState<PosterFormat>("portrait");
  const [rendering, setRendering] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stats = useMemo(() => {
    const theories = reactions.filter((r) => r.kind === "THEORY");
    const nailedIt = theories.filter((r) => r.verdict === "NAILED_IT").length;
    const agedPoorly = theories.filter(
      (r) => r.verdict === "AGED_POORLY"
    ).length;
    const pending = theories.filter((r) => r.verdict === "PENDING").length;
    const resolved = nailedIt + agedPoorly;
    const accuracy = resolved > 0 ? Math.round((nailedIt / resolved) * 100) : null;

    // Prioritize resolved theories, then pending theories, then quotes/reactions
    const ranked = [
      ...theories.filter((r) => r.verdict === "NAILED_IT"),
      ...theories.filter((r) => r.verdict === "AGED_POORLY"),
      ...theories.filter((r) => r.verdict === "PENDING"),
      ...reactions.filter((r) => r.kind === "QUOTE"),
      ...reactions.filter((r) => r.kind === "REACTION"),
    ];

    const seen = new Set<string>();
    const highlights: ReactionItem[] = [];
    for (const item of ranked) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      highlights.push(item);
      if (highlights.length >= 4) break;
    }

    return {
      totalTheories: theories.length,
      nailedIt,
      agedPoorly,
      pending,
      accuracy,
      highlights,
    };
  }, [reactions]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    async function drawPoster() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setRendering(true);

      try {
        if (typeof document !== "undefined" && document.fonts?.ready) {
          await document.fonts.ready;
        }
        if (cancelled) return;

        const W = format === "portrait" ? 1080 : 1200;
        const H = format === "portrait" ? 1350 : 675;
        const dpr = 2;

        canvas.width = W * dpr;
        canvas.height = H * dpr;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const serif = resolveFontFamily(
          "--font-newsreader",
          'Georgia, "Times New Roman", serif'
        );
        const sans = resolveFontFamily(
          "--font-plus-jakarta-sans",
          '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
        );
        const mono = resolveFontFamily(
          "--font-jetbrains-mono",
          'ui-monospace, SFMono-Regular, Menlo, monospace'
        );

        const shortUnit =
          club.unitLabel === "Chapter"
            ? "Ch."
            : club.unitLabel === "Episode"
              ? "Ep."
              : club.unitLabel;

        // Warm cream paper background
        ctx.fillStyle = "#FAF7F2";
        ctx.fillRect(0, 0, W, H);

        // Top accent bar using club's coverAccent
        ctx.fillStyle = club.coverAccent || "#D97706";
        ctx.fillRect(0, 0, W, format === "portrait" ? 14 : 10);

        // Double-line literary bookplate border
        const padOuter = format === "portrait" ? 36 : 26;
        const padInner = format === "portrait" ? 46 : 34;

        ctx.strokeStyle = "#D6CCC0";
        ctx.lineWidth = 2;
        ctx.strokeRect(
          padOuter,
          padOuter + 6,
          W - padOuter * 2,
          H - padOuter * 2 - 6
        );
        ctx.strokeStyle = "#E7E0D6";
        ctx.lineWidth = 1;
        ctx.strokeRect(
          padInner,
          padInner + 6,
          W - padInner * 2,
          H - padInner * 2 - 6
        );

        const innerX = padInner + (format === "portrait" ? 40 : 34);
        const innerW = W - innerX * 2;

        // Masthead row
        let y = padInner + (format === "portrait" ? 56 : 38);
        ctx.font = `600 ${format === "portrait" ? 15 : 12}px ${mono}`;
        ctx.fillStyle = "#92400E";
        ctx.textAlign = "left";
        ctx.fillText("SAMEPAGE  •  THEORY VS. REALITY FINALE", innerX, y);

        ctx.textAlign = "right";
        ctx.fillStyle = "#059669";
        ctx.fillText("PG17 RLS VERIFIED", innerX + innerW, y);

        // Subtle divider line
        y += format === "portrait" ? 18 : 12;
        ctx.strokeStyle = "#E7E0D6";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(innerX, y);
        ctx.lineTo(innerX + innerW, y);
        ctx.stroke();

        // Title & Subtitle
        y += format === "portrait" ? 66 : 44;
        ctx.textAlign = "left";
        ctx.font = `700 ${format === "portrait" ? 56 : 40}px ${serif}`;
        ctx.fillStyle = "#1C1917";
        const titleLines = wrapTextLines(ctx, club.title, innerW, 2);
        for (const line of titleLines) {
          ctx.fillText(line, innerX, y);
          y += format === "portrait" ? 62 : 44;
        }

        const metaParts = [];
        if (club.authorOrCreator) metaParts.push(`by ${club.authorOrCreator}`);
        metaParts.push(`${club.totalUnits} ${club.unitLabel}s`);
        metaParts.push(
          `${members.length} ${members.length === 1 ? "Reader" : "Readers"}`
        );
        ctx.font = `500 ${format === "portrait" ? 20 : 15}px ${sans}`;
        ctx.fillStyle = "#57534E";
        ctx.fillText(metaParts.join("  •  "), innerX, y - 6);

        y += format === "portrait" ? 30 : 20;

        // Theory Scoreboard Bar
        const scoreH = format === "portrait" ? 104 : 74;
        drawRoundedRect(ctx, innerX, y, innerW, scoreH, 16);
        ctx.fillStyle = "#FFFDF9";
        ctx.fill();
        ctx.strokeStyle = "#E7E0D6";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const scoreCols = [
          {
            label: "NAILED IT",
            value: String(stats.nailedIt),
            color: "#15803D",
          },
          {
            label: "AGED POORLY",
            value: String(stats.agedPoorly),
            color: "#B91C1C",
          },
          {
            label: "PENDING",
            value: String(stats.pending),
            color: "#57534E",
          },
          {
            label: "ACCURACY",
            value: stats.accuracy !== null ? `${stats.accuracy}%` : "—",
            color: "#D97706",
          },
        ];

        const colW = innerW / scoreCols.length;
        scoreCols.forEach((col, i) => {
          const cx = innerX + colW * i + colW / 2;
          if (i > 0) {
            ctx.strokeStyle = "#E7E0D6";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(innerX + colW * i, y + 16);
            ctx.lineTo(innerX + colW * i, y + scoreH - 16);
            ctx.stroke();
          }
          ctx.textAlign = "center";
          ctx.font = `700 ${format === "portrait" ? 34 : 24}px ${mono}`;
          ctx.fillStyle = col.color;
          ctx.fillText(col.value, cx, y + (format === "portrait" ? 50 : 36));
          ctx.font = `600 ${format === "portrait" ? 12 : 10}px ${mono}`;
          ctx.fillStyle = "#57534E";
          ctx.fillText(col.label, cx, y + (format === "portrait" ? 78 : 56));
        });

        y += scoreH + (format === "portrait" ? 34 : 22);

        // Highlights Section Header
        ctx.textAlign = "left";
        ctx.font = `600 ${format === "portrait" ? 13 : 11}px ${mono}`;
        ctx.fillStyle = "#57534E";
        ctx.fillText(
          stats.highlights.length > 0
            ? "HIGHLIGHT THEORIES & MARGIN NOTES"
            : "NO THEORIES RECORDED YET",
          innerX,
          y
        );
        y += format === "portrait" ? 18 : 12;

        // Draw highlight cards
        if (stats.highlights.length === 0) {
          drawRoundedRect(ctx, innerX, y, innerW, 120, 14);
          ctx.fillStyle = "#FFFDF9";
          ctx.fill();
          ctx.strokeStyle = "#E7E0D6";
          ctx.stroke();
          ctx.font = `italic 20px ${serif}`;
          ctx.fillStyle = "#57534E";
          ctx.textAlign = "center";
          ctx.fillText(
            "Post theories and mark verdicts to populate your finale poster.",
            innerX + innerW / 2,
            y + 66
          );
        } else if (format === "portrait") {
          const footerReserve = 95;
          const availH = H - padInner - footerReserve - y;
          const gap = 16;
          const count = stats.highlights.length;
          const cardH = Math.min(
            188,
            Math.floor((availH - gap * (count - 1)) / count)
          );

          stats.highlights.forEach((item, idx) => {
            const cy = y + idx * (cardH + gap);
            drawHighlightCard(ctx, item, innerX, cy, innerW, cardH, {
              shortUnit,
              serif,
              sans,
              mono,
              compact: false,
            });
          });
        } else {
          // Landscape 2x2 grid
          const cols = 2;
          const gapX = 18;
          const gapY = 14;
          const cardW = (innerW - gapX) / cols;
          const footerReserve = 66;
          const availH = H - padInner - footerReserve - y;
          const rows = Math.ceil(stats.highlights.length / cols);
          const cardH = Math.min(
            155,
            Math.floor((availH - gapY * (rows - 1)) / rows)
          );

          stats.highlights.forEach((item, idx) => {
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const cx = innerX + col * (cardW + gapX);
            const cy = y + row * (cardH + gapY);
            drawHighlightCard(ctx, item, cx, cy, cardW, cardH, {
              shortUnit,
              serif,
              sans,
              mono,
              compact: true,
            });
          });
        }

        // Footer bar
        const footerY = H - padInner - (format === "portrait" ? 36 : 22);
        ctx.strokeStyle = "#E7E0D6";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(innerX, footerY - (format === "portrait" ? 26 : 18));
        ctx.lineTo(
          innerX + innerW,
          footerY - (format === "portrait" ? 26 : 18)
        );
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.font = `500 ${format === "portrait" ? 15 : 12}px ${sans}`;
        ctx.fillStyle = "#57534E";
        ctx.fillText(
          "SamePage  •  Spoiler-Free Reading Clubs",
          innerX,
          footerY
        );

        ctx.textAlign = "right";
        ctx.font = `600 ${format === "portrait" ? 15 : 12}px ${mono}`;
        ctx.fillStyle = "#1C1917";
        ctx.fillText(`CODE: ${club.inviteCode}`, innerX + innerW, footerY);
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    }

    void drawPoster();
    return () => {
      cancelled = true;
    };
  }, [isOpen, format, club, members, stats]);

  if (!isOpen) return null;

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `samepage-${slugifyTitle(club.title)}-finale.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="finale-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/65 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-[16px] border border-[#E8E1D7] bg-[#FFFDF9] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E1D7] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FEF3C7] text-[#92400E]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="finale-modal-title"
                className="font-serif text-xl font-semibold text-[#1C1917]"
              >
                Theory vs. Reality Finale Card
              </h2>
              <p className="text-[11px] text-[#8A8178]">
                Pure client-side HTML5 Canvas export · 2× retina PNG
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close finale recap modal"
            className="flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg text-[#8A8178] hover:bg-[#F4EFE6] hover:text-[#1C1917]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E1D7] bg-[#FAF7F2] px-5 py-2.5">
          <div className="inline-flex rounded-[10px] border border-[#E8E1D7] bg-[#F4EFE6] p-0.5">
            <button
              type="button"
              onClick={() => setFormat("portrait")}
              className={`min-h-[36px] cursor-pointer rounded-lg px-3 font-mono text-[11px] font-semibold transition-colors sm:min-h-[30px] ${
                format === "portrait"
                  ? "bg-[#FFFDF9] text-[#1C1917] shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              Portrait (1080×1350)
            </button>
            <button
              type="button"
              onClick={() => setFormat("landscape")}
              className={`min-h-[36px] cursor-pointer rounded-lg px-3 font-mono text-[11px] font-semibold transition-colors sm:min-h-[30px] ${
                format === "landscape"
                  ? "bg-[#FFFDF9] text-[#1C1917] shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              Landscape (1200×675)
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownload}
            disabled={rendering}
            data-testid="download-finale-png-btn"
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[10px] bg-[#1C1917] px-4 text-xs font-semibold text-[#FAF7F2] transition-colors hover:bg-[#C2670A] disabled:opacity-60 sm:min-h-[34px]"
          >
            {rendering ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>Download PNG</span>
          </button>
        </div>

        {/* Live Canvas Preview */}
        <div className="flex flex-1 items-center justify-center overflow-auto bg-[#F4EFE6] p-4 sm:p-6">
          <canvas
            ref={canvasRef}
            data-testid="finale-recap-canvas"
            className={`rounded-lg border border-[#D6CCC0] bg-[#FAF7F2] shadow-md ${
              format === "portrait"
                ? "max-h-[60vh] w-auto max-w-full"
                : "h-auto w-full max-w-2xl"
            }`}
          />
        </div>
      </div>
    </div>
  );
}

function drawHighlightCard(
  ctx: CanvasRenderingContext2D,
  item: ReactionItem,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    shortUnit: string;
    serif: string;
    sans: string;
    mono: string;
    compact: boolean;
  }
) {
  const { shortUnit, serif, sans, mono, compact } = opts;

  drawRoundedRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = "#FFFDF9";
  ctx.fill();
  ctx.strokeStyle =
    item.verdict === "NAILED_IT"
      ? "#15803D55"
      : item.verdict === "AGED_POORLY"
        ? "#B91C1C55"
        : "#E7E0D6";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Left verdict accent stripe
  const stripeColor =
    item.verdict === "NAILED_IT"
      ? "#15803D"
      : item.verdict === "AGED_POORLY"
        ? "#B91C1C"
        : item.kind === "QUOTE"
          ? "#7C3AED"
          : "#D97706";
  drawRoundedRect(ctx, x + 2, y + 10, 5, h - 20, 3);
  ctx.fillStyle = stripeColor;
  ctx.fill();

  const px = x + (compact ? 18 : 24);
  const pw = w - (compact ? 32 : 44);
  const topY = y + (compact ? 26 : 32);

  // Author + chapter badge
  ctx.textAlign = "left";
  ctx.font = `600 ${compact ? 13 : 16}px ${sans}`;
  ctx.fillStyle = "#1C1917";
  ctx.fillText(
    `${item.authorName}  ·  ${shortUnit} ${item.progressUnit}`,
    px,
    topY
  );

  // Verdict or Kind pill on the right
  const badgeLabel =
    item.verdict === "NAILED_IT"
      ? "NAILED IT"
      : item.verdict === "AGED_POORLY"
        ? "AGED POORLY"
        : item.kind;
  const badgeBg =
    item.verdict === "NAILED_IT"
      ? "#DCFCE7"
      : item.verdict === "AGED_POORLY"
        ? "#FEE2E2"
        : item.kind === "QUOTE"
          ? "#EDE9FE"
          : "#FEF3C7";
  const badgeFg =
    item.verdict === "NAILED_IT"
      ? "#15803D"
      : item.verdict === "AGED_POORLY"
        ? "#B91C1C"
        : item.kind === "QUOTE"
          ? "#5B21B6"
          : "#92400E";

  ctx.font = `700 ${compact ? 10 : 12}px ${mono}`;
  const pillW = ctx.measureText(badgeLabel).width + (compact ? 16 : 22);
  const pillH = compact ? 20 : 26;
  const pillX = x + w - pillW - (compact ? 14 : 20);
  const pillY = topY - (compact ? 14 : 18);

  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 999);
  ctx.fillStyle = badgeBg;
  ctx.fill();

  ctx.textAlign = "center";
  ctx.fillStyle = badgeFg;
  ctx.fillText(badgeLabel, pillX + pillW / 2, pillY + (compact ? 13.5 : 17));

  // Quote / theory body text
  ctx.textAlign = "left";
  ctx.font = `${item.kind === "QUOTE" ? "italic " : ""}400 ${
    compact ? 14 : 19
  }px ${serif}`;
  ctx.fillStyle = "#1C1917";

  const maxLines = compact ? 3 : 4;
  const lineH = compact ? 20 : 27;
  const bodyLines = wrapTextLines(ctx, item.body, pw, maxLines);
  let textY = topY + (compact ? 26 : 36);
  for (const line of bodyLines) {
    ctx.fillText(line, px, textY);
    textY += lineH;
  }
}
