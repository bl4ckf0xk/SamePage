import { NextResponse } from "next/server";
import { getAuthenticatedUserClient } from "@/lib/amplify-server";
import { isDatabaseUnavailableError } from "@/lib/club-service";

export async function GET() {
  try {
    const authCtx = await getAuthenticatedUserClient();
    if (!authCtx) {
      return NextResponse.json(
        { user: null },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        user: {
          id: authCtx.user.id,
          email: authCtx.user.email ?? null,
          name: authCtx.user.name ?? null,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[GET /api/auth/me]", err);
    if (isDatabaseUnavailableError(err)) {
      return NextResponse.json(
        {
          user: null,
          error: "Database is waking up from idle. Please retry in a few seconds.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { user: null },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}
