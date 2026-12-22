import { NextRequest, NextResponse } from "next/server";
import { isDatabaseUnavailableError } from "@/lib/club-service";
import {
  SANDBOX_COOKIE_NAME,
  getOrCreateSandboxClub,
} from "@/lib/sandbox-seed";

export async function GET(request: NextRequest) {
  try {
    const existingCookie = request.cookies.get(SANDBOX_COOKIE_NAME)?.value;
    const { clubId, inviteCode } = await getOrCreateSandboxClub(existingCookie);

    const response = NextResponse.json(
      { inviteCode, clubId },
      { headers: { "Cache-Control": "no-store" } }
    );

    response.cookies.set(SANDBOX_COOKIE_NAME, clubId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (err) {
    console.error("[GET /api/sandbox/session]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Unable to initialize sandbox session.",
        code: unavailable ? "DB_UNAVAILABLE" : "SANDBOX_INIT_FAILED",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}
