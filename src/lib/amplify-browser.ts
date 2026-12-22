"use client";

import { createClient } from "@aws-amplifygen3/backend-client-js";

type AmplifyBrowserClient = ReturnType<typeof createClient>;

let browserClient: AmplifyBrowserClient | undefined;

/**
 * Lazy browser singleton for the Amplify Gen 3 backend.
 *
 * Uses `sessionStore: 'cookie'` so Next.js Server Components and Route Handlers
 * (`createServerAuth`) can read the authenticated session even when the deployed
 * Amplify backend runs on a separate host (token mode).
 *
 * Call only inside client effects or event handlers, never during SSR render.
 */
export function getAmplifyBrowserClient(): AmplifyBrowserClient {
  if (!browserClient) {
    const url = process.env.AMPLIFY_BACKEND_URL;
    const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;

    if (!url || !publishableKey) {
      throw new Error(
        "Missing AMPLIFY_BACKEND_URL or AMPLIFY_BACKEND_PUBLISHABLE_KEY. Start the app with `aws amplifygen3 local run` or deploy via `aws amplifygen3 deploy`."
      );
    }

    browserClient = createClient(url, publishableKey, {
      auth: {
        sessionStore: "cookie",
      },
    });
  }

  return browserClient;
}
