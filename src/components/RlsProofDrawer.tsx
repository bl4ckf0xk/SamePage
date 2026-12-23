"use client";

import { useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Database,
} from "lucide-react";
import type { ClubFeedResponse } from "@/lib/validation";

interface RlsProofDrawerProps {
  feed: ClubFeedResponse | null;
  actorLabel?: string;
  modeLabel?: string;
}

const ACTIVE_SQL_SNIPPET = `-- 1. PostgreSQL 17 Row-Level Security Policy on public.reactions
-- Executed automatically as role 'authenticated' via Amplify Gen 3 Data API.
CREATE POLICY "spoiler_shield_select"
  ON public.reactions FOR SELECT TO authenticated
  USING (
    club_id IN (SELECT private.my_club_ids())
    AND (
      author_id = (SELECT auth.uid())
      OR progress_unit <= COALESCE(private.my_club_progress(club_id), -1)
    )
  );

-- 2. Spoiler-Shielded Chapter Prose Policy on public.club_chapters
CREATE POLICY "club_chapters_select_spoiler_shield"
  ON public.club_chapters FOR SELECT TO authenticated
  USING (
    club_id IN (SELECT private.my_club_ids())
    AND (
      updated_by = (SELECT auth.uid())
      OR progress_unit <= COALESCE(private.my_club_progress(club_id), -1)
    )
  );

-- 3. Target-Only Proof-of-Read Gate Trigger on public.memberships
-- Blocks direct PostgREST PATCH jumps past the highest unpassed checkpoint in (old, new].
-- SHA-256 answer hashes live exclusively in private.checkpoint_secrets (0 answer bytes on wire).
CREATE TRIGGER memberships_checkpoint_gate_trg
  BEFORE INSERT OR UPDATE ON public.memberships
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_checkpoint_gate_on_progress();`;

export function RlsProofDrawer({
  feed,
  actorLabel = "Leo",
  modeLabel = "DUAL-PANE READING INTERFACE",
}: RlsProofDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"json" | "sql">("json");
  const [copied, setCopied] = useState(false);

  const rls = feed?.rlsProof;
  const gate = rls?.actingProgressGate ?? 6;
  const withheld = rls?.lockedRowsWithheldByPostgres ?? 0;
  const unlocked = rls?.unlockedRowsReturnedByPostgres ?? 0;
  const seals = rls?.sealedCheckpointsActive ?? 0;

  const encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
  const byteLen = (val: unknown): number => {
    if (val === undefined || val === null) return 0;
    const str = typeof val === "string" ? val : JSON.stringify(val);
    return encoder ? encoder.encode(str).length : str.length;
  };
  const clientSpoilerBytes = feed
    ? feed.unlockedReactions
        .filter(
          (r) =>
            r.authorId !== feed.membership.userId &&
            r.progressUnit > feed.membership.currentProgress
        )
        .reduce((sum, r) => sum + byteLen(r.body), 0)
    : 0;
  const clientAnswerBytes = feed
    ? feed.checkpoints.reduce((sum, cp) => {
        const rec = cp as unknown as Record<string, unknown>;
        return (
          sum +
          byteLen(rec.answer) +
          byteLen(rec.answers) +
          byteLen(rec.answer_hashes) +
          byteLen(rec.answerHashes)
        );
      }, 0)
    : 0;
  const spoilerBytes = Math.max(
    rls?.futureSpoilerBytesOnWire ?? 0,
    clientSpoilerBytes
  );
  const answerBytes = Math.max(
    rls?.checkpointAnswerBytesOnWire ?? 0,
    clientAnswerBytes
  );
  const zeroLeak = spoilerBytes === 0 && answerBytes === 0;
  const rawJson = feed ? JSON.stringify(feed, null, 2) : "{}";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        activeTab === "json" ? rawJson : ACTIVE_SQL_SNIPPET
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <section
      aria-label="Live PostgreSQL 17 RLS Wire Proof"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#181614]/96 text-[#FAF7F2] backdrop-blur-md shadow-[0_-8px_28px_rgba(24,22,20,0.28)]"
    >
      {/* Direction A Dark Editorial Specification Bar */}
      <div className="mx-auto flex min-h-[48px] max-w-[1440px] items-center justify-between gap-3 px-4 py-2 sm:px-6">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          data-testid="rls-drawer-toggle"
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
        >
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
              zeroLeak ? "bg-[#059669]" : "bg-[#DC2626]"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-white" />
          </span>

          <div className="flex min-w-0 flex-col">
            <span className="truncate font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#FAF7F2]">
              VERIFIED PROOF-OF-READ ENGINE
            </span>
            <span className="truncate font-mono text-[9.5px] uppercase tracking-[0.06em] text-[#A8A29E]">
              SAMEPAGE WIRE PROOF V2.1 // {actorLabel.toUpperCase()} GATE: CH.{" "}
              {gate} · {withheld} WITHHELD
            </span>
          </div>

          <div className="hidden items-center gap-2 border-l border-white/12 pl-4 font-mono text-[10px] uppercase tracking-[0.08em] text-[#D6CCC0] xl:flex">
            <span>{modeLabel}</span>
            <span className="text-[#8A8178]">·</span>
            <span>SPOILER-FREE SYNCHRONIZATION</span>
            <span className="text-[#8A8178]">·</span>
            <span className={zeroLeak ? "text-[#34D399]" : "text-[#F87171]"}>
              ZERO LEAK ({spoilerBytes}B SPOILER / {answerBytes}B ANSWER)
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="inline-flex min-h-[30px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-white/15 bg-[#24211E] px-3 font-mono text-[10.5px] font-medium text-[#FAF7F2] transition-colors hover:border-[#D97706] hover:text-[#FDE68A]"
        >
          <span>{isOpen ? "Hide Proof" : "Wire Proof"}</span>
          {isOpen ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* Expanded Inspector Panel */}
      {isOpen && (
        <div className="border-t border-white/10 bg-[#12100E]">
          <div className="mx-auto max-w-[1440px] px-4 py-3 sm:px-6">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-white/10 bg-[#1C1917] p-0.5">
                <button
                  type="button"
                  onClick={() => setActiveTab("json")}
                  className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1.5 rounded-md px-3 font-mono text-[11px] font-semibold transition-colors ${
                    activeTab === "json"
                      ? "bg-[#D97706] text-[#FFFDF9]"
                      : "text-[#A8A29E] hover:text-[#FAF7F2]"
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  <span>Live JSON ({actorLabel})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("sql")}
                  className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1.5 rounded-md px-3 font-mono text-[11px] font-semibold transition-colors ${
                    activeTab === "sql"
                      ? "bg-[#D97706] text-[#FFFDF9]"
                      : "text-[#A8A29E] hover:text-[#FAF7F2]"
                  }`}
                >
                  <Database className="h-3.5 w-3.5" />
                  <span>PG17 Policy &amp; Trigger SQL</span>
                </button>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="hidden items-center gap-2 font-mono text-[11px] text-[#A8A29E] md:flex">
                  <span>
                    role:{" "}
                    <strong className="text-[#FAF7F2]">
                      {rls?.postgresRole ?? "authenticated"}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    returned:{" "}
                    <strong className="text-[#34D399]">{unlocked}</strong>
                  </span>
                  <span>·</span>
                  <span>
                    withheld:{" "}
                    <strong className="text-[#FDE68A]">{withheld}</strong>
                  </span>
                  <span>·</span>
                  <span>
                    seals: <strong className="text-[#FDBA74]">{seals}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-md border border-white/12 bg-[#1C1917] px-2.5 font-mono text-[11px] text-[#E8E1D7] transition-colors hover:border-[#D97706]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-[#34D399]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <pre
              data-testid="rls-drawer-code"
              className="max-h-60 overflow-auto rounded-lg border border-white/10 bg-[#0A0908] p-3.5 font-mono text-[11.5px] leading-relaxed text-[#E8E1D7]"
            >
              {activeTab === "json" ? rawJson : ACTIVE_SQL_SNIPPET}
            </pre>
          </div>
        </div>
      )}
    </section>
  );
}
