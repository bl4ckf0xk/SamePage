import dns from "node:dns";
import { cookies } from "next/headers";
import {
  createClient,
  type Session,
  type User,
} from "@aws-amplifygen3/backend-client-js";
import {
  createServerAdmin,
  createServerAuth,
} from "@aws-amplifygen3/auth-js/server";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";

// On local developer networks where dual-stack DNS returns non-routable IPv6 ahead of IPv4,
// prefer IPv4 so Node undici fetch connects immediately to *.backend.amplify.app and 127.0.0.1.
if (!process.env.AWS_EXECUTION_ENV) {
  const mutableDns = dns as typeof dns & { __samepageIpv4Patched?: boolean };
  if (!mutableDns.__samepageIpv4Patched) {
    const origLookup = mutableDns.lookup.bind(mutableDns);
    mutableDns.lookup = ((
      hostname: string,
      options: unknown,
      callback?: unknown
    ) => {
      if (typeof options === "function") {
        return (origLookup as (...args: unknown[]) => unknown)(
          hostname,
          { family: 4 },
          options
        );
      }
      if (typeof options === "number") {
        return (origLookup as (...args: unknown[]) => unknown)(
          hostname,
          options || 4,
          callback
        );
      }
      const opts =
        options && typeof options === "object"
          ? (options as dns.LookupOptions)
          : {};
      return (origLookup as (...args: unknown[]) => unknown)(
        hostname,
        { ...opts, family: opts.family || 4 },
        callback
      );
    }) as typeof dns.lookup;
    mutableDns.__samepageIpv4Patched = true;
  }
}

export type AmplifyDataClient = ReturnType<typeof createClient>;
export type AmplifyAdminAuthClient = ReturnType<typeof createServerAdmin>;

export interface AuthenticatedUserContext {
  user: User;
  session: Session;
  client: AmplifyDataClient;
}

export function getAmplifyBackendConfig(): {
  backendUrl: string;
  publishableKey: string;
} {
  const backendUrl = process.env.AMPLIFY_BACKEND_URL;
  const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;

  if (!backendUrl || !publishableKey) {
    throw new Error(
      "Missing AMPLIFY_BACKEND_URL or AMPLIFY_BACKEND_PUBLISHABLE_KEY in server environment."
    );
  }

  return { backendUrl, publishableKey };
}

/**
 * Reads the incoming request's session cookie via `createServerAuth` and returns
 * a user-scoped PostgREST Data API client authenticated with that user's JWT.
 *
 * All queries executed through `client` run as PostgreSQL role `authenticated`
 * under Row-Level Security (`(select auth.uid())`).
 *
 * Returns `null` when the request has no valid signed-in session.
 */
export async function getAuthenticatedUserClient(): Promise<AuthenticatedUserContext | null> {
  const { backendUrl, publishableKey } = getAmplifyBackendConfig();
  const cookieStore = await cookies();

  const serverAuth = createServerAuth({
    baseUrl: `${backendUrl}/auth`,
    publishableKey,
    cookies: cookieStore,
  });

  const { data, error } = await serverAuth.getSession();
  if (error || !data.session || !data.session.access_token) {
    return null;
  }

  const accessToken = data.session.access_token;
  const client = createClient(backendUrl, publishableKey, {
    webTokenProvider: () => accessToken,
  });

  return {
    user: data.session.user,
    session: data.session,
    client,
  };
}

/**
 * Signs in a dedicated sandbox actor (e.g. Maya or Leo) in Node.
 *
 * In Node, each `createClient` instance maintains its own isolated session and
 * sends that actor's JWT on every Data API call, ensuring every sandbox query
 * runs as PostgreSQL role `authenticated` under true `(select auth.uid())` RLS.
 */
export async function createNodeActorClient(
  email: string,
  password: string
): Promise<AuthenticatedUserContext> {
  const { backendUrl, publishableKey } = getAmplifyBackendConfig();
  const client = createClient(backendUrl, publishableKey);

  const { data, error } = await client.auth.signIn.email({ email, password });
  if (error || !data?.session || !data.user) {
    throw new Error(
      `Failed to authenticate sandbox actor (${email}): ${error?.code ?? error?.message ?? "unknown error"}`
    );
  }

  return {
    user: data.user,
    session: data.session,
    client,
  };
}

/**
 * Server-only admin auth client (`service_role` via AWS SigV4).
 *
 * STRICTLY for bootstrapping sandbox demo accounts (Maya & Leo) and operator
 * maintenance — NEVER expose to browser code.
 */
export function createAdminAuthClient(): AmplifyAdminAuthClient {
  const { backendUrl } = getAmplifyBackendConfig();
  return createServerAdmin({
    baseUrl: `${backendUrl}/auth`,
  });
}

/**
 * Server-only `service_role` Data API client signed via AWS SigV4.
 *
 * STRICTLY for server-only sandbox club provisioning, seeding, and resetting
 * (e.g. isolated "The Glass Lighthouse" visitor clubs and stale sandbox cleanup).
 * NEVER use this client to read user-facing reaction feeds — it bypasses RLS!
 */
export function createAdminDataClient(): AmplifyDataClient {
  const { backendUrl } = getAmplifyBackendConfig();
  return createClient(backendUrl, {
    awsCredentialsProvider: fromNodeProviderChain(),
  });
}
