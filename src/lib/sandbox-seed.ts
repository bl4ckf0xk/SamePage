import crypto from "node:crypto";
import {
  createAdminAuthClient,
  createAdminDataClient,
  createNodeActorClient,
  getAmplifyBackendConfig,
  type AuthenticatedUserContext,
} from "@/lib/amplify-server";
import {
  createDbUnavailableError,
  isDatabaseUnavailableError,
} from "@/lib/club-service";
import type { ReactionKind, SandboxActor, TheoryVerdict } from "@/lib/validation";

export const SANDBOX_COOKIE_NAME = "samepage_sandbox_club";
export const MAYA_EMAIL = "maya.sandbox@samepage.demo";
export const LEO_EMAIL = "leo.sandbox@samepage.demo";

export const MAYA_PROFILE = {
  email: MAYA_EMAIL,
  displayName: "Maya Lin",
  avatarColor: "#D97706",
  initialProgress: 14,
} as const;

export const LEO_PROFILE = {
  email: LEO_EMAIL,
  displayName: "Leo Vance",
  avatarColor: "#2563EB",
  initialProgress: 6,
} as const;

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ACTOR_CACHE_TTL_MS = 45 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
const STALE_SANDBOX_AGE_MS = 24 * 60 * 60 * 1000;

interface SandboxActorIds {
  mayaUserId: string;
  leoUserId: string;
}

interface CachedActorContext {
  context: AuthenticatedUserContext;
  createdAt: number;
}

interface CanonicalSeedNote {
  author: SandboxActor;
  authorName: string;
  progressUnit: number;
  kind: ReactionKind;
  verdict: TheoryVerdict;
  resolvedAtUnit: number | null;
  body: string;
}

/**
 * Curated 12-note storyline for "The Glass Lighthouse" (20-chapter mystery demo).
 * Exact canonical text from docs/02-ARCHITECTURE_AND_RLS.md Section 5.
 */
export const THE_GLASS_LIGHTHOUSE_NOTES: readonly CanonicalSeedNote[] = [
  {
    author: "maya",
    authorName: MAYA_PROFILE.displayName,
    progressUnit: 2,
    kind: "QUOTE",
    verdict: "PENDING",
    resolvedAtUnit: null,
    body: '"A lighthouse built of Venetian glass doesn\'t warn ships away from the reef—it lets the reef watch who\'s coming." Okay, instant chills.',
  },
  {
    author: "leo",
    authorName: LEO_PROFILE.displayName,
    progressUnit: 3,
    kind: "THEORY",
    verdict: "NAILED_IT",
    resolvedAtUnit: 14,
    body: "Calling it right now in Chapter 3: Harbor Master Finch didn't lose his ledger in the storm. He burned page 44 on purpose.",
  },
  {
    author: "maya",
    authorName: MAYA_PROFILE.displayName,
    progressUnit: 3,
    kind: "REACTION",
    verdict: "PENDING",
    resolvedAtUnit: null,
    body: "The atmosphere in the foghorn scene is unreal. Reading this with rain sounds on was a mistake—I jumped at my own kettle.",
  },
  {
    author: "maya",
    authorName: MAYA_PROFILE.displayName,
    progressUnit: 6,
    kind: "THEORY",
    verdict: "AGED_POORLY",
    resolvedAtUnit: 12,
    body: "Wait—why was the keeper winding the brass clock BACKWARDS?! 100% convinced Jonas is covering for an identical twin hiding in the cellar.",
  },
  {
    author: "leo",
    authorName: LEO_PROFILE.displayName,
    progressUnit: 6,
    kind: "REACTION",
    verdict: "PENDING",
    resolvedAtUnit: null,
    body: "Just finished Chapter 6! That cliffhanger with the wet footprints stopping inside the locked lantern room?! Maya, please tell me Chapter 9 answers this.",
  },
  {
    author: "maya",
    authorName: MAYA_PROFILE.displayName,
    progressUnit: 9,
    kind: "REACTION",
    verdict: "PENDING",
    resolvedAtUnit: null,
    body: "[Unlocks at Ch. 9] LEO. Remember the wet footprints from Ch. 6?! Look at what architectural material the spiral staircase is made of—nobody walked UP!",
  },
  {
    author: "maya",
    authorName: MAYA_PROFILE.displayName,
    progressUnit: 9,
    kind: "THEORY",
    verdict: "NAILED_IT",
    resolvedAtUnit: 14,
    body: "[Unlocks at Ch. 9] Hold on: the prism lenses aren't signaling ships at sea. They're projecting a cipher onto the cliffside conservatory at high tide!",
  },
  {
    author: "maya",
    authorName: MAYA_PROFILE.displayName,
    progressUnit: 12,
    kind: "QUOTE",
    verdict: "PENDING",
    resolvedAtUnit: null,
    body: '[Unlocks at Ch. 12] "Every alibi in Oakhaven was true—they were simply testifying about Tuesday while the tide table belonged to Wednesday."',
  },
  {
    author: "maya",
    authorName: MAYA_PROFILE.displayName,
    progressUnit: 12,
    kind: "REACTION",
    verdict: "PENDING",
    resolvedAtUnit: null,
    body: '[Unlocks at Ch. 12] My Chapter 6 "secret twin" theory aged SO poorly hahaha. The backwards clock wasn\'t hiding a person—it was shifting the high-tide timestamp!',
  },
  {
    author: "maya",
    authorName: MAYA_PROFILE.displayName,
    progressUnit: 14,
    kind: "REACTION",
    verdict: "PENDING",
    resolvedAtUnit: null,
    body: "[Unlocks at Ch. 14] CHAPTER 14 JAW DROP. Harbor Master Finch opening the iron safe and pulling out page 44 STILL DRY IN BEESWAX?! Leo your Ch. 3 theory NAILED IT!!",
  },
  {
    author: "maya",
    authorName: MAYA_PROFILE.displayName,
    progressUnit: 14,
    kind: "THEORY",
    verdict: "PENDING",
    resolvedAtUnit: null,
    body: "[Unlocks at Ch. 14] Endgame prediction before Ch. 15: Clara didn't inherit the Glass Lighthouse—she designed the replacement lens to expose the insurance syndicate.",
  },
  {
    author: "maya",
    authorName: MAYA_PROFILE.displayName,
    progressUnit: 14,
    kind: "REACTION",
    verdict: "PENDING",
    resolvedAtUnit: null,
    body: "[Unlocks at Ch. 14] Hurry up and get to 14 Leo, I have been biting my tongue for three days and physically could not text you without spoiling the beeswax ledger!!",
  },
];

export const MAYA_CH14_CHECKPOINT = {
  progressUnit: 14,
  question:
    "What substance kept page 44 of Harbor Master Finch's ledger dry inside the iron safe?",
  answers: ["beeswax", "wax", "bees wax", "beeswax envelope"],
  hint: "Starts with B — bees make it (check Maya's Ch. 14 note on the left)",
} as const;

let cachedActorIds: SandboxActorIds | null = null;
let ensureActorsPromise: Promise<SandboxActorIds> | null = null;
const cachedActorClients = new Map<SandboxActor, CachedActorContext>();
let lastCleanupAt = 0;

function getSandboxActorPassword(): string {
  if (
    process.env.SANDBOX_ACTOR_PASSWORD &&
    process.env.SANDBOX_ACTOR_PASSWORD.length >= 12
  ) {
    return process.env.SANDBOX_ACTOR_PASSWORD;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Missing SANDBOX_ACTOR_PASSWORD (>= 12 chars) in production environment. Set it with: aws amplifygen3 var set SANDBOX_ACTOR_PASSWORD --secret"
    );
  }
  const { publishableKey } = getAmplifyBackendConfig();
  const digest = crypto
    .createHmac("sha256", publishableKey)
    .update("samepage-sandbox-actor-v1")
    .digest("base64url")
    .slice(0, 20);
  // Local-development-only fallback (>= 24 chars with uppercase, lowercase, digits, and symbol)
  return `SpSbx!${digest}9A`;
}

function generateSandboxInviteCode(): string {
  const bytes = crypto.randomBytes(6);
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    suffix += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return `GL${suffix}`;
}

function buildReactionRows(clubId: string, actors: SandboxActorIds) {
  const baseMs = Date.now() - THE_GLASS_LIGHTHOUSE_NOTES.length * 60_000;
  return THE_GLASS_LIGHTHOUSE_NOTES.map((note, idx) => ({
    club_id: clubId,
    author_id: note.author === "maya" ? actors.mayaUserId : actors.leoUserId,
    author_name: note.authorName,
    progress_unit: note.progressUnit,
    kind: note.kind,
    body: note.body,
    verdict: note.verdict,
    resolved_at_unit: note.resolvedAtUnit,
    created_at: new Date(baseMs + idx * 60_000).toISOString(),
  }));
}

async function ensureSingleAuthUser(
  email: string,
  name: string,
  password: string
): Promise<string> {
  const admin = createAdminAuthClient();
  const findExact = async (): Promise<string | null> => {
    const { data, error } = await admin.listUsers({
      search: { field: "email", value: email },
      limit: 25,
    });
    if (error) {
      if (isDatabaseUnavailableError(error)) {
        throw createDbUnavailableError(error.message);
      }
      throw new Error(
        `Failed to search sandbox user (${email}): ${error.code ?? error.message}`
      );
    }
    const target = email.toLowerCase();
    const match = (data?.users ?? []).find(
      (u) => u.email?.toLowerCase() === target
    );
    return match?.id ?? null;
  };

  const existingId = await findExact();
  if (existingId) return existingId;

  const { data, error } = await admin.createUser({ email, password, name });
  if (data?.user?.id) return data.user.id;

  // Handle concurrent cold-start creation race
  const racedId = await findExact();
  if (racedId) return racedId;

  if (isDatabaseUnavailableError(error)) {
    throw createDbUnavailableError(error?.message);
  }
  throw new Error(
    `Failed to create sandbox user (${email}): ${error?.code ?? error?.message ?? "unknown error"}`
  );
}

/**
 * Lazily ensures Maya Lin and Leo Vance exist in Amplify Gen 3 Managed Auth.
 * Deduplicates concurrent cold-start calls via a shared in-memory promise.
 */
export async function ensureSandboxActors(): Promise<SandboxActorIds> {
  if (cachedActorIds) return cachedActorIds;
  if (!ensureActorsPromise) {
    const password = getSandboxActorPassword();
    ensureActorsPromise = (async () => {
      const [mayaUserId, leoUserId] = await Promise.all([
        ensureSingleAuthUser(
          MAYA_PROFILE.email,
          MAYA_PROFILE.displayName,
          password
        ),
        ensureSingleAuthUser(
          LEO_PROFILE.email,
          LEO_PROFILE.displayName,
          password
        ),
      ]);
      const resolved = { mayaUserId, leoUserId };
      cachedActorIds = resolved;
      return resolved;
    })().finally(() => {
      ensureActorsPromise = null;
    });
  }
  return ensureActorsPromise;
}

/**
 * Returns a cached Node Data API client authenticated as Maya or Leo.
 * Every sandbox read/write executes as PostgreSQL role `authenticated` under RLS.
 */
export async function getSandboxActorClient(
  actor: SandboxActor,
  forceRefresh = false
): Promise<AuthenticatedUserContext> {
  const cached = cachedActorClients.get(actor);
  if (
    !forceRefresh &&
    cached &&
    Date.now() - cached.createdAt < ACTOR_CACHE_TTL_MS
  ) {
    return cached.context;
  }

  const actors = await ensureSandboxActors();
  const email = actor === "maya" ? MAYA_PROFILE.email : LEO_PROFILE.email;
  const userId = actor === "maya" ? actors.mayaUserId : actors.leoUserId;
  const password = getSandboxActorPassword();

  let context: AuthenticatedUserContext;
  try {
    context = await createNodeActorClient(email, password);
  } catch (err) {
    // Handle password drift (e.g. if env secret rotated after initial seed)
    const admin = createAdminAuthClient();
    const { error: resetError } = await admin.setUserPassword({
      userId,
      newPassword: password,
    });
    if (resetError) {
      throw err;
    }
    context = await createNodeActorClient(email, password);
  }

  cachedActorClients.set(actor, {
    context,
    createdAt: Date.now(),
  });
  return context;
}

/**
 * Throttled best-effort cleanup of stale sandbox clubs older than 24 hours.
 */
function cleanupStaleSandboxClubs(): void {
  const now = Date.now();
  if (now - lastCleanupAt < CLEANUP_INTERVAL_MS) return;
  lastCleanupAt = now;

  const cutoff = new Date(now - STALE_SANDBOX_AGE_MS).toISOString();
  const adminDb = createAdminDataClient();
  void adminDb
    .from("clubs")
    .delete()
    .eq("is_sandbox", true)
    .lt("created_at", cutoff)
    .then(({ error }) => {
      if (error) {
        console.warn("[sandbox cleanup] failed:", error.message);
      }
    });
}

/**
 * Provisions a fresh isolated "The Glass Lighthouse" sandbox club via server-only
 * `service_role` admin client. Never used for reading reaction feeds.
 */
export async function provisionSandboxClub(): Promise<{
  clubId: string;
  inviteCode: string;
}> {
  const actors = await ensureSandboxActors();
  const adminDb = createAdminDataClient();

  let createdClub: { id: string; invite_code: string } | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inviteCode = generateSandboxInviteCode();
    const { data, error } = await adminDb
      .from("clubs")
      .insert({
        invite_code: inviteCode,
        title: "The Glass Lighthouse",
        author_or_creator: "Clara Vance",
        media_type: "BOOK",
        unit_label: "Chapter",
        total_units: 20,
        cover_accent: "#D97706",
        created_by: actors.mayaUserId,
        is_sandbox: true,
      })
      .select("id, invite_code")
      .single();

    if (!error && data) {
      createdClub = data as { id: string; invite_code: string };
      break;
    }

    lastError = error;
    if (error?.code !== "23505") {
      break;
    }
  }

  if (!createdClub) {
    if (isDatabaseUnavailableError(lastError)) {
      throw createDbUnavailableError(
        (lastError as { message?: string } | null)?.message
      );
    }
    throw new Error(
      `Failed to provision sandbox club: ${JSON.stringify(lastError)}`
    );
  }

  const clubId = createdClub.id;
  const { error: membersError } = await adminDb.from("memberships").insert([
    {
      club_id: clubId,
      user_id: actors.mayaUserId,
      display_name: MAYA_PROFILE.displayName,
      avatar_color: MAYA_PROFILE.avatarColor,
      current_progress: MAYA_PROFILE.initialProgress,
    },
    {
      club_id: clubId,
      user_id: actors.leoUserId,
      display_name: LEO_PROFILE.displayName,
      avatar_color: LEO_PROFILE.avatarColor,
      current_progress: LEO_PROFILE.initialProgress,
    },
  ]);

  if (membersError) {
    if (isDatabaseUnavailableError(membersError)) {
      throw createDbUnavailableError(membersError.message);
    }
    throw new Error(
      `Failed to seed sandbox memberships: ${membersError.message}`
    );
  }

  const { error: reactionsError } = await adminDb
    .from("reactions")
    .insert(buildReactionRows(clubId, actors));

  if (reactionsError) {
    if (isDatabaseUnavailableError(reactionsError)) {
      throw createDbUnavailableError(reactionsError.message);
    }
    throw new Error(
      `Failed to seed sandbox reactions: ${reactionsError.message}`
    );
  }

  await seedCanonicalSandboxCheckpoint(clubId);

  cleanupStaleSandboxClubs();

  return {
    clubId,
    inviteCode: createdClub.invite_code,
  };
}

/**
 * Seeds Maya's canonical Ch. 14 Proof-of-Read checkpoint via Maya's authenticated
 * Data API client (`upsert_chapter_checkpoint` RPC) so SHA-256 hashes land in `private.checkpoint_secrets`.
 */
async function seedCanonicalSandboxCheckpoint(clubId: string): Promise<void> {
  try {
    const mayaCtx = await getSandboxActorClient("maya");
    const { error } = await mayaCtx.client.rpc("upsert_chapter_checkpoint", {
      p_club_id: clubId,
      p_progress_unit: MAYA_CH14_CHECKPOINT.progressUnit,
      p_question: MAYA_CH14_CHECKPOINT.question,
      p_answers: [...MAYA_CH14_CHECKPOINT.answers],
      p_hint: MAYA_CH14_CHECKPOINT.hint,
    });
    if (error) {
      if (isDatabaseUnavailableError(error)) {
        throw createDbUnavailableError(error.message);
      }
      // Tolerate unmigrated schema gracefully during rolling local dev
      const code = String(error.code ?? "");
      const msg = String(error.message ?? "");
      if (
        code !== "PGRST202" &&
        code !== "42883" &&
        !msg.includes("upsert_chapter_checkpoint")
      ) {
        console.warn("[sandbox checkpoint seed] warning:", error.message);
      }
    }
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      throw err;
    }
    console.warn("[sandbox checkpoint seed] skipped:", err);
  }
}

/**
 * Returns the visitor's existing isolated sandbox club if valid, or provisions a new one.
 */
export async function getOrCreateSandboxClub(cookieClubId?: string): Promise<{
  clubId: string;
  inviteCode: string;
  isNew: boolean;
}> {
  if (cookieClubId && UUID_RE.test(cookieClubId)) {
    const adminDb = createAdminDataClient();
    const { data, error } = await adminDb
      .from("clubs")
      .select("id, invite_code, is_sandbox")
      .eq("id", cookieClubId)
      .eq("is_sandbox", true)
      .maybeSingle();

    if (error && isDatabaseUnavailableError(error)) {
      throw createDbUnavailableError(error.message);
    }

    if (!error && data) {
      cleanupStaleSandboxClubs();
      return {
        clubId: String(data.id),
        inviteCode: String(data.invite_code),
        isNew: false,
      };
    }
  }

  const created = await provisionSandboxClub();
  return { ...created, isNew: true };
}

/**
 * Resets the visitor's sandbox club back to Maya = Ch. 14, Leo = Ch. 6, and the 12 canonical notes.
 */
export async function resetSandboxClub(cookieClubId?: string): Promise<{
  clubId: string;
  inviteCode: string;
}> {
  if (cookieClubId && UUID_RE.test(cookieClubId)) {
    const adminDb = createAdminDataClient();
    const { data: existing, error: fetchError } = await adminDb
      .from("clubs")
      .select("id, invite_code, is_sandbox")
      .eq("id", cookieClubId)
      .eq("is_sandbox", true)
      .maybeSingle();

    if (fetchError && isDatabaseUnavailableError(fetchError)) {
      throw createDbUnavailableError(fetchError.message);
    }

    if (!fetchError && existing) {
      const actors = await ensureSandboxActors();
      const clubId = String(existing.id);

      const { error: deleteError } = await adminDb
        .from("reactions")
        .delete()
        .eq("club_id", clubId);
      if (deleteError) {
        if (isDatabaseUnavailableError(deleteError)) {
          throw createDbUnavailableError(deleteError.message);
        }
        throw new Error(
          `Failed to clear sandbox reactions: ${deleteError.message}`
        );
      }

      // Clear any checkpoint passes & checkpoints before resetting memberships to Ch. 14 / Ch. 6
      await Promise.all([
        adminDb.from("checkpoint_passes").delete().eq("club_id", clubId),
        adminDb.from("chapter_checkpoints").delete().eq("club_id", clubId),
      ]);

      const nowIso = new Date().toISOString();
      const { error: membersError } = await adminDb.from("memberships").upsert(
        [
          {
            club_id: clubId,
            user_id: actors.mayaUserId,
            display_name: MAYA_PROFILE.displayName,
            avatar_color: MAYA_PROFILE.avatarColor,
            current_progress: MAYA_PROFILE.initialProgress,
            updated_at: nowIso,
          },
          {
            club_id: clubId,
            user_id: actors.leoUserId,
            display_name: LEO_PROFILE.displayName,
            avatar_color: LEO_PROFILE.avatarColor,
            current_progress: LEO_PROFILE.initialProgress,
            updated_at: nowIso,
          },
        ],
        { onConflict: "club_id,user_id" }
      );
      if (membersError) {
        if (isDatabaseUnavailableError(membersError)) {
          throw createDbUnavailableError(membersError.message);
        }
        throw new Error(
          `Failed to reset sandbox memberships: ${membersError.message}`
        );
      }

      const { error: insertError } = await adminDb
        .from("reactions")
        .insert(buildReactionRows(clubId, actors));
      if (insertError) {
        if (isDatabaseUnavailableError(insertError)) {
          throw createDbUnavailableError(insertError.message);
        }
        throw new Error(
          `Failed to re-seed sandbox reactions: ${insertError.message}`
        );
      }

      await seedCanonicalSandboxCheckpoint(clubId);

      return {
        clubId,
        inviteCode: String(existing.invite_code),
      };
    }
  }

  return provisionSandboxClub();
}
