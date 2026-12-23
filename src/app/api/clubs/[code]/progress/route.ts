import { NextRequest, NextResponse } from "next/server";
import {
  fetchClubFeed,
  isDatabaseUnavailableError,
  resolveClubActorContext,
  type DbMemberRow,
} from "@/lib/club-service";
import { UpdateProgressSchema, formatZodError } from "@/lib/validation";

function parseRequiredCheckpointUnit(message?: string): number | null {
  if (!message) return null;
  const match = message.match(/CHECKPOINT_REQUIRED:(\d+)/);
  return match?.[1] ? Number(match[1]) : null;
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

    const parsed = UpdateProgressSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { currentProgress } = parsed.data;
    if (currentProgress > resolved.club.total_units) {
      return NextResponse.json(
        {
          error: `Progress cannot exceed ${resolved.club.total_units} ${resolved.club.unit_label.toLowerCase()}s.`,
        },
        { status: 400 }
      );
    }

    const { client, user, club, membership } = resolved;

    // Snapshot reaction IDs visible before updating progress (under RLS).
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

    const { data: updatedMember, error: updateError } = await client
      .from("memberships")
      .update({
        current_progress: currentProgress,
        updated_at: new Date().toISOString(),
      })
      .eq("club_id", club.id)
      .eq("user_id", user.id)
      .select(
        "id, club_id, user_id, display_name, avatar_color, current_progress, updated_at"
      )
      .single();

    if (updateError || !updatedMember) {
      const unavailable = isDatabaseUnavailableError(updateError);
      if (unavailable) {
        return NextResponse.json(
          {
            error:
              "Database is waking up from idle. Please retry in a few seconds.",
            code: "DB_UNAVAILABLE",
          },
          { status: 503 }
        );
      }

      // Check if PostgreSQL trigger `memberships_checkpoint_gate_trg` blocked the jump
      let requiredUnit = parseRequiredCheckpointUnit(updateError?.message);
      if (
        !requiredUnit &&
        currentProgress > Number(membership.current_progress)
      ) {
        const { data: gateRow } = await client
          .from("chapter_checkpoints")
          .select("progress_unit")
          .eq("club_id", club.id)
          .gt("progress_unit", Number(membership.current_progress))
          .lte("progress_unit", currentProgress)
          .neq("created_by", user.id)
          .order("progress_unit", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (gateRow && typeof gateRow.progress_unit === "number") {
          requiredUnit = Number(gateRow.progress_unit);
        }
      }

      if (requiredUnit) {
        return NextResponse.json(
          {
            code: "CHECKPOINT_REQUIRED",
            requiredCheckpointUnit: requiredUnit,
            error: `${club.unit_label} ${requiredUnit} is sealed with a Proof-of-Read checkpoint.`,
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          error: updateError?.message || "Failed to update progress.",
        },
        { status: 500 }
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
      { feed, newlyUnlockedIds },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[PATCH /api/clubs/[code]/progress]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Failed to update progress.",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}
