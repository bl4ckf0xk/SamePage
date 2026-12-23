import { NextRequest, NextResponse } from "next/server";
import {
  fetchClubFeed,
  isDatabaseUnavailableError,
  resolveClubActorContext,
  type DbMemberRow,
} from "@/lib/club-service";
import {
  DeleteCheckpointSchema,
  ResolveCheckpointSchema,
  UpsertCheckpointSchema,
  formatZodError,
  type CheckpointPassMode,
} from "@/lib/validation";

/**
 * POST /api/clubs/[code]/checkpoints
 * Creates or updates a chapter/episode Proof-of-Read checkpoint via `upsert_chapter_checkpoint` RPC.
 * Answer aliases are normalized and SHA-256 hashed inside PostgreSQL `private.checkpoint_secrets`.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const resolved = await resolveClubActorContext(request, code);
    if (!resolved.ok) {
      return NextResponse.json(
        { error: resolved.error },
        { status: resolved.status }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const parsed = UpsertCheckpointSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { progressUnit, question, answers, hint } = parsed.data;
    const { client, club, membership } = resolved;

    if (progressUnit > club.total_units) {
      return NextResponse.json(
        {
          error: `${club.unit_label} cannot exceed ${club.total_units}.`,
        },
        { status: 400 }
      );
    }

    if (progressUnit > membership.current_progress) {
      return NextResponse.json(
        {
          error: `You must reach ${club.unit_label} ${progressUnit} before sealing it.`,
        },
        { status: 403 }
      );
    }

    const { error: rpcError } = await client.rpc("upsert_chapter_checkpoint", {
      p_club_id: club.id,
      p_progress_unit: progressUnit,
      p_question: question,
      p_answers: answers,
      p_hint: hint ?? null,
    });

    if (rpcError) {
      const unavailable = isDatabaseUnavailableError(rpcError);
      return NextResponse.json(
        {
          error: unavailable
            ? "Database is waking up from idle. Please retry in a few seconds."
            : rpcError.message || "Could not save chapter checkpoint.",
          ...(unavailable ? { code: "DB_UNAVAILABLE" } : {}),
        },
        { status: unavailable ? 503 : 403 }
      );
    }

    const feed = await fetchClubFeed(client, club, membership);
    return NextResponse.json(
      { feed },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[POST /api/clubs/[code]/checkpoints]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Failed to save chapter checkpoint.",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}

/**
 * PATCH /api/clubs/[code]/checkpoints
 * Verifies a reader's typed short answer (or explicit Break-Seal override) inside PostgreSQL
 * via `resolve_chapter_checkpoint` RPC and advances their reading gate to `targetProgress`.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const resolved = await resolveClubActorContext(request, code);
    if (!resolved.ok) {
      return NextResponse.json(
        { error: resolved.error },
        { status: resolved.status }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const parsed = ResolveCheckpointSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { checkpointUnit, targetProgress, answer, breakSeal } = parsed.data;
    const { client, user, club } = resolved;

    if (targetProgress > club.total_units) {
      return NextResponse.json(
        {
          error: `Progress cannot exceed ${club.total_units} ${club.unit_label.toLowerCase()}s.`,
        },
        { status: 400 }
      );
    }

    // Snapshot reaction IDs visible before unlocking (under RLS).
    const beforeRes = await client
      .from("reactions")
      .select("id")
      .eq("club_id", club.id);
    if (beforeRes.error) {
      const unavailable = isDatabaseUnavailableError(beforeRes.error);
      return NextResponse.json(
        {
          error: unavailable
            ? "Database is waking up from idle. Please retry in a few seconds."
            : beforeRes.error.message || "Failed to snapshot feed.",
          ...(unavailable ? { code: "DB_UNAVAILABLE" } : {}),
        },
        { status: unavailable ? 503 : 500 }
      );
    }
    const previousIds = new Set(
      ((beforeRes.data ?? []) as Array<{ id: string }>).map((r) => String(r.id))
    );

    const { data: rpcData, error: rpcError } = await client.rpc(
      "resolve_chapter_checkpoint",
      {
        p_club_id: club.id,
        p_checkpoint_unit: checkpointUnit,
        p_target_progress: targetProgress,
        p_answer: answer,
        p_break_seal: breakSeal,
      }
    );

    if (rpcError) {
      const unavailable = isDatabaseUnavailableError(rpcError);
      return NextResponse.json(
        {
          error: unavailable
            ? "Database is waking up from idle. Please retry in a few seconds."
            : rpcError.message || "Could not verify checkpoint.",
          ...(unavailable ? { code: "DB_UNAVAILABLE" } : {}),
        },
        { status: unavailable ? 503 : 409 }
      );
    }

    const result = (rpcData ?? {}) as {
      passed?: boolean;
      reason?: string;
      passMode?: CheckpointPassMode;
      checkpointUnit?: number;
      currentProgress?: number;
    };

    if (!result.passed) {
      return NextResponse.json(
        {
          passed: false,
          reason: result.reason ?? "WRONG_ANSWER",
          checkpointUnit,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const { data: updatedMember, error: memberError } = await client
      .from("memberships")
      .select(
        "id, club_id, user_id, display_name, avatar_color, current_progress, updated_at"
      )
      .eq("club_id", club.id)
      .eq("user_id", user.id)
      .single();

    if (memberError || !updatedMember) {
      const unavailable = isDatabaseUnavailableError(memberError);
      return NextResponse.json(
        {
          error: unavailable
            ? "Database is waking up from idle. Please retry in a few seconds."
            : memberError?.message || "Failed to reload membership.",
        },
        { status: unavailable ? 503 : 500 }
      );
    }

    const feed = await fetchClubFeed(
      client,
      club,
      updatedMember as DbMemberRow
    );
    const newlyUnlockedIds = feed.unlockedReactions
      .filter((r) => !previousIds.has(r.id))
      .map((r) => r.id);

    return NextResponse.json(
      {
        passed: true,
        passMode: result.passMode ?? (breakSeal ? "BROKEN_SEAL" : "VERIFIED"),
        feed,
        newlyUnlockedIds,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[PATCH /api/clubs/[code]/checkpoints]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Failed to verify chapter checkpoint.",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}

/**
 * DELETE /api/clubs/[code]/checkpoints
 * Removes a chapter checkpoint (permitted for the seal author or club creator under RLS).
 */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const resolved = await resolveClubActorContext(request, code);
    if (!resolved.ok) {
      return NextResponse.json(
        { error: resolved.error },
        { status: resolved.status }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const parsed = DeleteCheckpointSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { client, club, membership } = resolved;
    const { error: deleteError } = await client
      .from("chapter_checkpoints")
      .delete()
      .eq("club_id", club.id)
      .eq("progress_unit", parsed.data.progressUnit);

    if (deleteError) {
      const unavailable = isDatabaseUnavailableError(deleteError);
      return NextResponse.json(
        {
          error: unavailable
            ? "Database is waking up from idle. Please retry in a few seconds."
            : deleteError.message || "Failed to remove checkpoint.",
        },
        { status: unavailable ? 503 : 403 }
      );
    }

    const feed = await fetchClubFeed(client, club, membership);
    return NextResponse.json(
      { feed },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[DELETE /api/clubs/[code]/checkpoints]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Failed to remove checkpoint.",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}
