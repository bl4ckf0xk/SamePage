import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserClient } from "@/lib/amplify-server";
import {
  isDatabaseUnavailableError,
  mapClubRow,
  type DbClubRow,
} from "@/lib/club-service";
import { JoinClubSchema, formatZodError } from "@/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const authCtx = await getAuthenticatedUserClient();
    if (!authCtx) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in." },
        { status: 401 }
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

    const parsed = JoinClubSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { client } = authCtx;
    const { data: clubId, error: rpcError } = await client.rpc(
      "join_club_by_code",
      {
        p_invite_code: parsed.data.inviteCode,
        p_display_name: parsed.data.displayName,
        p_avatar_color: parsed.data.avatarColor,
      }
    );

    if (rpcError || !clubId) {
      if (isDatabaseUnavailableError(rpcError)) {
        return NextResponse.json(
          {
            error:
              "Database is waking up from idle. Please retry in a few seconds.",
            code: "DB_UNAVAILABLE",
          },
          { status: 503 }
        );
      }
      const code = rpcError?.code ?? "";
      if (
        code === "P0002" ||
        rpcError?.message?.toLowerCase().includes("invalid invite code")
      ) {
        return NextResponse.json(
          { error: "Invalid invite code. Double-check the code and try again." },
          { status: 404 }
        );
      }
      return NextResponse.json(
        { error: rpcError?.message || "Unable to join club." },
        { status: 500 }
      );
    }

    const { data: clubRow, error: clubError } = await client
      .from("clubs")
      .select(
        "id, invite_code, title, author_or_creator, media_type, unit_label, total_units, cover_accent, is_sandbox, created_at"
      )
      .eq("id", String(clubId))
      .single();

    if (clubError || !clubRow) {
      return NextResponse.json(
        {
          clubId: String(clubId),
          inviteCode: parsed.data.inviteCode,
          club: null,
        },
        { status: 200 }
      );
    }

    const club = mapClubRow(clubRow as DbClubRow);
    return NextResponse.json({
      clubId: club.id,
      inviteCode: club.inviteCode,
      club,
    });
  } catch (err) {
    console.error("[POST /api/clubs/join]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Unable to join club.",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}
