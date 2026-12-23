import { NextRequest, NextResponse } from "next/server";
import {
  isDatabaseUnavailableError,
  mapReactionRow,
  resolveClubActorContext,
  type DbReactionRow,
} from "@/lib/club-service";
import {
  CreateReactionSchema,
  UpdateVerdictSchema,
  formatZodError,
} from "@/lib/validation";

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

    const parsed = CreateReactionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { progressUnit, kind, body: noteBody, highlightQuote } = parsed.data;
    const { client, club, membership } = resolved;

    if (progressUnit > club.total_units) {
      return NextResponse.json(
        {
          error: `${club.unit_label} cannot exceed ${club.total_units}.`,
        },
        { status: 400 }
      );
    }

    // Attempt insert directly under PostgreSQL 17 RLS (`spoiler_shield_insert`).
    // If progressUnit > current_progress, PostgreSQL blocks the write with 409 WRITE_CONFLICT.
    const insertPayload: Record<string, unknown> = {
      club_id: club.id,
      author_name: membership.display_name,
      progress_unit: progressUnit,
      kind,
      body: noteBody,
    };
    if (highlightQuote) {
      insertPayload.highlight_quote = highlightQuote;
    }

    let { data, error, status } = await client
      .from("reactions")
      .insert(insertPayload)
      .select(
        "id, club_id, author_id, author_name, progress_unit, kind, body, verdict, resolved_at_unit, created_at"
      )
      .single();

    // Tolerate unmigrated highlight_quote column gracefully
    if (
      error &&
      highlightQuote &&
      (error.code === "42703" ||
        error.code === "PGRST204" ||
        String(error.message ?? "").includes("highlight_quote"))
    ) {
      delete insertPayload.highlight_quote;
      ({ data, error, status } = await client
        .from("reactions")
        .insert(insertPayload)
        .select(
          "id, club_id, author_id, author_name, progress_unit, kind, body, verdict, resolved_at_unit, created_at"
        )
        .single());
    }

    if (error || !data) {
      const errCode = error?.code ?? "";
      const isRlsConflict =
        status === 409 ||
        errCode === "WRITE_CONFLICT" ||
        errCode === "42501";

      if (isRlsConflict) {
        return NextResponse.json(
          {
            error: `You can only post notes up to your current progress (${club.unit_label} ${membership.current_progress}).`,
            code: "WRITE_CONFLICT",
          },
          { status: 409 }
        );
      }

      if (status === 503 || isDatabaseUnavailableError(error)) {
        return NextResponse.json(
          {
            error:
              "Database is waking up from idle. Please retry in a few seconds.",
            code: "DB_UNAVAILABLE",
          },
          { status: 503 }
        );
      }

      return NextResponse.json(
        { error: error?.message || "Failed to post note." },
        { status: status && status >= 400 ? status : 500 }
      );
    }

    return NextResponse.json(
      { reaction: mapReactionRow(data as DbReactionRow) },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/clubs/[code]/reactions]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Failed to post note.",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}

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

    const parsed = UpdateVerdictSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { reactionId, verdict, resolvedAtUnit } = parsed.data;
    const { client, club, membership } = resolved;

    // Fetch existing reaction under RLS to ensure it is unlocked and to satisfy CHECK constraint
    const { data: existing, error: fetchError } = await client
      .from("reactions")
      .select("id, progress_unit")
      .eq("id", reactionId)
      .eq("club_id", club.id)
      .maybeSingle();

    if (fetchError) {
      const unavailable = isDatabaseUnavailableError(fetchError);
      return NextResponse.json(
        {
          error: unavailable
            ? "Database is waking up from idle. Please retry in a few seconds."
            : fetchError.message || "Failed to look up reaction.",
          ...(unavailable ? { code: "DB_UNAVAILABLE" } : {}),
        },
        { status: unavailable ? 503 : 500 }
      );
    }

    if (!existing) {
      return NextResponse.json(
        { error: "Reaction not found or still locked behind your progress." },
        { status: 404 }
      );
    }

    const reactionUnit = Number(existing.progress_unit);
    let nextResolvedAtUnit: number | null;
    if (resolvedAtUnit !== undefined) {
      if (resolvedAtUnit !== null && resolvedAtUnit < reactionUnit) {
        return NextResponse.json(
          {
            error: `Resolved ${club.unit_label.toLowerCase()} cannot be earlier than ${club.unit_label} ${reactionUnit}.`,
          },
          { status: 400 }
        );
      }
      nextResolvedAtUnit = resolvedAtUnit;
    } else if (verdict === "PENDING") {
      nextResolvedAtUnit = null;
    } else {
      nextResolvedAtUnit =
        Number(membership.current_progress) >= reactionUnit
          ? Number(membership.current_progress)
          : null;
    }

    const { data: updated, error: updateError, status } = await client
      .from("reactions")
      .update({
        verdict,
        resolved_at_unit: nextResolvedAtUnit,
      })
      .eq("id", reactionId)
      .eq("club_id", club.id)
      .select(
        "id, club_id, author_id, author_name, progress_unit, kind, body, verdict, resolved_at_unit, created_at"
      )
      .single();

    if (updateError || !updated) {
      if (status === 503 || isDatabaseUnavailableError(updateError)) {
        return NextResponse.json(
          {
            error:
              "Database is waking up from idle. Please retry in a few seconds.",
            code: "DB_UNAVAILABLE",
          },
          { status: 503 }
        );
      }
      const isRlsConflict =
        status === 409 ||
        updateError?.code === "WRITE_CONFLICT" ||
        updateError?.code === "42501";
      return NextResponse.json(
        {
          error: isRlsConflict
            ? "You cannot update a note that is still locked behind your progress."
            : updateError?.message || "Failed to update theory verdict.",
        },
        { status: isRlsConflict ? 409 : 500 }
      );
    }

    return NextResponse.json({
      reaction: mapReactionRow(updated as DbReactionRow),
    });
  } catch (err) {
    console.error("[PATCH /api/clubs/[code]/reactions]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Failed to update theory verdict.",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}
