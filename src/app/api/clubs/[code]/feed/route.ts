import { NextRequest, NextResponse } from "next/server";
import {
  fetchClubFeed,
  isDatabaseUnavailableError,
  resolveClubActorContext,
} from "@/lib/club-service";

export async function GET(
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

    const feed = await fetchClubFeed(
      resolved.client,
      resolved.club,
      resolved.membership
    );

    return NextResponse.json(feed, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[GET /api/clubs/[code]/feed]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Failed to load club feed.",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}
