import { NextRequest, NextResponse } from "next/server";
import { isDatabaseUnavailableError } from "@/lib/club-service";
import { SANDBOX_COOKIE_NAME, resetSandboxClub } from "@/lib/sandbox-seed";

export async function POST(request: NextRequest) {
  try {
    const existingCookie = request.cookies.get(SANDBOX_COOKIE_NAME)?.value;
    const { clubId, inviteCode } = await resetSandboxClub(existingCookie);

    const response = NextResponse.json(
      { inviteCode, clubId, reset: true },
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
    console.error("[POST /api/sandbox/reset]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : "Unable to reset sandbox session.",
        code: unavailable ? "DB_UNAVAILABLE" : "SANDBOX_RESET_FAILED",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}
