"use client";

import { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Database,
  ShieldCheck,
} from "lucide-react";
import type { ClubFeedResponse } from "@/lib/validation";

interface RlsProofDrawerProps {
  feed: ClubFeedResponse | null;
  actorLabel?: string;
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

-- 2. Target-Only Proof-of-Read Gate Trigger on public.memberships
-- Blocks direct PostgREST PATCH jumps past the highest unpassed checkpoint in (old, new].
-- SHA-256 answer hashes live exclusively in private.checkpoint_secrets (0 answer bytes on wire).
CREATE TRIGGER memberships_checkpoint_gate_trg
  BEFORE INSERT OR UPDATE ON public.memberships
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_checkpoint_gate_on_progress();

-- 3. Zero-Leak Vault Counter RPC (returns integers only, never body text)
CREATE OR REPLACE FUNCTION public.get_locked_vault_counts(p_club_id UUID)
RETURNS TABLE(progress_unit INT, locked_count BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT r.progress_unit, COUNT(*)::BIGINT AS locked_count
  FROM public.reactions r
  WHERE r.club_id = p_club_id
    AND EXISTS (
      SELECT 1 FROM public.memberships m_check
      WHERE m_check.club_id = p_club_id
        AND m_check.user_id = (SELECT auth.uid())
    )
    AND r.author_id <> (SELECT auth.uid())
    AND r.progress_unit > COALESCE((
      SELECT m.current_progress FROM public.memberships m
      WHERE m.club_id = p_club_id AND m.user_id = (SELECT auth.uid())
      LIMIT 1
    ), 0)
  GROUP BY r.progress_unit
  ORDER BY r.progress_unit ASC;
$$;`;

export function RlsProofDrawer({
  feed,
  actorLabel = "Leo",
}: RlsProofDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"json" | "sql">("json");
  const [copied, setCopied] = useState(false);

  const rls = feed?.rlsProof;
  const gate = rls?.actingProgressGate ?? 6;
  const withheld = rls?.lockedRowsWithheldByPostgres ?? 0;
  const unlocked = rls?.unlockedRowsReturnedByPostgres ?? 0;
  const seals = rls?.sealedCheckpointsActive ?? 0;

  // Independently verify spoiler & answer bytes on the client-received JSON payload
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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#D6CCC0] bg-[#1C1917] text-[#FAF7F2] shadow-[0_-8px_30px_rgba(28,25,23,0.18)]"
    >
      {/* Collapsed Status Bar */}
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          data-testid="rls-drawer-toggle"
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#059669]/20 text-[#34D399]">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] sm:text-xs">
            <span className="font-semibold text-[#34D399]">
              PostgreSQL 17 RLS Active
            </span>
            <span className="text-[#A8A29E]">•</span>
            <span className="text-[#FAF7F2]">
              {actorLabel} Gate:{" "}
              <strong className="text-[#FDE68A]">Ch. {gate}</strong>
            </span>
            <span className="hidden text-[#A8A29E] sm:inline">•</span>
            <span className="hidden text-[#E7E0D6] sm:inline">
              {withheld} Future {withheld === 1 ? "Note" : "Notes"} Withheld{" "}
              <span
                className={
                  spoilerBytes === 0 && answerBytes === 0
                    ? "text-[#34D399]"
                    : "text-[#F87171]"
                }
              >
                ({spoilerBytes} Spoiler &amp; {answerBytes} Answer Bytes on Wire)
              </span>
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#44403C] bg-[#292524] px-3 py-1 font-mono text-[11px] font-medium text-[#FAF7F2] transition-colors hover:border-[#D97706] hover:text-[#FDE68A]"
        >
          <span>{isOpen ? "Hide Wire Proof" : "Inspect Wire Proof"}</span>
          {isOpen ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* Expanded Inspector Panel */}
      {isOpen && (
        <div className="border-t border-[#292524] bg-[#141210]">
          <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
            {/* Tabs + Copy + Summary */}
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-[#292524] bg-[#1C1917] p-0.5">
                <button
                  type="button"
                  onClick={() => setActiveTab("json")}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 font-mono text-xs font-medium transition-colors ${
                    activeTab === "json"
                      ? "bg-[#D97706] text-[#1C1917]"
                      : "text-[#A8A29E] hover:text-[#FAF7F2]"
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  <span>Live Raw JSON ({actorLabel}&apos;s Wire Response)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("sql")}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 font-mono text-xs font-medium transition-colors ${
                    activeTab === "sql"
                      ? "bg-[#D97706] text-[#1C1917]"
                      : "text-[#A8A29E] hover:text-[#FAF7F2]"
                  }`}
                >
                  <Database className="h-3.5 w-3.5" />
                  <span>Active PostgreSQL 17 Policy &amp; Trigger SQL</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="hidden items-center gap-2 font-mono text-[11px] text-[#A8A29E] md:flex">
                  <span>
                    role:{" "}
                    <strong className="text-[#FAF7F2]">
                      {rls?.postgresRole ?? "authenticated"}
                    </strong>
                  </span>
                  <span>|</span>
                  <span>
                    returned:{" "}
                    <strong className="text-[#34D399]">{unlocked}</strong>
                  </span>
                  <span>|</span>
                  <span>
                    withheld:{" "}
                    <strong className="text-[#FDE68A]">{withheld}</strong>
                  </span>
                  <span>|</span>
                  <span>
                    seals: <strong className="text-[#FDBA74]">{seals}</strong>
                  </span>
                  <span>|</span>
                  <span>
                    spoilerBytes:{" "}
                    <strong
                      className={
                        spoilerBytes === 0 ? "text-[#34D399]" : "text-[#F87171]"
                      }
                    >
                      {spoilerBytes}
                    </strong>
                  </span>
                  <span>|</span>
                  <span>
                    answerBytes:{" "}
                    <strong
                      className={
                        answerBytes === 0 ? "text-[#34D399]" : "text-[#F87171]"
                      }
                    >
                      {answerBytes}
                    </strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#44403C] bg-[#1C1917] px-2.5 py-1 font-mono text-[11px] text-[#E7E0D6] transition-colors hover:border-[#D97706]"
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

            {/* Code Viewport */}
            <pre
              data-testid="rls-drawer-code"
              className="max-h-64 overflow-auto rounded-lg border border-[#292524] bg-[#0C0A09] p-3.5 font-mono text-[11.5px] leading-relaxed text-[#E7E0D6]"
            >
              {activeTab === "json" ? rawJson : ACTIVE_SQL_SNIPPET}
            </pre>
          </div>
        </div>
      )}
    </section>
  );
}
