# Failures & Fixes Log

A chronological engineering log of the real bugs and platform gotchas caught and fixed while building SamePage on **AWS Amplify Gen 3 Managed PostgreSQL 17**.

---

## 1. Direct Postgres Connections Silently Bypassed RLS (`amplify_admin` has `BYPASSRLS`)
- **Symptom:** Early architecture drafts planned to connect Next.js Route Handlers directly to PostgreSQL and call `SET LOCAL app.current_user_id = $1` per request. Testing with `aws amplifygen3 local db query` appeared to "work", hiding the fact that RLS was never being evaluated.
- **Root Cause:** Direct database connections on Amplify Gen 3 (`@aws-amplifygen3/db-js` and `db query`) authenticate as `amplify_admin`, which carries PostgreSQL's `BYPASSRLS` attribute and cannot `SET ROLE`. Every RLS policy is silently skipped.
- **Fix:** Switched all user-facing queries to Amplify Gen 3's PostgREST Data API (`@aws-amplifygen3/backend-client-js`), which executes strictly as PostgreSQL role `authenticated` with the caller's JWT so `(SELECT auth.uid())` enforces RLS natively ([`src/lib/amplify-server.ts`](./src/lib/amplify-server.ts)). Wrote [`scripts/verify-rls.mjs`](./scripts/verify-rls.mjs) to test RLS exclusively through real user JWTs rather than `db query`.

## 2. `42P17` Infinite Recursion on `public.memberships` Policies
- **Symptom:** Querying `public.memberships` or `public.reactions` under the `authenticated` role failed with PostgreSQL error `42P17: infinite recursion detected in policy for relation "memberships"`.
- **Root Cause:** An RLS policy on `public.memberships` ran a subquery against `public.memberships` to check fellow club members, triggering the same policy recursively.
- **Fix:** Moved membership and progress lookups into `SECURITY DEFINER` helpers (`private.my_club_ids()` and `private.my_club_progress(UUID)`) inside a non-exposed `private` schema with `SET search_path = ''`, verified clean with `aws amplifygen3 local db lint --level error --schema public,private --fail-on error` ([`migrations/20261222173946_init_samepage.sql`](./migrations/20261222173946_init_samepage.sql)).

## 3. PostgREST `INSERT ... RETURNING *` CTE Snapshot Mismatch on `memberships`
- **Symptom:** Creating a new club and inserting the creator's first row into `public.memberships` with `.insert(...).select().single()` failed RLS read-back even though the insert itself succeeded.
- **Root Cause:** PostgREST evaluates `INSERT ... RETURNING *` inside a CTE where the `SECURITY DEFINER` function `private.my_club_ids()` reads the pre-statement snapshot—before the newly inserted membership row is visible to the helper.
- **Fix:** Added a follow-up migration ([`migrations/20261222175517_allow_self_select_on_memberships.sql`](./migrations/20261222175517_allow_self_select_on_memberships.sql)) altering `memberships_select_fellow_members` to allow direct self-read (`user_id = (SELECT auth.uid())`) alongside `club_id IN (SELECT private.my_club_ids())`.

## 4. `Content-Security-Policy` `connect-src` Blocking `AMPLIFY_BACKEND_URL` in SSR
- **Symptom:** After deploying to the cloud `preview` environment with strict security headers, browser auth and backend requests were blocked by CSP violations.
- **Root Cause:** A static `connect-src 'self'` header did not allow the deployed `*.backend.amplify.app` origin resolved at build time.
- **Fix:** Computed `connect-src` dynamically in [`next.config.ts`](./next.config.ts) from `new URL(process.env.AMPLIFY_BACKEND_URL).origin` (plus localhost/loopback strictly in development), while inlining `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` via Next.js `env`.

## 5. Dual-Stack IPv6 DNS Hangs During Local Development
- **Symptom:** Local Next.js SSR Route Handlers and `scripts/verify-rls.mjs` intermittently timed out or stalled for 10–30 seconds when connecting to `*.backend.amplify.app` or local endpoints.
- **Root Cause:** On developer networks where dual-stack DNS returns non-routable IPv6 (`AAAA`) records ahead of IPv4 (`A`), Node's `undici` fetch attempted IPv6 first before failing over.
- **Fix:** Patched `dns.lookup` in local non-AWS runtimes (`!process.env.AWS_EXECUTION_ENV`) to prefer IPv4 (`family: 4`) in [`src/lib/amplify-server.ts`](./src/lib/amplify-server.ts) and [`scripts/verify-rls.mjs`](./scripts/verify-rls.mjs), eliminating local connection hangs without altering AWS cloud execution.

## 6. Free-Tier `503 DB_UNAVAILABLE` Cold Starts After Idle Pause
- **Symptom:** Visiting the live URL after the Amplify Gen 3 Basic Free Tier PostgreSQL 17 database auto-paused returned an immediate `503` error on `/api/sandbox/session` or `/api/clubs/[code]/feed`.
- **Root Cause:** Serverless PostgreSQL on the Basic Free Tier scales to zero when idle and returns `503` (`DB_UNAVAILABLE` / `DATABASE_UNAVAILABLE`) for a few seconds while resuming compute.
- **Fix:** Mapped database-unavailable errors explicitly to HTTP `503` in [`src/lib/club-service.ts`](./src/lib/club-service.ts) and added [`src/lib/fetch-with-wakeup.ts`](./src/lib/fetch-with-wakeup.ts) with exponential backoff retries (`maxRetries = 3`, `baseDelayMs = 2000`) plus a non-intrusive "Waking up database..." UI banner so visitors and judges recover seamlessly without refreshing.
