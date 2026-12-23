import { NextRequest, NextResponse } from "next/server";
import {
  isDatabaseUnavailableError,
  mapClubChapterRow,
  resolveClubActorContext,
  type DbClubChapterRow,
} from "@/lib/club-service";

/**
 * Returns the prose of ONE chapter (under PostgreSQL 17 RLS). The club feed deliberately
 * ships only chapter metadata so progress changes and note posts stay small and fast.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string; unit: string }> }
) {
  try {
    const { code, unit } = await context.params;
    const unitNum = Number(unit);
    if (!Number.isInteger(unitNum) || unitNum < 1 || unitNum > 500) {
      return NextResponse.json(
        { error: "Invalid chapter number." },
        { status: 400 }
      );
    }

    const resolved = await resolveClubActorContext(request, code);
    if (!resolved.ok) {
      return NextResponse.json(
        { error: resolved.error },
        { status: resolved.status }
      );
    }

    const { data, error } = await resolved.client
      .from("club_chapters")
      .select(
        "id, club_id, progress_unit, chapter_title, page_label, prose_body, updated_by, updated_at"
      )
      .eq("club_id", resolved.club.id)
      .eq("progress_unit", unitNum)
      .maybeSingle();

    if (error) {
      const unavailable = isDatabaseUnavailableError(error);
      return NextResponse.json(
        {
          error: unavailable
            ? "Database is waking up from idle. Please retry in a few seconds."
            : error.message || "Failed to load chapter.",
        },
        { status: unavailable ? 503 : 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "Chapter not found or still locked behind your progress." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { chapter: mapClubChapterRow(data as DbClubChapterRow) },
      { headers: { "Cache-Control": "private, max-age=60" } }
    );
  } catch (err) {
    console.error("[GET /api/clubs/[code]/chapters/[unit]]", err);
    return NextResponse.json(
      { error: "Failed to load chapter." },
      { status: 500 }
    );
  }
}
