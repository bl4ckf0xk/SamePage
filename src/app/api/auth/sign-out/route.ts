import { NextRequest, NextResponse } from "next/server";
import { getAmplifyBackendConfig } from "@/lib/amplify-server";

const SESSION_COOKIE_NAMES = [
  "amplifygen3.session_token",
  "__Host-amplifygen3.session_token",
  "__Secure-amplifygen3.session_token",
] as const;

export async function POST(request: NextRequest) {
  try {
    const { backendUrl, publishableKey } = getAmplifyBackendConfig();
    const cookieHeader = request.headers.get("cookie");
    if (cookieHeader) {
      await fetch(`${backendUrl}/auth/sign-out`, {
        method: "POST",
        headers: {
          apikey: publishableKey,
          origin: new URL(backendUrl).origin,
          cookie: cookieHeader,
        },
        cache: "no-store",
      }).catch(() => {
        // Best-effort remote sign-out; always clear browser cookies below.
      });
    }
  } catch {
    // Always expire local session cookies even if backend config is unavailable.
  }

  const response = NextResponse.json({ ok: true });
  for (const name of SESSION_COOKIE_NAMES) {
    response.cookies.set(name, "", {
      httpOnly: true,
      secure: name.startsWith("__"),
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
  return response;
}
