"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Highlighter,
  KeyRound,
  List,
  Lock,
} from "lucide-react";

export interface ChapterTocItem {
  unit: number;
  title: string;
  isLocked?: boolean;
  isSealed?: boolean;
}

interface EditorialManuscriptPaneProps {
  unitLabel: string;
  chapterNumber: number;
  totalUnits: number;
  chapterTitle: string;
  pageLabel?: string;
  paragraphs: string[];
  highlights?: string[];
  /** Inline amber locked-vault pill rendered inside the reading flow (like Leo's pane in Design Board 01) */
  inlineLockedVaultLabel?: string | null;
  onInlineVaultClick?: () => void;
  /** Chapter / Page navigation */
  canGoPrev?: boolean;
  canGoNext?: boolean;
  nextIsLocked?: boolean;
  nextIsSealed?: boolean;
  onPrevChapter?: () => void;
  onNextChapter?: () => void;
  /** Optional Table of Contents drawer for quick chapter jumping */
  chapterList?: ChapterTocItem[];
  onSelectChapter?: (unit: number) => void;
  /** Enables Left/Right keyboard arrows for page turns (best for single-reader view) */
  enableKeyboardNav?: boolean;
  /** Enables selecting any sentence in the prose to attach a highlighted margin note */
  onHighlightSelection?: (selectedText: string) => void;
  /** Optional custom empty/companion folio rendered when no book prose is uploaded yet */
  emptyFolioSlot?: ReactNode;
  /** True while the chapter prose is being fetched (shows a skeleton instead of the empty folio) */
  isLoadingProse?: boolean;
  /** Right-hand marginalia column (notes, composer, shielded pill, wax-seal certificate) */
  marginSlot: ReactNode;
}

const FONT_SIZES = [
  { label: "S", proseClass: "text-[14.5px] leading-[1.68]" },
  { label: "M", proseClass: "text-[15.5px] sm:text-[16px] leading-[1.72]" },
  { label: "L", proseClass: "text-[17.5px] sm:text-[18px] leading-[1.76]" },
] as const;

const PARAGRAPHS_PER_PAGE = 5;

function renderParagraphWithHighlights(
  text: string,
  highlights: string[]
): ReactNode {
  const activeHighlights = highlights.filter((h) => h && h.length >= 8);
  if (activeHighlights.length === 0) return text;

  const lower = text.toLowerCase();
  for (const snippet of activeHighlights) {
    const idx = lower.indexOf(snippet.toLowerCase());
    if (idx !== -1) {
      const before = text.slice(0, idx);
      const match = text.slice(idx, idx + snippet.length);
      const after = text.slice(idx + snippet.length);
      return (
        <>
          {before}
          <mark className="editorial-highlight text-[#1A1917]">{match}</mark>
          {renderParagraphWithHighlights(after, activeHighlights)}
        </>
      );
    }
  }
  return text;
}

export function EditorialManuscriptPane({
  unitLabel,
  chapterNumber,
  totalUnits,
  chapterTitle,
  pageLabel,
  paragraphs,
  highlights = [],
  inlineLockedVaultLabel = null,
  onInlineVaultClick,
  canGoPrev = false,
  canGoNext = false,
  nextIsLocked = false,
  nextIsSealed = false,
  onPrevChapter,
  onNextChapter,
  chapterList = [],
  onSelectChapter,
  enableKeyboardNav = false,
  onHighlightSelection,
  emptyFolioSlot,
  isLoadingProse = false,
  marginSlot,
}: EditorialManuscriptPaneProps) {
  const [pendingSelection, setPendingSelection] = useState<string | null>(null);
  const [fontIdx, setFontIdx] = useState<number>(1);
  const [tocOpen, setTocOpen] = useState(false);
  const [subPage, setSubPage] = useState(0);
  const [prevChapterKey, setPrevChapterKey] = useState(chapterNumber);

  // Reset sub-page when chapter changes
  if (prevChapterKey !== chapterNumber) {
    setPrevChapterKey(chapterNumber);
    setSubPage(0);
    setPendingSelection(null);
  }

  const totalSubPages = Math.max(
    1,
    Math.ceil(paragraphs.length / PARAGRAPHS_PER_PAGE)
  );
  const safeSubPage = Math.min(subPage, totalSubPages - 1);

  const visibleParagraphs = useMemo(() => {
    if (paragraphs.length <= PARAGRAPHS_PER_PAGE) return paragraphs;
    const start = safeSubPage * PARAGRAPHS_PER_PAGE;
    return paragraphs.slice(start, start + PARAGRAPHS_PER_PAGE);
  }, [paragraphs, safeSubPage]);

  const canPrevPage = safeSubPage > 0 || canGoPrev;
  const canNextPage = safeSubPage < totalSubPages - 1 || canGoNext;
  const isAtChapterEnd = safeSubPage === totalSubPages - 1;

  const handlePrevPage = () => {
    if (safeSubPage > 0) {
      setSubPage(safeSubPage - 1);
      return;
    }
    if (canGoPrev && onPrevChapter) {
      onPrevChapter();
    }
  };

  const handleNextPage = () => {
    if (safeSubPage < totalSubPages - 1) {
      setSubPage(safeSubPage + 1);
      return;
    }
    if (canGoNext && onNextChapter) {
      onNextChapter();
    }
  };

  useEffect(() => {
    if (!enableKeyboardNav) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft" && canPrevPage) {
        e.preventDefault();
        handlePrevPage();
      } else if (e.key === "ArrowRight" && canNextPage) {
        e.preventDefault();
        handleNextPage();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enableKeyboardNav, canPrevPage, canNextPage, safeSubPage, chapterNumber]);

  const handleMouseUp = () => {
    if (!onHighlightSelection || typeof window === "undefined") return;
    const sel = window.getSelection()?.toString().trim() ?? "";
    if (sel.length >= 12 && sel.length <= 260) {
      setPendingSelection(sel);
    } else {
      setPendingSelection(null);
    }
  };

  const hasProse = visibleParagraphs.length > 0;
  const firstParagraph = visibleParagraphs[0] ?? "";
  const remainingParagraphs = visibleParagraphs.slice(1);
  const shortUnit =
    unitLabel === "Chapter"
      ? "Ch."
      : unitLabel === "Episode"
        ? "Ep."
        : unitLabel;

  const showNavControls = Boolean(onPrevChapter || onNextChapter);

  return (
    <div className="grid flex-1 xl:grid-cols-[minmax(0,1.52fr)_minmax(235px,0.98fr)] xl:divide-x xl:divide-[#E8E1D7]">
      {/* LEFT SUB-COLUMN: TYPESET BOOK MANUSCRIPT */}
      <div
        onMouseUp={handleMouseUp}
        className="relative flex flex-col justify-between px-6 py-6 sm:px-8 sm:py-7"
      >
        <div>
          {/* Running Chapter Eyebrow + Editorial Reading Tools */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-[#8A8178]">
              {unitLabel} {chapterNumber}
              {totalSubPages > 1
                ? ` · Page ${safeSubPage + 1}/${totalSubPages}`
                : ""}
            </span>

            <div className="flex items-center gap-1.5">
              {/* Font Size Control (A- / A+) */}
              <div
                aria-label="Reading text size"
                className="inline-flex items-center rounded-md border border-[#E8E1D7] bg-[#FAF7F2] p-0.5"
              >
                <button
                  type="button"
                  disabled={fontIdx === 0}
                  onClick={() => setFontIdx((i) => Math.max(0, i - 1))}
                  title="Smaller text"
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded font-serif text-[11px] font-medium text-[#57534E] transition-colors hover:bg-[#FFFDF9] hover:text-[#1A1917] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  A−
                </button>
                <button
                  type="button"
                  disabled={fontIdx === FONT_SIZES.length - 1}
                  onClick={() =>
                    setFontIdx((i) => Math.min(FONT_SIZES.length - 1, i + 1))
                  }
                  title="Larger text"
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded font-serif text-[12px] font-semibold text-[#57534E] transition-colors hover:bg-[#FFFDF9] hover:text-[#1A1917] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  A+
                </button>
              </div>

              {/* Table of Contents Popover Trigger */}
              {chapterList.length > 0 && onSelectChapter && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setTocOpen((prev) => !prev)}
                    className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 font-mono text-[10px] font-medium transition-colors ${
                      tocOpen
                        ? "border-[#1A1917] bg-[#1A1917] text-[#FAF7F2]"
                        : "border-[#E8E1D7] bg-[#FAF7F2] text-[#57534E] hover:border-[#D6CCC0] hover:text-[#1A1917]"
                    }`}
                  >
                    <List className="h-3 w-3" />
                    <span className="hidden sm:inline">Contents</span>
                  </button>

                  {tocOpen && (
                    <div className="animate-banner-reveal absolute right-0 top-9 z-30 max-h-64 w-60 overflow-y-auto rounded-[10px] border border-[#E8E1D7] bg-[#FFFDF9] p-1.5 shadow-[0_12px_32px_-8px_rgba(28,25,23,0.2)]">
                      <div className="border-b border-[#E8E1D7] px-2.5 py-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[#8A8178]">
                        Table of Contents
                      </div>
                      <div className="mt-1 space-y-0.5">
                        {chapterList.map((item) => {
                          const isCurrent = item.unit === chapterNumber;
                          return (
                            <button
                              key={item.unit}
                              type="button"
                              onClick={() => {
                                setTocOpen(false);
                                onSelectChapter(item.unit);
                              }}
                              className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[11.5px] transition-colors ${
                                isCurrent
                                  ? "bg-[#FEF3C7]/70 font-semibold text-[#1A1917]"
                                  : item.isLocked
                                    ? "text-[#8A8178] hover:bg-[#FAF7F2]"
                                    : "text-[#57534E] hover:bg-[#FAF7F2] hover:text-[#1A1917]"
                              }`}
                            >
                              <span className="truncate">
                                <span className="font-mono text-[10px] text-[#8A8178]">
                                  {shortUnit} {item.unit}
                                </span>{" "}
                                · {item.title}
                              </span>
                              {item.isSealed ? (
                                <KeyRound className="h-3 w-3 shrink-0 text-[#991B1B]" />
                              ) : item.isLocked ? (
                                <Lock className="h-3 w-3 shrink-0 text-[#D97706]" />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Compact Top Prev/Next Arrows */}
              {showNavControls && (
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    disabled={!canPrevPage}
                    onClick={handlePrevPage}
                    aria-label="Previous page"
                    title="Previous page"
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#E8E1D7] bg-[#FAF7F2] text-[#57534E] transition-colors hover:border-[#D6CCC0] hover:text-[#1A1917] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!canNextPage}
                    onClick={handleNextPage}
                    aria-label="Next page"
                    title="Next page"
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#E8E1D7] bg-[#FAF7F2] text-[#57534E] transition-colors hover:border-[#D6CCC0] hover:text-[#1A1917] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Editorial Serif Chapter Heading */}
          <h2 className="mt-1.5 font-serif text-[25px] font-normal leading-[1.18] tracking-[-0.015em] text-[#1A1917] sm:text-[28px]">
            {chapterTitle}
          </h2>

          {/* Floating Selection → Highlight & Annotate Pill */}
          {pendingSelection && onHighlightSelection && (
            <div className="animate-banner-reveal mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#D97706]/35 bg-[#FEF3C7]/70 px-3 py-1.5 text-xs text-[#92400E]">
              <span className="truncate font-serif italic">
                &ldquo;{pendingSelection}&rdquo;
              </span>
              <button
                type="button"
                onClick={() => {
                  onHighlightSelection(pendingSelection);
                  setPendingSelection(null);
                }}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md bg-[#1A1917] px-2.5 py-1 font-sans text-[11px] font-medium text-[#FAF7F2] hover:bg-[#D97706]"
              >
                <Highlighter className="h-3 w-3" />
                <span>Attach to Note</span>
              </button>
            </div>
          )}

          {/* Prose Body or Companion Mode Folio */}
          {hasProse ? (
            <div
              className={`mt-5 space-y-4 font-serif text-[#1A1917] ${FONT_SIZES[fontIdx].proseClass}`}
            >
              <p className={safeSubPage === 0 ? "editorial-dropcap" : ""}>
                {renderParagraphWithHighlights(firstParagraph, highlights)}
              </p>

              {/* Inline Locked Vault Callout Pill (matching Leo's pane in Design Board 01) */}
              {inlineLockedVaultLabel && isAtChapterEnd && (
                <div className="py-1">
                  <button
                    type="button"
                    onClick={onInlineVaultClick}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#D97706]/30 bg-[#FEF3C7]/70 px-3.5 py-1.5 font-sans text-[11.5px] font-medium text-[#92400E] transition-colors hover:border-[#D97706] hover:bg-[#FEF3C7]"
                  >
                    <Lock className="h-3 w-3 shrink-0 text-[#D97706]" />
                    <span>{inlineLockedVaultLabel}</span>
                  </button>
                </div>
              )}

              {remainingParagraphs.map((para, idx) => (
                <p key={idx}>
                  {renderParagraphWithHighlights(para, highlights)}
                </p>
              ))}
            </div>
          ) : (
            <div className="mt-5 flex-1">
              {isLoadingProse ? (
                <div className="space-y-3" aria-busy="true">
                  <div className="h-4 w-full animate-pulse rounded bg-[#F4EFE6]" />
                  <div className="h-4 w-[94%] animate-pulse rounded bg-[#F4EFE6]" />
                  <div className="h-4 w-[88%] animate-pulse rounded bg-[#F4EFE6]" />
                  <div className="h-4 w-[96%] animate-pulse rounded bg-[#F4EFE6]" />
                  <div className="h-4 w-[60%] animate-pulse rounded bg-[#F4EFE6]" />
                </div>
              ) : (
                emptyFolioSlot
              )}
            </div>
          )}
        </div>

        {/* BOTTOM EDITORIAL PAGE-TURN FOOTER (Prev Page · Folio · Next Page) */}
        {showNavControls && (
          <div className="mt-7 flex items-center justify-between gap-2 border-t border-[#E8E1D7] pt-4">
            <button
              type="button"
              disabled={!canPrevPage}
              onClick={handlePrevPage}
              data-testid="prev-page-btn"
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-[#E8E1D7] bg-[#FAF7F2] px-3.5 text-[11.5px] font-medium text-[#1A1917] transition-colors hover:border-[#D6CCC0] hover:bg-[#F4EFE6] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5 text-[#57534E]" />
              <span>Prev Page</span>
            </button>

            <span className="hidden font-mono text-[10px] uppercase tracking-[0.08em] text-[#8A8178] sm:inline">
              {pageLabel ? `${pageLabel} · ` : ""}
              {shortUnit} {chapterNumber} / {totalUnits}
            </span>

            <button
              type="button"
              disabled={!canNextPage}
              onClick={handleNextPage}
              data-testid="next-page-btn"
              className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[11.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                isAtChapterEnd && nextIsSealed
                  ? "border-[#991B1B]/35 bg-[#FFF7ED] text-[#991B1B] hover:border-[#991B1B] hover:bg-[#FFEDD5]"
                  : isAtChapterEnd && nextIsLocked
                    ? "border-[#D97706]/35 bg-[#FEF3C7]/60 text-[#92400E] hover:border-[#D97706] hover:bg-[#FEF3C7]"
                    : "border-[#E8E1D7] bg-[#FAF7F2] text-[#1A1917] hover:border-[#D6CCC0] hover:bg-[#F4EFE6]"
              }`}
            >
              {isAtChapterEnd && nextIsSealed && (
                <KeyRound className="h-3 w-3 shrink-0" />
              )}
              {isAtChapterEnd && !nextIsSealed && nextIsLocked && (
                <Lock className="h-3 w-3 shrink-0" />
              )}
              <span>
                {isAtChapterEnd && nextIsSealed
                  ? `Unseal ${shortUnit} ${chapterNumber + 1}`
                  : "Next Page"}
              </span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* RIGHT SUB-COLUMN: MARGINALIA, COMPOSER & PROOF-OF-READ */}
      <aside className="flex flex-col justify-between gap-4 border-t border-[#E8E1D7] bg-[#FAF7F2]/35 px-4 py-5 xl:border-t-0">
        {marginSlot}
      </aside>
    </div>
  );
}
