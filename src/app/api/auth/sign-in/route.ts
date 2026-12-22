import { NextRequest, NextResponse } from "next/server";
import { getAmplifyBackendConfig } from "@/lib/amplify-server";
import { SignInSchema, formatZodError } from "@/lib/validation";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = SignInSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: formatZodError(parsed.error) },
      { status: 400 }
    );
  }

  const { backendUrl, publishableKey } = getAmplifyBackendConfig();

  const answer = await fetch(`${backendUrl}/auth/sign-in/email`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      "content-type": "application/json",
      origin: new URL(backendUrl).origin,
    },
    body: JSON.stringify({
      email: parsed.data.email,
      password: parsed.data.password,
    }),
    cache: "no-store",
  });

  if (!answer.ok) {
    const errPayload = (await answer.json().catch(() => ({}))) as {
      code?: string;
      message?: string;
    };
    const code = String(errPayload.code ?? answer.status);
    const message =
      code === "INVALID_EMAIL_OR_PASSWORD"
        ? "Incorrect email or password."
        : errPayload.message || "Unable to sign in. Please try again.";
    return NextResponse.json(
      { error: message, code },
      { status: answer.status >= 400 && answer.status < 600 ? answer.status : 401 }
    );
  }

  const payload = (await answer.json().catch(() => ({}))) as {
    user?: Record<string, unknown>;
  };

  for (const line of answer.headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(";");
    const eqIdx = pair.indexOf("=");
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    const rawValue = pair.slice(eqIdx + 1);
    // Deployed backends emit empty Max-Age=0 clear headers first; skip them.
    if (!name.endsWith("amplifygen3.session_token") || !rawValue) continue;

    const maxAgeAttr = attributes.find((attr) =>
      attr.trim().toLowerCase().startsWith("max-age=")
    );
    const maxAgeNum = maxAgeAttr
      ? Number(maxAgeAttr.split("=")[1])
      : undefined;

    const response = NextResponse.json({ user: payload.user ?? null });
    // Decode once because Next.js cookies.set percent-encodes the value again.
    response.cookies.set(name, decodeURIComponent(rawValue), {
      httpOnly: true,
      secure: name.startsWith("__"),
      sameSite: "lax",
      path: "/",
      maxAge:
        maxAgeNum && Number.isFinite(maxAgeNum) && maxAgeNum > 0
          ? maxAgeNum
          : undefined,
    });
    return response;
  }

  return NextResponse.json(
    { error: "Sign-in succeeded but no session cookie was returned.", code: "NO_SESSION_COOKIE" },
    { status: 500 }
  );
}
