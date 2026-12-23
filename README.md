# SamePage

> **A spoiler-free book, show, anime, and game club where every reaction, quote, and theory is locked to an exact Chapter or Episode — enforced physically by AWS Amplify Gen 3 Managed PostgreSQL 17 Row-Level Security.**

[![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg)](./LICENSE)
[![Built with AWS Amplify Gen 3](https://img.shields.io/badge/AWS-Amplify%20Gen%203-FF9900.svg)](https://aws.amazon.com/amplify/)
[![Next.js 16](https://img.shields.io/badge/Next.js-16.5-111827.svg)](https://nextjs.org/)
[![PostgreSQL 17 RLS](https://img.shields.io/badge/PostgreSQL%2017-Row--Level%20Security-336791.svg)](https://www.postgresql.org/docs/17/ddl-rowsecurity.html)

**Quick Judge Links:** [Live App](https://samepage.amplify.app) · [AWS Agent Toolkit Proof](./docs/evidence/agent-toolkit-proof.txt) · [Failures & Fixes Log](./FAILURES.md) · [Backend Resume Runbook](./docs/RESUME.md)

---

## Live Demo (Zero Sign-Up Required)

- **Production Environment (Live):** [https://samepage.amplify.app](https://samepage.amplify.app)
- **Video Walkthrough (2:30):** [Watch on YouTube](https://youtu.be/YOUR-VIDEO-ID) <!-- TODO: paste public YouTube URL after upload -->
- **Preview Environment (Live):** [https://preview-reaz--samepage.amplify.app](https://preview-reaz--samepage.amplify.app)

Visit the home page (`/`) to test the **Live Split-Screen Judge Sandbox** immediately with zero login:
1. **Left Pane — Maya Lin (`Chapter 14 of 20`)**: Click **"Drop a Ch. 14 Plot Twist"** (or write your own spoiler).
2. **Right Pane — Leo Vance (`Chapter 6 of 20`)**: Watch Leo's amber Chapter 14 vault badge increment live while **0 bytes** of Maya's spoiler cross the wire.
3. **Inspect the Wire Proof Drawer** at the bottom of the screen to view Leo's raw JSON response (`futureSpoilerBytesOnWire: 0`) alongside the active PostgreSQL 17 RLS policy.
4. **Slide Leo forward to Chapter 14** to watch the time-capsule notes unlock live from Postgres, then click **Finale Recap Card** to export a retina PNG of *"Theory vs. Reality"* directly from HTML5 Canvas.

---

## The Problem

Friends rarely read books, watch shows, or play story-driven games at the exact same pace. Group chats either force fast readers to bite their tongue for weeks (forgetting their best reactions) or accidentally ruin twists for friends who are three chapters behind.

Most "spoiler-tag" apps hide text with CSS (`blur()`) or client-side filters — meaning the spoiler is still sitting in the JSON response on the network tab. **SamePage** enforces spoiler protection at the **database engine level**: if you are on Chapter 6, PostgreSQL 17 literally refuses to return rows from Chapter 9, 12, or 14.

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["Browser (Next.js 16 App Router + Tailwind v4)"]
    Sandbox["/ Split-Screen Judge Sandbox\n(Maya Ch. 14 vs Leo Ch. 6)"]
    Rooms["/clubs & /club/[code]\n(Real Authenticated Clubs)"]
    Canvas["HTML5 Canvas\nFinale Recap PNG Export"]
  end

  subgraph Server["Next.js Route Handlers (Amplify Gen 3 SSR)"]
    AuthBridge["/api/auth/*\n(Cookie Session Bridge)"]
    SandboxAPI["/api/sandbox/*\n(Per-Visitor Isolated Club Cookie)"]
    ClubAPI["/api/clubs/*\n(User-Scoped JWT Data Client)"]
  end

  subgraph AmplifyBackend["AWS Amplify Gen 3 Managed Backend"]
    Auth["Managed Auth\n(Email + Password JWTs)"]
    PostgREST["PostgREST Data API\n(Role: authenticated)"]
    PG[("PostgreSQL 17\nSpoiler-Shield RLS Policies\n+ Zero-Leak Vault RPCs")]
  end

  Sandbox --> SandboxAPI
  Sandbox --> ClubAPI
  Rooms --> AuthBridge
  Rooms --> ClubAPI
  Sandbox --> Canvas
  Rooms --> Canvas

  AuthBridge --> Auth
  SandboxAPI -->|"SigV4 Admin (Seed/Reset Only)"| PG
  ClubAPI -->|"User JWT (RLS Enforced)"| PostgREST
  PostgREST --> PG
```

### Security & Resilience Highlights
- **True Database-Level Spoiler Shield:** Zero TypeScript spoiler filtering in `fetchClubFeed()` — all queries execute as PostgreSQL role `authenticated` with the caller's JWT.
- **Zero-Grant `anon` Posture:** `public.clubs`, `public.memberships`, and `public.reactions` grant `SELECT/INSERT/UPDATE/DELETE` strictly to `authenticated`, with zero grants to `anon`.
- **Per-Visitor Isolated Sandbox:** Each visitor receives a private `is_sandbox = true` copy of *"The Glass Lighthouse"* scoped to an HTTP-only `samepage_sandbox_club` cookie, with automatic 24-hour stale sandbox cleanup.
- **Hardened HTTP Headers:** Framework-level `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and a strict `Content-Security-Policy` whose `connect-src` dynamically allows only `'self'` and the deployed `AMPLIFY_BACKEND_URL` origin.
- **Free-Tier Cold-Start Resilience:** Automatic `503 DB_UNAVAILABLE` backoff retry (`src/lib/fetch-with-wakeup.ts`) with a non-intrusive UI wakeup banner when the serverless database resumes from idle.

---

## How PostgreSQL 17 RLS Physically Prevents Spoiler Leaks

Every row in `public.reactions` is protected by `spoiler_shield_select` and `spoiler_shield_insert` in [`migrations/20261222173946_init_samepage.sql`](./migrations/20261222173946_init_samepage.sql):

```sql
CREATE POLICY "spoiler_shield_select"
  ON public.reactions FOR SELECT TO authenticated
  USING (
    club_id IN (SELECT private.my_club_ids())
    AND (
      author_id = (SELECT auth.uid())
      OR progress_unit <= COALESCE(private.my_club_progress(club_id), -1)
    )
  );
```

To show readers **how many** notes are waiting ahead without leaking a single byte of text, `public.get_locked_vault_counts(p_club_id UUID)` runs as `SECURITY DEFINER` with `SET search_path = ''`, resolves the caller internally via `(SELECT auth.uid())`, and returns **only** `{ progress_unit, locked_count }`:

```sql
CREATE OR REPLACE FUNCTION public.get_locked_vault_counts(p_club_id UUID)
RETURNS TABLE(progress_unit INT, locked_count BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.progress_unit, COUNT(*)::BIGINT AS locked_count
  FROM public.reactions r
  WHERE r.club_id = p_club_id
    AND EXISTS (
      SELECT 1 FROM public.memberships m_check
      WHERE m_check.club_id = p_club_id
        AND m_check.user_id = (SELECT auth.uid())
    )
    AND r.author_id <> (SELECT auth.uid())
    AND r.progress_unit > COALESCE((
      SELECT m.current_progress
      FROM public.memberships m
      WHERE m.club_id = p_club_id
        AND m.user_id = (SELECT auth.uid())
      LIMIT 1
    ), 0)
  GROUP BY r.progress_unit
  ORDER BY r.progress_unit ASC;
$$;
```

### Automated Adversarial RLS & Isolation Suite (`scripts/verify-rls.mjs`)

Because `db query` runs as `amplify_admin` (`BYPASSRLS`), SamePage includes an end-to-end automated verification script that signs up three real ephemeral users through `@aws-amplifygen3/backend-client-js` and asserts all **9 adversarial security invariants** against the live PostgREST Data API and Next.js Route Handlers:

```bash
npm run verify:rls
```

Assertions verified automatically:
1. **Zero Spoiler Leak:** Leo at Chapter 6 queries `reactions` and receives `0` rows with `progress_unit > 6` and zero future spoiler bytes on the wire.
2. **Write Gate (`409 WRITE_CONFLICT`):** Leo is blocked by `spoiler_shield_insert` when attempting to post a Chapter 10 note while at Chapter 6.
3. **Zero-Leak Vault Counts:** `rpc('get_locked_vault_counts')` returns only chapter numbers and counts (`Ch. 9: 1`, `Ch. 14: 1`).
4. **Anonymous Gate (`401 / 42501`):** Unauthenticated `anon` queries to `reactions` are rejected.
5. **Dynamic Time-Capsule Unlock:** Updating Leo's `current_progress` to `14` immediately unlocks Maya's Chapter 9 and Chapter 14 notes.
6. **Verdict-Only Trigger (`42501`):** Leo can mark a fellow member's unlocked theory verdict, but altering `body` or `progress_unit` is rejected by `reactions_verdict_only_update_trg`.
7. **Cross-Club Read Isolation:** A 3rd authenticated user in a separate club receives `0` reactions and `0` locked vault counts from Club 1.
8. **Spoofed `author_id` Insert Guard:** Leo attempting to `INSERT` a reaction with Maya's `author_id` is rejected by `spoiler_shield_insert`.
9. **Non-Sandbox Actor Guard (`HTTP 403`):** Calling `/api/clubs/[realClubCode]/feed?sandboxActor=maya` on a real (`is_sandbox = false`) club returns `HTTP 403`, both with and without a valid `samepage_sandbox_club` cookie.

---

## Local Setup & Development

### Prerequisites
- **Node.js `>= 22.12.0`**
- **AWS CLI v2** with `aws amplifygen3` support
- **Docker Desktop** or **Finch** (for the offline local PostgreSQL 17 + Auth + PostgREST stack)

### Run Locally (100% Offline at `$0.00`)

```bash
# 1. Install dependencies
npm ci

# 2. Boot the local Amplify Gen 3 fullstack environment (PostgreSQL 17 + Auth + Next.js)
aws amplifygen3 local run

# 3. Apply database migrations & run the Amplify Gen 3 security linter
aws amplifygen3 local migration apply
aws amplifygen3 local db lint --level error --schema public,private --fail-on error

# 4. Run the automated two-user RLS leak test
npm run verify:rls
```

### Cloud Deployment (AWS Amplify Gen 3)

```bash
# Verify AWS credentials
aws amplifygen3 app list

# Build locally to verify TypeScript & Next.js
npm run build

# Deploy to preview environment (frontend + managed PostgreSQL 17 + migrations)
aws amplifygen3 deploy

# Promote to production (after verifying preview)
aws amplifygen3 deploy -e production
```

---

## Cost Breakdown — `$0.00 / month` on AWS Amplify Gen 3 Basic Plan

| Component | AWS Service / Implementation | Monthly Cost |
|---|---|---|
| Fullstack Next.js 16 Hosting + SSR + CDN + HTTPS | AWS Amplify Gen 3 Basic Free Tier | `$0.00` |
| Managed PostgreSQL 17 Database + Auto-Pause | AWS Amplify Gen 3 Backend (1 CU, 1-day backup) | `$0.00` |
| Email & Password Authentication + JWTs | AWS Amplify Gen 3 Managed Auth | `$0.00` |
| Managed Web Application Firewall | AWS Amplify Gen 3 Default WAF | `$0.00` |
| *"Theory vs. Reality"* Finale Recap PNG Export | Client-side HTML5 2D `<canvas>` (zero S3/Lambda) | `$0.00` |
| **Total** | | **`$0.00 / mo`** |

---

## License

Licensed under the [MIT License](./LICENSE).
