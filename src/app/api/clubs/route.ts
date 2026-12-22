import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserClient } from "@/lib/amplify-server";
import {
  generateInviteCode,
  isDatabaseUnavailableError,
  mapClubRow,
  mapMemberRow,
  type DbClubRow,
  type DbMemberRow,
} from "@/lib/club-service";
import {
  CreateClubSchema,
  formatZodError,
  type ClubListItem,
} from "@/lib/validation";

export async function GET() {
  try {
    const authCtx = await getAuthenticatedUserClient();
    if (!authCtx) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in." },
        { status: 401 }
      );
    }

    const { client, user } = authCtx;
    const [membershipsRes, clubsRes] = await Promise.all([
      client
        .from("memberships")
        .select(
          "id, club_id, user_id, display_name, avatar_color, current_progress, updated_at"
        )
        .eq("user_id", user.id),
      client
        .from("clubs")
        .select(
          "id, invite_code, title, author_or_creator, media_type, unit_label, total_units, cover_accent, is_sandbox, created_at"
        )
        .eq("is_sandbox", false)
        .order("created_at", { ascending: false }),
    ]);

    if (membershipsRes.error) {
      const unavailable = isDatabaseUnavailableError(membershipsRes.error);
      return NextResponse.json(
        {
          error: unavailable
            ? "Database is waking up from idle. Please retry in a few seconds."
            : membershipsRes.error.message || "Failed to load memberships.",
          ...(unavailable ? { code: "DB_UNAVAILABLE" } : {}),
        },
        { status: unavailable ? 503 : 500 }
      );
    }
    if (clubsRes.error) {
      const unavailable = isDatabaseUnavailableError(clubsRes.error);
      return NextResponse.json(
        {
          error: unavailable
            ? "Database is waking up from idle. Please retry in a few seconds."
            : clubsRes.error.message || "Failed to load clubs.",
          ...(unavailable ? { code: "DB_UNAVAILABLE" } : {}),
        },
        { status: unavailable ? 503 : 500 }
      );
    }

    const membershipByClubId = new Map<string, DbMemberRow>();
    for (const row of (membershipsRes.data ?? []) as DbMemberRow[]) {
      if (row.club_id) {
        membershipByClubId.set(String(row.club_id), row);
      }
    }

    const clubs: ClubListItem[] = ((clubsRes.data ?? []) as DbClubRow[]).map(
      (row) => {
        const club = mapClubRow(row);
        const mem = membershipByClubId.get(club.id);
        return {
          ...club,
          myDisplayName: mem ? String(mem.display_name) : "",
          myAvatarColor: mem ? String(mem.avatar_color) : "#2563EB",
          myProgress: mem ? Number(mem.current_progress) : 1,
        };
      }
    );

    return NextResponse.json(
      { clubs },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[GET /api/clubs]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Unable to load your clubs.",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}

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

    const parsed = CreateClubSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { client, user } = authCtx;
    const input = parsed.data;

    let createdClub: DbClubRow | null = null;
    let lastError: { code?: string; message?: string } | null = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const inviteCode = generateInviteCode(6);
      const { data, error } = await client
        .from("clubs")
        .insert({
          invite_code: inviteCode,
          title: input.title,
          author_or_creator: input.authorOrCreator,
          media_type: input.mediaType,
          unit_label: input.unitLabel,
          total_units: input.totalUnits,
          cover_accent: input.coverAccent,
          is_sandbox: false,
        })
        .select(
          "id, invite_code, title, author_or_creator, media_type, unit_label, total_units, cover_accent, is_sandbox, created_at"
        )
        .single();

      if (!error && data) {
        createdClub = data as DbClubRow;
        break;
      }

      lastError = error;
      if (error?.code !== "23505") {
        break;
      }
    }

    if (!createdClub) {
      const unavailable = isDatabaseUnavailableError(lastError);
      return NextResponse.json(
        {
          error: unavailable
            ? "Database is waking up from idle. Please retry in a few seconds."
            : lastError?.message || "Failed to create club.",
          ...(unavailable ? { code: "DB_UNAVAILABLE" } : {}),
        },
        { status: unavailable ? 503 : 500 }
      );
    }

    const { data: memberRow, error: memberError } = await client
      .from("memberships")
      .insert({
        club_id: createdClub.id,
        user_id: user.id,
        display_name: input.displayName,
        avatar_color: input.avatarColor,
        current_progress: input.initialProgress,
      })
      .select(
        "id, club_id, user_id, display_name, avatar_color, current_progress, updated_at"
      )
      .single();

    if (memberError || !memberRow) {
      const unavailable = isDatabaseUnavailableError(memberError);
      // Best-effort cleanup if membership insert fails
      if (!unavailable) {
        await client.from("clubs").delete().eq("id", createdClub.id);
      }
      return NextResponse.json(
        {
          error: unavailable
            ? "Database is waking up from idle. Please retry in a few seconds."
            : memberError?.message || "Failed to create club membership.",
          ...(unavailable ? { code: "DB_UNAVAILABLE" } : {}),
        },
        { status: unavailable ? 503 : 500 }
      );
    }

    return NextResponse.json(
      {
        club: mapClubRow(createdClub),
        membership: mapMemberRow(memberRow as DbMemberRow),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/clubs]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Unable to create club.",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}
