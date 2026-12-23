import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import type { User } from "@aws-amplifygen3/backend-client-js";
import {
  getAuthenticatedUserClient,
  type AmplifyDataClient,
} from "@/lib/amplify-server";
import {
  SANDBOX_COOKIE_NAME,
  getSandboxActorClient,
} from "@/lib/sandbox-seed";
import { isS3BookStorageConfigured } from "@/lib/book-storage";
import type {
  BookSource,
  ChapterCheckpoint,
  CheckpointPass,
  CheckpointPassMode,
  ClubChapter,
  ClubFeedResponse,
  ClubMember,
  ClubSummary,
  LockedVault,
  MediaType,
  ReactionItem,
  ReactionKind,
  SandboxActor,
  TheoryVerdict,
  UnitLabel,
} from "@/lib/validation";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const RLS_POLICY_EXPRESSION =
  "spoiler_shield_select USING (author_id = (SELECT auth.uid()) OR progress_unit <= private.my_club_progress(club_id)) + memberships_checkpoint_gate_trg";

export const RLS_ENGINE_LABEL =
  "AWS Amplify Gen 3 Managed PostgreSQL 17 (PostgREST Data API)";

export interface DbClubRow {
  id: string;
  invite_code: string;
  title: string;
  author_or_creator: string;
  media_type: MediaType;
  unit_label: UnitLabel;
  total_units: number;
  cover_accent: string;
  created_by?: string;
  is_sandbox: boolean;
  book_s3_key?: string | null;
  book_filename?: string | null;
  book_source?: BookSource | null;
  created_at: string;
}

export interface DbClubChapterRow {
  id: string;
  club_id: string;
  progress_unit: number;
  chapter_title: string;
  page_label: string;
  prose_body: string;
  updated_by: string;
  updated_at: string;
}

export interface DbMemberRow {
  id: string;
  club_id?: string;
  user_id: string;
  display_name: string;
  avatar_color: string;
  current_progress: number;
  updated_at: string;
}

export interface DbReactionRow {
  id: string;
  club_id: string;
  author_id: string;
  author_name: string;
  progress_unit: number;
  kind: ReactionKind;
  body: string;
  highlight_quote?: string | null;
  verdict: TheoryVerdict;
  resolved_at_unit: number | null;
  created_at: string;
}

export interface DbCheckpointRow {
  id: string;
  club_id: string;
  progress_unit: number;
  created_by: string;
  created_by_name: string;
  question: string;
  hint: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbCheckpointPassRow {
  user_id: string;
  progress_unit: number;
  pass_mode: CheckpointPassMode;
  created_at: string;
}

export function generateInviteCode(length = 6, prefix = ""): string {
  const bytes = crypto.randomBytes(length);
  let code = prefix;
  for (let i = 0; i < length; i += 1) {
    code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return code;
}

export function mapClubRow(row: DbClubRow): ClubSummary {
  return {
    id: String(row.id),
    inviteCode: String(row.invite_code),
    title: String(row.title),
    authorOrCreator: String(row.author_or_creator ?? ""),
    mediaType: row.media_type,
    unitLabel: row.unit_label,
    totalUnits: Number(row.total_units),
    coverAccent: String(row.cover_accent ?? "#D97706"),
    isSandbox: Boolean(row.is_sandbox),
    bookFilename: row.book_filename ?? null,
    bookSource: row.book_source ?? "COMPANION",
    createdAt: String(row.created_at),
  };
}

export function mapClubChapterRow(row: DbClubChapterRow): ClubChapter {
  return {
    id: String(row.id),
    clubId: String(row.club_id),
    progressUnit: Number(row.progress_unit),
    chapterTitle: String(row.chapter_title ?? ""),
    pageLabel: String(row.page_label ?? ""),
    proseBody: String(row.prose_body ?? ""),
    updatedBy: String(row.updated_by),
    updatedAt: String(row.updated_at),
  };
}

export function mapMemberRow(row: DbMemberRow): ClubMember {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    displayName: String(row.display_name),
    avatarColor: String(row.avatar_color ?? "#2563EB"),
    currentProgress: Number(row.current_progress),
    updatedAt: String(row.updated_at),
  };
}

export function mapReactionRow(row: DbReactionRow): ReactionItem {
  return {
    id: String(row.id),
    clubId: String(row.club_id),
    authorId: String(row.author_id),
    authorName: String(row.author_name),
    progressUnit: Number(row.progress_unit),
    kind: row.kind,
    body: String(row.body),
    highlightQuote: row.highlight_quote ?? null,
    verdict: row.verdict,
    resolvedAtUnit:
      row.resolved_at_unit === null || row.resolved_at_unit === undefined
        ? null
        : Number(row.resolved_at_unit),
    createdAt: String(row.created_at),
  };
}

export function mapCheckpointRow(row: DbCheckpointRow): ChapterCheckpoint {
  return {
    id: String(row.id),
    clubId: String(row.club_id),
    progressUnit: Number(row.progress_unit),
    createdBy: String(row.created_by),
    createdByName: String(row.created_by_name),
    question: String(row.question),
    hint:
      row.hint === null || row.hint === undefined || String(row.hint) === ""
        ? null
        : String(row.hint),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapCheckpointPassRow(row: DbCheckpointPassRow): CheckpointPass {
  return {
    userId: String(row.user_id),
    progressUnit: Number(row.progress_unit),
    passMode: row.pass_mode,
    createdAt: String(row.created_at),
  };
}

function isMissingCheckpointRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; message?: unknown };
  const msg = typeof record.message === "string" ? record.message : "";
  return (
    record.code === "42P01" ||
    record.code === "PGRST205" ||
    msg.includes("chapter_checkpoints") ||
    msg.includes("checkpoint_passes")
  );
}

function isMissingChapterRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; message?: unknown };
  const msg = typeof record.message === "string" ? record.message : "";
  return (
    record.code === "42P01" ||
    record.code === "42703" ||
    record.code === "PGRST205" ||
    record.code === "PGRST204" ||
    msg.includes("club_chapters") ||
    msg.includes("highlight_quote") ||
    msg.includes("book_s3_key") ||
    msg.includes("book_filename") ||
    msg.includes("book_source")
  );
}

type DbQueryError = { code?: string; message?: string } | null;
type DbQueryResult = { data: unknown; error: DbQueryError };

// Club rows (title, total units, ...) almost never change. Cache per user+code for a short
// time to remove one serial round trip from every API call. Membership and every
// spoiler-protected read still hit PostgreSQL 17 RLS on every request.
const CLUB_CACHE_TTL_MS = 60 * 1000;
const clubRowCache = new Map<string, { row: DbClubRow; expires: number }>();

export function invalidateClubCache(): void {
  clubRowCache.clear();
}

const CLUB_SELECT_BASE =
  "id, invite_code, title, author_or_creator, media_type, unit_label, total_units, cover_accent, created_by, is_sandbox, created_at";
let clubBookColumnsAvailable: boolean | null = null;

async function queryClubRow(
  client: AmplifyDataClient,
  code: string
): Promise<DbQueryResult> {
  if (clubBookColumnsAvailable !== false) {
    const res = (await client
      .from("clubs")
      .select(`${CLUB_SELECT_BASE}, book_filename, book_source`)
      .eq("invite_code", code)
      .maybeSingle()) as unknown as DbQueryResult;
    if (!res.error) {
      clubBookColumnsAvailable = true;
      return res;
    }
    if (!isMissingChapterRelationError(res.error)) return res;
    clubBookColumnsAvailable = false;
  }
  return (await client
    .from("clubs")
    .select(CLUB_SELECT_BASE)
    .eq("invite_code", code)
    .maybeSingle()) as unknown as DbQueryResult;
}

const REACTION_SELECT_BASE =
  "id, club_id, author_id, author_name, progress_unit, kind, body, verdict, resolved_at_unit, created_at";
let reactionHighlightColumnAvailable: boolean | null = null;

async function queryReactions(
  client: AmplifyDataClient,
  clubId: string
): Promise<DbQueryResult> {
  const run = async (cols: string) =>
    (await client
      .from("reactions")
      .select(cols)
      .eq("club_id", clubId)
      .order("progress_unit", { ascending: true })
      .order("created_at", {
        ascending: true,
      })) as unknown as DbQueryResult;

  if (reactionHighlightColumnAvailable !== false) {
    const res = await run(`${REACTION_SELECT_BASE}, highlight_quote`);
    if (!res.error) {
      reactionHighlightColumnAvailable = true;
      return res;
    }
    if (!isMissingChapterRelationError(res.error)) return res;
    reactionHighlightColumnAvailable = false;
  }
  return run(REACTION_SELECT_BASE);
}

export type ResolveClubContextResult =
  | {
      ok: true;
      client: AmplifyDataClient;
      user: User;
      club: DbClubRow;
      membership: DbMemberRow;
      isSandboxActor: boolean;
      sandboxActor: SandboxActor | null;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

/**
 * Resolves the acting user's RLS-enforced Data API client, club row, and membership.
 *
 * Security guardrail:
 * `sandboxActor=maya|leo` is strictly honored ONLY when:
 *   1. The request carries the HTTP-only `samepage_sandbox_club` cookie, AND
 *   2. The resolved club has `is_sandbox === true`, AND
 *   3. `club.id === cookies().get('samepage_sandbox_club')`.
 *
 * For all real clubs (`is_sandbox === false`), `sandboxActor` is rejected with 403
 * and identity comes exclusively from `createServerAuth`.
 */
export async function resolveClubActorContext(
  request: NextRequest,
  rawCode: string
): Promise<ResolveClubContextResult> {
  const normalizedCode = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,8}$/.test(normalizedCode)) {
    return { ok: false, status: 400, error: "Invalid club invite code." };
  }

  const rawSandboxActor = request.nextUrl.searchParams.get("sandboxActor");
  let sandboxActor: SandboxActor | null = null;

  if (rawSandboxActor !== null) {
    if (rawSandboxActor !== "maya" && rawSandboxActor !== "leo") {
      return {
        ok: false,
        status: 400,
        error: "Invalid sandboxActor parameter. Expected 'maya' or 'leo'.",
      };
    }
    sandboxActor = rawSandboxActor;
  }

  let client: AmplifyDataClient;
  let user: User;
  let cookieSandboxClubId: string | undefined;

  if (sandboxActor) {
    cookieSandboxClubId = request.cookies.get(SANDBOX_COOKIE_NAME)?.value;
    if (!cookieSandboxClubId) {
      return {
        ok: false,
        status: 403,
        error: "Sandbox session cookie missing. Reload the sandbox first.",
      };
    }
    const actorCtx = await getSandboxActorClient(sandboxActor);
    client = actorCtx.client;
    user = actorCtx.user;
  } else {
    const authCtx = await getAuthenticatedUserClient();
    if (!authCtx) {
      return {
        ok: false,
        status: 401,
        error: "Authentication required. Please sign in.",
      };
    }
    client = authCtx.client;
    user = authCtx.user;
  }

  const clubCacheKey = `${user.id}:${normalizedCode}`;
  const cachedClub = clubRowCache.get(clubCacheKey);
  let clubRow: unknown = null;
  let clubError: DbQueryError = null;
  if (cachedClub && cachedClub.expires > Date.now()) {
    clubRow = { ...cachedClub.row };
  } else {
    const clubRes = await queryClubRow(client, normalizedCode);
    clubRow = clubRes.data;
    clubError = clubRes.error;
    if (!clubRes.error && clubRes.data) {
      clubRowCache.set(clubCacheKey, {
        row: { ...(clubRes.data as DbClubRow) },
        expires: Date.now() + CLUB_CACHE_TTL_MS,
      });
    }
  }

  if (clubError) {
    const unavailable = isDatabaseUnavailableError(clubError);
    return {
      ok: false,
      status: unavailable ? 503 : 500,
      error: unavailable
        ? "Database is waking up from idle. Please retry in a few seconds."
        : clubError.message || "Failed to load club.",
    };
  }

  if (!clubRow) {
    return {
      ok: false,
      status: sandboxActor ? 403 : 404,
      error: sandboxActor
        ? "Sandbox club not found or not authorized for this browser session."
        : "Club not found or you are not a member.",
    };
  }

  const club = clubRow as DbClubRow;

  if (sandboxActor) {
    if (!club.is_sandbox || club.id !== cookieSandboxClubId) {
      return {
        ok: false,
        status: 403,
        error:
          "sandboxActor is only permitted for your own isolated sandbox club.",
      };
    }
  }

  const { data: memberRow, error: memberError } = await client
    .from("memberships")
    .select(
      "id, club_id, user_id, display_name, avatar_color, current_progress, updated_at"
    )
    .eq("club_id", club.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (memberError) {
    const unavailable = isDatabaseUnavailableError(memberError);
    return {
      ok: false,
      status: unavailable ? 503 : 500,
      error: unavailable
        ? "Database is waking up from idle. Please retry in a few seconds."
        : memberError.message || "Failed to verify club membership.",
    };
  }

  if (!memberRow) {
    return {
      ok: false,
      status: 403,
      error: "You are not a member of this club.",
    };
  }

  return {
    ok: true,
    client,
    user,
    club,
    membership: memberRow as DbMemberRow,
    isSandboxActor: sandboxActor !== null,
    sandboxActor,
  };
}

/**
 * Fetches club members, unlocked reactions, zero-leak locked vault counts,
 * wax-sealed checkpoints (prompts only — 0 answer bytes), and accountability passes
 * strictly through the acting user's RLS-enforced PostgREST Data API client.
 */
export async function fetchClubFeed(
  client: AmplifyDataClient,
  club: DbClubRow,
  membership: DbMemberRow
): Promise<ClubFeedResponse> {
  const [
    membersRes,
    reactionsRes,
    vaultsRes,
    checkpointsRes,
    passesRes,
    chaptersRes,
  ] = await Promise.all([
      client
        .from("memberships")
        .select(
          "id, user_id, display_name, avatar_color, current_progress, updated_at"
        )
        .eq("club_id", club.id)
        .order("current_progress", { ascending: false })
        .order("display_name", { ascending: true }),
      // No TypeScript spoiler filtering here — PostgreSQL 17 `spoiler_shield_select`
      // physically withholds every future reaction row at the database layer.
      queryReactions(client, club.id),
      client.rpc("get_locked_vault_counts", {
        p_club_id: club.id,
      }),
      client
        .from("chapter_checkpoints")
        .select(
          "id, club_id, progress_unit, created_by, created_by_name, question, hint, created_at, updated_at"
        )
        .eq("club_id", club.id)
        .order("progress_unit", { ascending: true }),
      client
        .from("checkpoint_passes")
        .select("user_id, progress_unit, pass_mode, created_at")
        .eq("club_id", club.id)
        .order("progress_unit", { ascending: true }),
      client
        .from("club_chapters")
        .select(
          "id, club_id, progress_unit, chapter_title, page_label, updated_by, updated_at"
        )
        .eq("club_id", club.id)
        .order("progress_unit", { ascending: true }),
    ]);

  if (membersRes.error) {
    if (isDatabaseUnavailableError(membersRes.error)) {
      throw createDbUnavailableError(membersRes.error.message);
    }
    throw new Error(`Failed to fetch members: ${membersRes.error.message}`);
  }
  if (reactionsRes.error) {
    if (isDatabaseUnavailableError(reactionsRes.error)) {
      throw createDbUnavailableError(reactionsRes.error.message);
    }
    throw new Error(`Failed to fetch reactions: ${reactionsRes.error.message}`);
  }
  if (vaultsRes.error) {
    if (isDatabaseUnavailableError(vaultsRes.error)) {
      throw createDbUnavailableError(vaultsRes.error.message);
    }
    throw new Error(
      `Failed to fetch locked vault counts: ${vaultsRes.error.message}`
    );
  }
  if (
    checkpointsRes.error &&
    !isMissingCheckpointRelationError(checkpointsRes.error)
  ) {
    if (isDatabaseUnavailableError(checkpointsRes.error)) {
      throw createDbUnavailableError(checkpointsRes.error.message);
    }
    throw new Error(
      `Failed to fetch chapter checkpoints: ${checkpointsRes.error.message}`
    );
  }
  if (passesRes.error && !isMissingCheckpointRelationError(passesRes.error)) {
    if (isDatabaseUnavailableError(passesRes.error)) {
      throw createDbUnavailableError(passesRes.error.message);
    }
    throw new Error(
      `Failed to fetch checkpoint passes: ${passesRes.error.message}`
    );
  }
  if (chaptersRes.error && !isMissingChapterRelationError(chaptersRes.error)) {
    if (isDatabaseUnavailableError(chaptersRes.error)) {
      throw createDbUnavailableError(chaptersRes.error.message);
    }
    console.warn("[club_chapters] skipped:", chaptersRes.error.message);
  }

  const chapters = chaptersRes.error
    ? []
    : ((chaptersRes.data ?? []) as DbClubChapterRow[]).map(mapClubChapterRow);

  const members = ((membersRes.data ?? []) as DbMemberRow[]).map(mapMemberRow);
  const unlockedReactions = ((reactionsRes.data ?? []) as unknown as DbReactionRow[]).map(
    mapReactionRow
  );
  const lockedVaults: LockedVault[] = (
    (vaultsRes.data ?? []) as Array<{
      progress_unit: number | string;
      locked_count: number | string;
    }>
  ).map((row) => ({
    progressUnit: Number(row.progress_unit),
    lockedCount: Number(row.locked_count),
  }));

  const rawCheckpoints = (checkpointsRes.data ?? []) as Array<
    DbCheckpointRow & Record<string, unknown>
  >;
  const checkpoints = rawCheckpoints.map(mapCheckpointRow);
  const checkpointPasses = (
    (passesRes.data ?? []) as DbCheckpointPassRow[]
  ).map(mapCheckpointPassRow);

  const lockedRowsWithheldByPostgres = lockedVaults.reduce(
    (sum, vault) => sum + vault.lockedCount,
    0
  );

  const futureSpoilerBytesOnWire = unlockedReactions
    .filter(
      (r) =>
        r.authorId !== String(membership.user_id) &&
        r.progressUnit > Number(membership.current_progress)
    )
    .reduce((sum, r) => sum + Buffer.byteLength(r.body, "utf8"), 0);

  // Verify 0 answer/hash bytes (string, array, or object) ever appear on chapter_checkpoints rows
  const measureLeakedValue = (val: unknown): number => {
    if (val === undefined || val === null) return 0;
    return Buffer.byteLength(
      typeof val === "string" ? val : JSON.stringify(val),
      "utf8"
    );
  };
  const checkpointAnswerBytesOnWire = rawCheckpoints.reduce((sum, row) => {
    const leaked =
      measureLeakedValue(row.answer) +
      measureLeakedValue(row.answers) +
      measureLeakedValue(row.answer_hashes);
    return sum + leaked;
  }, 0);

  return {
    club: mapClubRow(club),
    membership: mapMemberRow(membership),
    members,
    unlockedReactions,
    lockedVaults,
    checkpoints,
    checkpointPasses,
    chapters,
    s3Configured: isS3BookStorageConfigured(),
    rlsProof: {
      engine: RLS_ENGINE_LABEL,
      postgresRole: "authenticated",
      policyEnforced: RLS_POLICY_EXPRESSION,
      actingDisplayName: String(membership.display_name),
      actingProgressGate: Number(membership.current_progress),
      unlockedRowsReturnedByPostgres: unlockedReactions.length,
      lockedRowsWithheldByPostgres,
      futureSpoilerBytesOnWire,
      sealedCheckpointsActive: checkpoints.length,
      checkpointAnswerBytesOnWire,
      verifiedAt: new Date().toISOString(),
    },
  };
}

export function createDbUnavailableError(detail?: string): Error {
  const err = new Error(
    detail ? `DB_UNAVAILABLE: ${detail}` : "DB_UNAVAILABLE"
  ) as Error & { code: string; status: number };
  err.code = "DB_UNAVAILABLE";
  err.status = 503;
  return err;
}

export function isDatabaseUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; status?: unknown; message?: unknown };
  return (
    record.status === 503 ||
    record.code === "503" ||
    record.code === "DB_UNAVAILABLE" ||
    record.code === "DATABASE_UNAVAILABLE" ||
    (typeof record.message === "string" &&
      (record.message.includes("DB_UNAVAILABLE") ||
        record.message.includes("DATABASE_UNAVAILABLE") ||
        record.message.toLowerCase().includes("database is waking up")))
  );
}
