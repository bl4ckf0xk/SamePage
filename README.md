# SamePage

> **A spoiler-free book, show, anime, and game club where every reaction, quote, and theory is locked to an exact Chapter or Episode — and twist chapters can be wax-sealed with Proof-of-Read Checkpoints — enforced physically by AWS Amplify Gen 3 Managed PostgreSQL 17 Row-Level Security & Triggers.**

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
1. **Left Pane — Maya Lin (`Chapter 14 of 20`)**: Read the Chapter 14 manuscript in the editorial reader, then post a note, theory, or quote from the composer (or click **Seal Ch. 14** to add a Proof-of-Read question, e.g. answer `beeswax`).
2. **Right Pane — Leo Vance (`Chapter 6 of 20`)**: Watch Leo's **"8 Notes Shielded · Unlock at Chapter 14"** pill and the "Locked Vault" banner in his reader while **0 bytes** of Maya's spoiler or checkpoint answer cross the wire.
3. **Inspect the Wire Proof Drawer** at the bottom of the screen to view Leo's raw JSON response (`futureSpoilerBytesOnWire: 0`, `checkpointAnswerBytesOnWire: 0`) alongside the active PostgreSQL 17 RLS policy and progress-gate trigger.
4. **Slide Leo forward to Chapter 14**: Chapters 9 and 12 unlock freely, then **Maya's Ch. 14 Proof-of-Read Seal** intercepts the jump so Leo cannot cheat the slider! Type `beeswax` to earn **`Verified Ch. 14`** (or click **Break Seal & Peek** to stamp a **`Broke Seal (Ch. 14)`** badge on Maya's roster), then export a retina **Finale Recap Card** PNG directly from HTML5 Canvas.

---

## The Problem

Friends rarely read books, watch shows, or play story-driven games at the exact same pace. Group chats either force fast readers to bite their tongue for weeks (forgetting their best reactions) or accidentally ruin twists for friends who are three chapters behind.

Most "spoiler-tag" apps hide text with CSS (`blur()`) or client-side filters — meaning the spoiler is still sitting in the JSON response on the network tab — and let impatient readers freely drag a progress bar ahead without reading. **SamePage** enforces both spoiler hiding and Proof-of-Read checkpoints at the **database engine level**: if you are on Chapter 6, PostgreSQL 17 literally refuses to return rows from Chapter 9, 12, or 14, and blocks advancing your progress past a wax-sealed twist chapter until you verify a normalized story answer (or log an audited `BROKEN_SEAL` badge).

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["Browser (Next.js 16 App Router + Tailwind v4)"]
    Sandbox["/ Split-Screen Judge Sandbox\n(Maya Ch. 14 Seal vs Leo Ch. 6)"]
    Rooms["/clubs & /club/[code]\n(Real Clubs + Proof-of-Read Seals)"]
    Canvas["HTML5 Canvas\nFinale Recap PNG Export"]
  end

  subgraph Server["Next.js Route Handlers (Amplify Gen 3 SSR)"]
    AuthBridge["/api/auth/*\n(Cookie Session Bridge)"]
    SandboxAPI["/api/sandbox/*\n(Per-Visitor Isolated Club Cookie)"]
    ClubAPI["/api/clubs/*\n(Feed, Progress, Reactions & Checkpoints)"]
  end

  subgraph AmplifyBackend["AWS Amplify Gen 3 Managed Backend"]
    Auth["Managed Auth\n(Email + Password JWTs)"]
    PostgREST["PostgREST Data API\n(Role: authenticated)"]
    PG[("PostgreSQL 17\nSpoiler-Shield RLS + Checkpoint Trigger\n+ Zero-Leak Vault & Seal RPCs")]
  end

  Sandbox --> SandboxAPI
  Sandbox --> ClubAPI
  Rooms --> AuthBridge
  Rooms --> ClubAPI
  Sandbox --> Canvas
  Rooms --> Canvas

  AuthBridge --> Auth
  SandboxAPI -->|"SigV4 Admin (Seed/Reset Only)"| PG
  ClubAPI -->|"User JWT (RLS & Triggers Enforced)"| PostgREST
  PostgREST --> PG
```

### Security & Resilience Highlights
- **True Database-Level Spoiler Shield:** Zero TypeScript spoiler filtering in `fetchClubFeed()` — all queries execute as PostgreSQL role `authenticated` with the caller's JWT.
- **Zero-Leak Proof-of-Read Checkpoints (`private.checkpoint_secrets`):** Ahead readers can seal twist chapters with short-answer story questions. Answers are normalized (case, punctuation, and leading `a/an/the` stripped) and SHA-256 hashed inside `private.checkpoint_secrets` (`0` answer bytes ever reach the browser).
- **Target-Only Trigger Gate & "Break Seal" Accountability:** `memberships_checkpoint_gate_trg` blocks direct PostgREST `PATCH /memberships` jumps past the highest unpassed checkpoint in `(old_progress, new_progress]`. Binge readers only answer the single highest target checkpoint, while an optional **Break Seal & Peek** escape hatch prevents edition-mismatch deadlocks by recording an immutable `BROKEN_SEAL` badge visible to the club.
- **Editorial Reader & Book Upload:** Clubs can upload a book (parsed into chapters by `src/lib/book-parser.ts`, optionally archived to S3). The reading pane serves only chapters up to the reader's `current_progress`, and margin notes can anchor to a highlighted quote (`reactions.highlight_quote`). See [`migrations/20261223084000_add_club_chapters_and_book_storage.sql`](./migrations/20261223084000_add_club_chapters_and_book_storage.sql).
- **Zero-Grant `anon` Posture:** `public.clubs`, `public.memberships`, `public.reactions`, `public.chapter_checkpoints`, and `public.checkpoint_passes` grant access strictly to `authenticated` (with `checkpoint_passes` strictly read-only `SELECT` so passes can never be forged outside `SECURITY DEFINER` RPCs).
- **Per-Visitor Isolated Sandbox:** Each visitor receives a private `is_sandbox = true` copy of *"The Glass Lighthouse"* scoped to an HTTP-only `samepage_sandbox_club` cookie, with automatic 24-hour stale sandbox cleanup.
- **Hardened HTTP Headers & Cold-Start Resilience:** Dynamic `Content-Security-Policy` `connect-src` + automatic `503 DB_UNAVAILABLE` backoff retry (`src/lib/fetch-with-wakeup.ts`).

---

## How PostgreSQL 17 Physically Prevents Spoiler Leaks & Slider Cheating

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

To stop impatient readers from simply dragging their progress slider past a sealed chapter (or overshooting Ch. 14 by sliding to Ch. 15), `memberships_checkpoint_gate_trg` in [`migrations/20261223053636_add_proof_of_read_checkpoints.sql`](./migrations/20261223053636_add_proof_of_read_checkpoints.sql) enforces **Target-Only Proof-of-Read Verification** directly on `public.memberships`:

```sql
CREATE TRIGGER memberships_checkpoint_gate_trg
  BEFORE INSERT OR UPDATE ON public.memberships
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_checkpoint_gate_on_progress();
```

And to show readers **how many** notes are waiting ahead without leaking a single byte of text, `public.get_locked_vault_counts(p_club_id UUID)` runs as `SECURITY DEFINER` with `SET search_path = ''` and returns **only** `{ progress_unit, locked_count }`.

### Automated Adversarial RLS, Checkpoint & Isolation Suite (`scripts/verify-rls.mjs`)

Because `db query` runs as `amplify_admin` (`BYPASSRLS`), SamePage includes an end-to-end automated verification script that signs up three real ephemeral users through `@aws-amplifygen3/backend-client-js` and asserts all **13 adversarial security invariants** against the live PostgREST Data API and Next.js Route Handlers:

```bash
npm run verify:rls
```

Assertions verified automatically:
1. **Zero Spoiler Leak:** Leo at Chapter 6 queries `reactions` and receives `0` rows with `progress_unit > 6` and zero future spoiler bytes on the wire.
2. **Write Gate (`409 WRITE_CONFLICT`):** Leo is blocked by `spoiler_shield_insert` when attempting to post a Chapter 10 note while at Chapter 6.
3. **Zero-Leak Vault Counts:** `rpc('get_locked_vault_counts')` returns only chapter numbers and counts (`Ch. 9: 1`, `Ch. 14: 1`).
4. **Anonymous Gate (`401 / 42501`):** Unauthenticated `anon` queries to `reactions` are rejected.
5. **Dynamic Time-Capsule Unlock:** Updating Leo's `current_progress` to `14` (when unsealed) unlocks Maya's Chapter 9 and Chapter 14 notes.
6. **Verdict-Only Trigger (`42501`):** Leo can mark a fellow member's unlocked theory verdict, but altering `body` or `progress_unit` is rejected by `reactions_verdict_only_update_trg`.
7. **Cross-Club Read Isolation:** A 3rd authenticated user in a separate club receives `0` reactions and `0` locked vault counts from Club 1.
8. **Spoofed `author_id` Insert Guard:** Leo attempting to `INSERT` a reaction with Maya's `author_id` is rejected by `spoiler_shield_insert`.
9. **Non-Sandbox Actor Guard (`HTTP 403`):** Calling `/api/clubs/[realClubCode]/feed?sandboxActor=maya` on a real (`is_sandbox = false`) club returns `HTTP 403`.
10. **Proof-of-Read Gate & Zero Answer Leak:** `chapter_checkpoints` leaks `0` answer/hash bytes, direct `INSERT` on `checkpoint_passes` is denied, and direct PostgREST `PATCH /memberships` jumps onto or past a sealed chapter are blocked by `memberships_checkpoint_gate_trg`.
11. **Target-Only Normalized Unlock:** Submitting `"  The Brass Key!! "` normalizes to `"brass key"`, passes Ch. 17 via SHA-256 verification, and skips an earlier Ch. 15 quiz in one target-only step.
12. **Break-Seal Accountability & Anti-Wash Immutability:** Breaking a seal records `BROKEN_SEAL` on the club roster and cannot be washed away by submitting the real answer after peeking.
13. **Direct-Join Guard (`409 / 42501`):** An authenticated non-creator who knows a club's UUID is blocked by `memberships_insert_self` from inserting directly into `public.memberships` outside `join_club_by_code`.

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

# 4. Run the automated 13-assertion RLS & checkpoint leak test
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
