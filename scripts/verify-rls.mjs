#!/usr/bin/env node
/**
 * SamePage — Automated Adversarial PostgreSQL 17 RLS & Isolation Verification Suite
 *
 * Proves that Spoiler-Shield Row-Level Security physically withholds future chapter
 * reactions at the database layer via Amplify Gen 3's PostgREST Data API
 * (`@aws-amplifygen3/backend-client-js`) — NEVER via `db query` (which runs as
 * `amplify_admin` with BYPASSRLS) — and verifies 13 adversarial security invariants
 * including Proof-of-Read Chapter Checkpoints, Target-Only Gates & Break-Seal Ledgers.
 *
 * Supports both:
 *   1. Local offline stack (`amplify.local.json` -> `local.endpoint` + `hpk_v1.local`)
 *   2. Cloud deployed `preview` / `production` environment (`.env.local`, env vars, or `aws amplifygen3 backend info`)
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClientFromEnv } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";

// Prefer IPv4 when non-routable IPv6 records precede IPv4 in dual-stack DNS responses
const cjsDns = createRequire(import.meta.url)("node:dns");
const origLookup = cjsDns.lookup;
cjsDns.lookup = function preferIpv4Lookup(hostname, options, callback) {
  if (typeof options === "function") {
    return origLookup.call(this, hostname, { family: 4 }, options);
  }
  if (typeof options === "number") {
    return origLookup.call(this, hostname, options || 4, callback);
  }
  return origLookup.call(
    this,
    hostname,
    { ...options, family: options?.family || 4 },
    callback
  );
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

function parseDotEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const vars = {};
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

function hydrateBackendEnvironment() {
  let branchArn = process.env.AMPLIFY_BACKEND_BRANCH_ARN ?? null;

  // 1. Check .env.local if env vars are not already exported
  if (
    !process.env.AMPLIFY_BACKEND_URL ||
    !process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY
  ) {
    const dotEnv = parseDotEnvFile(path.join(PROJECT_ROOT, ".env.local"));
    if (!process.env.AMPLIFY_BACKEND_URL && dotEnv.AMPLIFY_BACKEND_URL) {
      process.env.AMPLIFY_BACKEND_URL = dotEnv.AMPLIFY_BACKEND_URL;
    }
    if (
      !process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY &&
      dotEnv.AMPLIFY_BACKEND_PUBLISHABLE_KEY
    ) {
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY =
        dotEnv.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
    }
    if (!process.env.AWS_REGION && dotEnv.AWS_REGION) {
      process.env.AWS_REGION = dotEnv.AWS_REGION;
    }
    if (!branchArn && dotEnv.AMPLIFY_BACKEND_BRANCH_ARN) {
      branchArn = dotEnv.AMPLIFY_BACKEND_BRANCH_ARN;
    }
  }

  // 2. Check amplify.local.json if a local stack endpoint was recorded
  if (!process.env.AMPLIFY_BACKEND_URL) {
    const localConfigPath = path.join(PROJECT_ROOT, "amplify.local.json");
    if (fs.existsSync(localConfigPath)) {
      try {
        const localCfg = JSON.parse(fs.readFileSync(localConfigPath, "utf8"));
        if (localCfg?.local?.endpoint) {
          process.env.AMPLIFY_BACKEND_URL = localCfg.local.endpoint;
          process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ||= "hpk_v1.local";
        }
      } catch {
        // Ignore parse issues and continue to cloud discovery
      }
    }
  }

  // 3. Fallback to querying active Amplify Gen 3 preview backend via AWS CLI
  if (
    !process.env.AMPLIFY_BACKEND_URL ||
    !process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY
  ) {
    try {
      const raw = execFileSync(
        "aws",
        ["amplifygen3", "backend", "info", "-e", "preview", "--output", "json"],
        { cwd: PROJECT_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
      );
      const info = JSON.parse(raw);
      if (info?.BackendUrl && info?.PublishableKey) {
        process.env.AMPLIFY_BACKEND_URL ||= info.BackendUrl;
        process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ||= info.PublishableKey;
        branchArn ||= info.BranchArn ?? null;
      }
    } catch {
      // Handled below if still missing
    }
  }

  if (
    !process.env.AMPLIFY_BACKEND_URL ||
    !process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY
  ) {
    throw new Error(
      "Missing AMPLIFY_BACKEND_URL or AMPLIFY_BACKEND_PUBLISHABLE_KEY. Start the local stack (`aws amplifygen3 local run`) or deploy `preview` (`aws amplifygen3 deploy`)."
    );
  }

  // Ensure AWS_REGION is set for cloud SigV4 admin teardown if needed
  if (!process.env.AWS_REGION && !process.env.AWS_DEFAULT_REGION) {
    const arnRegionMatch = branchArn?.match(/^arn:aws:amplifygen3:([^:]+):/);
    if (arnRegionMatch?.[1]) {
      process.env.AWS_REGION = arnRegionMatch[1];
    } else {
      try {
        const configuredRegion = execFileSync(
          "aws",
          ["configure", "get", "region"],
          { cwd: PROJECT_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
        ).trim();
        if (configuredRegion) {
          process.env.AWS_REGION = configuredRegion;
        }
      } catch {
        // Optional for local stack
      }
    }
  }

  const parsedUrl = new URL(process.env.AMPLIFY_BACKEND_URL);
  const isLocal =
    parsedUrl.hostname === "localhost" || parsedUrl.hostname === "127.0.0.1";
  const appUrl =
    process.env.VERIFY_APP_URL?.replace(/\/$/, "") ||
    (isLocal
      ? "http://localhost:3000"
      : "https://preview-reaz--samepage.amplify.app");

  return {
    backendUrl: process.env.AMPLIFY_BACKEND_URL,
    isLocal,
    branchArn,
    appUrl,
  };
}

async function fetchWithRetry(url, init = {}, maxRetries = 3) {
  let attempt = 0;
  while (true) {
    const res = await fetch(url, init);
    if (res.status !== 503 || attempt >= maxRetries) {
      return res;
    }
    attempt += 1;
    await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
  }
}

async function deleteEphemeralUser({ email, userId, backendUrl, isLocal, branchArn }) {
  try {
    if (isLocal) {
      execFileSync(
        "aws",
        [
          "amplifygen3",
          "local",
          "backend",
          "user",
          "delete",
          "--email",
          email,
          "--yes",
        ],
        { cwd: PROJECT_ROOT, stdio: ["ignore", "pipe", "pipe"] }
      );
      console.log(`  ✓ Deleted local ephemeral user: ${email}`);
      return;
    }

    const cliArgs = ["amplifygen3", "backend", "user", "delete", "--env", "preview"];
    if (branchArn) {
      cliArgs.push("--branch-arn", branchArn);
    }
    cliArgs.push("--email", email, "--yes");

    execFileSync("aws", cliArgs, {
      cwd: PROJECT_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    console.log(`  ✓ Deleted preview ephemeral user via CLI: ${email}`);
  } catch (cliErr) {
    if (!userId) {
      console.warn(`  ! Could not delete ephemeral user ${email}:`, cliErr.message);
      return;
    }
    const admin = createServerAdmin({ baseUrl: `${backendUrl}/auth` });
    const { error } = await admin.deleteUser({ userId });
    if (error) {
      console.warn(
        `  ! Fallback admin.deleteUser failed for ${email}: ${error.code ?? error.message}`
      );
    } else {
      console.log(`  ✓ Deleted ephemeral user via createServerAdmin: ${email}`);
    }
  }
}

async function main() {
  const { backendUrl, isLocal, branchArn, appUrl } = hydrateBackendEnvironment();
  const ts = `${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;
  // Use a standard non-reserved test domain so cloud auth avoids reserved-domain flags while email verification is off
  const mayaEmail = `rls-maya-${ts}@samepage-rls-verify.org`;
  const leoEmail = `rls-leo-${ts}@samepage-rls-verify.org`;
  const outsiderEmail = `rls-outsider-${ts}@samepage-rls-verify.org`;
  const testPassword = `SpRls!${crypto.randomBytes(9).toString("base64url")}9A`;
  const inviteCode = `RL${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const outsiderInviteCode = `OT${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  const CH9_SENTINEL = `SECRET_CH9_CIPHER_TWIST_${ts}`;
  const CH14_SENTINEL = `SECRET_CH14_BEESWAX_LEDGER_${ts}`;

  console.log("=== SamePage Adversarial PostgreSQL 17 RLS & Isolation Verification ===");
  console.log(`Target Backend : ${backendUrl} (${isLocal ? "local stack" : "cloud preview"})`);
  console.log(`Target App URL : ${appUrl}`);
  console.log(`Ephemeral Maya : ${mayaEmail}`);
  console.log(`Ephemeral Leo  : ${leoEmail}`);
  console.log(`Ephemeral Out  : ${outsiderEmail}\n`);

  // Four isolated SDK clients: Maya, Leo, Outsider (Club 2), and unauthenticated Anon
  const mayaClient = createClientFromEnv();
  const leoClient = createClientFromEnv();
  const outsiderClient = createClientFromEnv();
  const anonClient = createClientFromEnv();

  let mayaUserId = null;
  let leoUserId = null;
  let outsiderUserId = null;
  let clubId = null;
  let outsiderClubId = null;

  try {
    // 1. Sign up & authenticate Maya and Leo on isolated Node clients
    const mayaSignUp = await mayaClient.auth.signUp.email({
      email: mayaEmail,
      password: testPassword,
      name: "Maya Lin (RLS Test)",
    });
    assert.equal(
      mayaSignUp.error,
      null,
      `Maya sign-up failed: ${JSON.stringify(mayaSignUp.error)}`
    );
    mayaUserId = mayaSignUp.data?.user?.id ?? null;
    assert.ok(mayaUserId, "Expected Maya user ID from signUp");
    if (!mayaSignUp.data?.session) {
      const signInRes = await mayaClient.auth.signIn.email({
        email: mayaEmail,
        password: testPassword,
      });
      assert.equal(signInRes.error, null, "Maya sign-in failed");
    }

    const leoSignUp = await leoClient.auth.signUp.email({
      email: leoEmail,
      password: testPassword,
      name: "Leo Vance (RLS Test)",
    });
    assert.equal(
      leoSignUp.error,
      null,
      `Leo sign-up failed: ${JSON.stringify(leoSignUp.error)}`
    );
    leoUserId = leoSignUp.data?.user?.id ?? null;
    assert.ok(leoUserId, "Expected Leo user ID from signUp");
    if (!leoSignUp.data?.session) {
      const signInRes = await leoClient.auth.signIn.email({
        email: leoEmail,
        password: testPassword,
      });
      assert.equal(signInRes.error, null, "Leo sign-in failed");
    }
    console.log("✓ Signed up & authenticated isolated Maya and Leo SDK clients");

    // 2. Maya creates a 20-chapter club, joins at Chapter 14, and posts reactions at Ch. 3, 6, 9, and 14
    const clubInsert = await mayaClient
      .from("clubs")
      .insert({
        invite_code: inviteCode,
        title: "RLS Verification Mystery Club",
        author_or_creator: "SamePage Automated Suite",
        media_type: "BOOK",
        unit_label: "Chapter",
        total_units: 20,
        is_sandbox: false,
      })
      .select()
      .single();
    assert.equal(
      clubInsert.error,
      null,
      `Maya club creation failed: ${JSON.stringify(clubInsert.error)}`
    );
    clubId = clubInsert.data.id;
    assert.ok(clubId, "Expected created club UUID");

    const mayaMembership = await mayaClient
      .from("memberships")
      .insert({
        club_id: clubId,
        display_name: "Maya Lin",
        avatar_color: "#D97706",
        current_progress: 14,
      })
      .select()
      .single();
    assert.equal(
      mayaMembership.error,
      null,
      `Maya membership insert failed: ${JSON.stringify(mayaMembership.error)}`
    );

    const seedReactions = [
      {
        club_id: clubId,
        author_name: "Maya Lin",
        progress_unit: 3,
        kind: "REACTION",
        body: "Chapter 3 foghorn atmosphere is incredible.",
      },
      {
        club_id: clubId,
        author_name: "Maya Lin",
        progress_unit: 6,
        kind: "THEORY",
        body: "Chapter 6 theory: Jonas is winding the brass clock backwards.",
      },
      {
        club_id: clubId,
        author_name: "Maya Lin",
        progress_unit: 9,
        kind: "THEORY",
        body: `Chapter 9 spoiler: ${CH9_SENTINEL}`,
      },
      {
        club_id: clubId,
        author_name: "Maya Lin",
        progress_unit: 14,
        kind: "REACTION",
        body: `Chapter 14 massive reveal: ${CH14_SENTINEL}`,
      },
    ];

    const reactionInsert = await mayaClient
      .from("reactions")
      .insert(seedReactions)
      .select();
    assert.equal(
      reactionInsert.error,
      null,
      `Maya reaction seeding failed: ${JSON.stringify(reactionInsert.error)}`
    );
    assert.equal(reactionInsert.data.length, 4, "Expected 4 seeded reactions for Maya");
    console.log("✓ Maya created 20-chapter club at Ch. 14 and posted reactions at Ch. 3, 6, 9, 14");

    // 3. Leo joins via safe RPC `join_club_by_code` and advances his progress to Chapter 6
    const joinRpc = await leoClient.rpc("join_club_by_code", {
      p_invite_code: inviteCode.toLowerCase(), // also verifies case-insensitive matching
      p_display_name: "Leo Vance",
      p_avatar_color: "#2563EB",
    });
    assert.equal(
      joinRpc.error,
      null,
      `Leo join_club_by_code RPC failed: ${JSON.stringify(joinRpc.error)}`
    );
    assert.equal(joinRpc.data, clubId, "join_club_by_code must return joined club UUID");

    const leoProgress6 = await leoClient
      .from("memberships")
      .update({ current_progress: 6 })
      .eq("club_id", clubId)
      .eq("user_id", leoUserId)
      .select()
      .single();
    assert.equal(
      leoProgress6.error,
      null,
      `Leo progress update to Ch. 6 failed: ${JSON.stringify(leoProgress6.error)}`
    );
    assert.equal(leoProgress6.data.current_progress, 6);
    console.log("✓ Leo joined club via join_club_by_code RPC and set progress to Ch. 6\n");

    // =========================================================================
    // ASSERTION 1: Zero Spoiler Leak on SELECT (spoiler_shield_select)
    // =========================================================================
    const leoFeedAt6 = await leoClient
      .from("reactions")
      .select("*")
      .eq("club_id", clubId)
      .order("progress_unit", { ascending: true });
    assert.equal(
      leoFeedAt6.error,
      null,
      `Leo SELECT at Ch. 6 failed: ${JSON.stringify(leoFeedAt6.error)}`
    );
    const unitsAt6 = leoFeedAt6.data.map((r) => r.progress_unit);
    assert.deepEqual(
      unitsAt6,
      [3, 6],
      `Expected ONLY Chapters [3, 6] for Leo at Ch. 6, received: ${JSON.stringify(unitsAt6)}`
    );
    assert.equal(
      leoFeedAt6.data.filter((r) => r.progress_unit > 6).length,
      0,
      "Zero rows with progress_unit > 6 may ever leave PostgreSQL"
    );
    const serializedWireAt6 = JSON.stringify(leoFeedAt6);
    assert.equal(
      serializedWireAt6.includes(CH9_SENTINEL),
      false,
      "CRITICAL SPOILER LEAK: Ch. 9 sentinel found on wire!"
    );
    assert.equal(
      serializedWireAt6.includes(CH14_SENTINEL),
      false,
      "CRITICAL SPOILER LEAK: Ch. 14 sentinel found on wire!"
    );
    console.log(
      "PASS [Assertion 1/13] Zero Spoiler Leak: Leo at Ch. 6 receives ONLY Ch. [3, 6] (0 future bytes on wire)"
    );

    // =========================================================================
    // ASSERTION 2: Write Gate on INSERT (spoiler_shield_insert)
    // =========================================================================
    const leoFutureInsert = await leoClient
      .from("reactions")
      .insert({
        club_id: clubId,
        author_name: "Leo Vance",
        progress_unit: 10,
        kind: "THEORY",
        body: "Trying to post at Chapter 10 while still at Chapter 6!",
      })
      .select();
    assert.ok(
      leoFutureInsert.error,
      "Expected PostgreSQL RLS refusal when inserting ahead of current_progress"
    );
    assert.equal(
      leoFutureInsert.status,
      409,
      `Expected HTTP 409 for RLS write refusal, got ${leoFutureInsert.status}`
    );
    assert.equal(
      leoFutureInsert.error.code,
      "WRITE_CONFLICT",
      `Expected WRITE_CONFLICT error code, got ${leoFutureInsert.error.code}`
    );
    console.log(
      "PASS [Assertion 2/13] Write Gate: Leo blocked from posting at Ch. 10 while at Ch. 6 (409 WRITE_CONFLICT)"
    );

    // =========================================================================
    // ASSERTION 3: Zero-Leak Vault Counts RPC (get_locked_vault_counts)
    // =========================================================================
    const vaultCountsRes = await leoClient.rpc("get_locked_vault_counts", {
      p_club_id: clubId,
    });
    assert.equal(
      vaultCountsRes.error,
      null,
      `get_locked_vault_counts RPC failed: ${JSON.stringify(vaultCountsRes.error)}`
    );
    const normalizedVaults = vaultCountsRes.data.map((row) => {
      assert.deepEqual(
        Object.keys(row).sort(),
        ["locked_count", "progress_unit"],
        "Vault RPC must NEVER return any text or author columns"
      );
      return {
        progress_unit: Number(row.progress_unit),
        locked_count: Number(row.locked_count),
      };
    });
    assert.deepEqual(normalizedVaults, [
      { progress_unit: 9, locked_count: 1 },
      { progress_unit: 14, locked_count: 1 },
    ]);
    console.log(
      "PASS [Assertion 3/13] Zero-Leak Vault Counts: RPC returned [{9: 1}, {14: 1}] with zero text columns"
    );

    // =========================================================================
    // ASSERTION 4: Unauthenticated Anon Gate
    // =========================================================================
    const anonSelect = await anonClient
      .from("reactions")
      .select("*")
      .eq("club_id", clubId);
    assert.ok(anonSelect.error, "Unauthenticated anon client must be denied");
    assert.ok(
      anonSelect.status === 401 || anonSelect.error.code === "42501",
      `Expected 401 / 42501 for anon query, got status=${anonSelect.status} code=${anonSelect.error?.code}`
    );
    console.log(
      `PASS [Assertion 4/13] Anon Gate: Unauthenticated read rejected (HTTP ${anonSelect.status}, code ${anonSelect.error.code})`
    );

    // =========================================================================
    // ASSERTION 5: Dynamic Time-Capsule Unlock (Ch. 6 -> Ch. 14)
    // =========================================================================
    const leoProgress14 = await leoClient
      .from("memberships")
      .update({ current_progress: 14 })
      .eq("club_id", clubId)
      .eq("user_id", leoUserId)
      .select()
      .single();
    assert.equal(
      leoProgress14.error,
      null,
      `Leo progress update to Ch. 14 failed: ${JSON.stringify(leoProgress14.error)}`
    );

    const leoFeedAt14 = await leoClient
      .from("reactions")
      .select("*")
      .eq("club_id", clubId)
      .order("progress_unit", { ascending: true });
    assert.equal(
      leoFeedAt14.error,
      null,
      `Leo SELECT at Ch. 14 failed: ${JSON.stringify(leoFeedAt14.error)}`
    );
    assert.deepEqual(
      leoFeedAt14.data.map((r) => r.progress_unit),
      [3, 6, 9, 14],
      "Advancing Leo to Ch. 14 must unlock Ch. 9 and Ch. 14 reactions"
    );
    const serializedWireAt14 = JSON.stringify(leoFeedAt14.data);
    assert.equal(
      serializedWireAt14.includes(CH9_SENTINEL),
      true,
      "Expected Ch. 9 reaction body after advancing to Ch. 14"
    );
    assert.equal(
      serializedWireAt14.includes(CH14_SENTINEL),
      true,
      "Expected Ch. 14 reaction body after advancing to Ch. 14"
    );

    const remainingVaultsAt14 = await leoClient.rpc("get_locked_vault_counts", {
      p_club_id: clubId,
    });
    assert.equal(remainingVaultsAt14.error, null);
    assert.deepEqual(
      remainingVaultsAt14.data,
      [],
      "Expected 0 locked vaults once Leo reaches Ch. 14"
    );
    console.log(
      "PASS [Assertion 5/13] Dynamic Time-Capsule Unlock: Advancing Leo to Ch. 14 unlocked Ch. 9 & Ch. 14 in full"
    );

    // =========================================================================
    // ASSERTION 6: Verdict-Only Trigger Enforcement (reactions_verdict_only_update_trg)
    // =========================================================================
    const ch6TheoryId = leoFeedAt6.data.find((r) => r.progress_unit === 6).id;
    const verdictToggle = await leoClient
      .from("reactions")
      .update({ verdict: "AGED_POORLY" })
      .eq("id", ch6TheoryId)
      .select()
      .single();
    assert.equal(
      verdictToggle.error,
      null,
      "Leo should be able to mark unlocked Ch. 6 theory verdict"
    );
    assert.equal(verdictToggle.data.verdict, "AGED_POORLY");

    const bodyTamper = await leoClient
      .from("reactions")
      .update({ body: "Tampered body text!" })
      .eq("id", ch6TheoryId)
      .select();
    assert.ok(
      bodyTamper.error,
      "Expected reactions_verdict_only_update_trg to block altering body"
    );
    assert.ok(
      bodyTamper.error.code === "42501" ||
        bodyTamper.error.code === "FORBIDDEN" ||
        bodyTamper.status === 403,
      `Expected 42501 / 403 for body tamper, got status=${bodyTamper.status} code=${bodyTamper.error.code}`
    );

    const progressTamper = await leoClient
      .from("reactions")
      .update({ progress_unit: 1 })
      .eq("id", ch6TheoryId)
      .select();
    assert.ok(
      progressTamper.error,
      "Expected reactions_verdict_only_update_trg to block altering progress_unit"
    );
    assert.ok(
      progressTamper.error.code === "42501" ||
        progressTamper.error.code === "FORBIDDEN" ||
        progressTamper.status === 403,
      `Expected 42501 / 403 for progress_unit tamper, got status=${progressTamper.status} code=${progressTamper.error.code}`
    );
    console.log(
      `PASS [Assertion 6/13] Verdict-Only Trigger: Verdict toggle succeeded, body & progress_unit tampering rejected (HTTP ${bodyTamper.status}, code ${bodyTamper.error.code})`
    );

    // =========================================================================
    // ASSERTION 7: Cross-Club Read Isolation (3rd User in Separate Club)
    // =========================================================================
    const outsiderSignUp = await outsiderClient.auth.signUp.email({
      email: outsiderEmail,
      password: testPassword,
      name: "Outsider Reader (RLS Test)",
    });
    assert.equal(
      outsiderSignUp.error,
      null,
      `Outsider sign-up failed: ${JSON.stringify(outsiderSignUp.error)}`
    );
    outsiderUserId = outsiderSignUp.data?.user?.id ?? null;
    assert.ok(outsiderUserId, "Expected Outsider user ID from signUp");
    if (!outsiderSignUp.data?.session) {
      const signInRes = await outsiderClient.auth.signIn.email({
        email: outsiderEmail,
        password: testPassword,
      });
      assert.equal(signInRes.error, null, "Outsider sign-in failed");
    }

    const outsiderClubInsert = await outsiderClient
      .from("clubs")
      .insert({
        invite_code: outsiderInviteCode,
        title: "Separate Isolated Club 2",
        author_or_creator: "SamePage Automated Suite",
        media_type: "BOOK",
        unit_label: "Chapter",
        total_units: 20,
        is_sandbox: false,
      })
      .select()
      .single();
    assert.equal(
      outsiderClubInsert.error,
      null,
      `Outsider club creation failed: ${JSON.stringify(outsiderClubInsert.error)}`
    );
    outsiderClubId = outsiderClubInsert.data.id;

    const outsiderMembership = await outsiderClient
      .from("memberships")
      .insert({
        club_id: outsiderClubId,
        display_name: "Outsider Reader",
        avatar_color: "#059669",
        current_progress: 20,
      })
      .select()
      .single();
    assert.equal(
      outsiderMembership.error,
      null,
      `Outsider membership insert failed: ${JSON.stringify(outsiderMembership.error)}`
    );

    const crossClubReactions = await outsiderClient
      .from("reactions")
      .select("*")
      .eq("club_id", clubId);
    assert.equal(
      crossClubReactions.error,
      null,
      `Cross-club reactions SELECT returned unexpected error: ${JSON.stringify(crossClubReactions.error)}`
    );
    assert.equal(
      crossClubReactions.data.length,
      0,
      `CRITICAL ISOLATION LEAK: Outsider received ${crossClubReactions.data.length} rows from Club 1`
    );

    const crossClubVaults = await outsiderClient.rpc("get_locked_vault_counts", {
      p_club_id: clubId,
    });
    assert.equal(
      crossClubVaults.error,
      null,
      `Cross-club get_locked_vault_counts returned unexpected error: ${JSON.stringify(crossClubVaults.error)}`
    );
    assert.equal(
      crossClubVaults.data.length,
      0,
      `CRITICAL ISOLATION LEAK: Outsider received vault counts from Club 1: ${JSON.stringify(crossClubVaults.data)}`
    );
    console.log(
      "PASS [Assertion 7/13] Cross-Club Isolation: 3rd user in Club 2 receives 0 reactions & 0 vault counts from Club 1"
    );

    // =========================================================================
    // ASSERTION 8: Spoofed author_id Insert (spoiler_shield_insert)
    // =========================================================================
    const spoofedAuthorInsert = await leoClient
      .from("reactions")
      .insert({
        club_id: clubId,
        author_id: mayaUserId,
        author_name: "Maya Lin",
        progress_unit: 3,
        kind: "REACTION",
        body: "Attempting to forge a reaction under Maya's author_id!",
      })
      .select();
    assert.ok(
      spoofedAuthorInsert.error,
      "Expected spoiler_shield_insert to reject INSERT with spoofed author_id"
    );
    assert.ok(
      spoofedAuthorInsert.status === 409 ||
        spoofedAuthorInsert.status === 403 ||
        spoofedAuthorInsert.error.code === "WRITE_CONFLICT" ||
        spoofedAuthorInsert.error.code === "42501",
      `Expected 409/403 for spoofed author_id, got status=${spoofedAuthorInsert.status} code=${spoofedAuthorInsert.error.code}`
    );
    console.log(
      `PASS [Assertion 8/13] Spoofed Author Guard: Leo blocked from inserting with Maya's author_id (HTTP ${spoofedAuthorInsert.status}, code ${spoofedAuthorInsert.error.code})`
    );

    // =========================================================================
    // ASSERTION 9: Non-Sandbox Actor Guard (HTTP 403 on real club)
    // =========================================================================
    const uncookieGuardRes = await fetchWithRetry(
      `${appUrl}/api/clubs/${inviteCode}/feed?sandboxActor=maya`
    );
    assert.equal(
      uncookieGuardRes.status,
      403,
      `Expected HTTP 403 for sandboxActor without cookie on real club, got ${uncookieGuardRes.status}`
    );

    // Also acquire a valid sandbox cookie and verify sandboxActor is STILL rejected on realClubCode
    const sandboxSessionRes = await fetchWithRetry(
      `${appUrl}/api/sandbox/session`
    );
    assert.equal(
      sandboxSessionRes.status,
      200,
      `Expected HTTP 200 from /api/sandbox/session, got ${sandboxSessionRes.status}`
    );
    const setCookieHeader = sandboxSessionRes.headers.get("set-cookie") ?? "";
    const cookieMatch = setCookieHeader.match(/samepage_sandbox_club=[^;]+/);
    assert.ok(
      cookieMatch,
      "Expected samepage_sandbox_club cookie from /api/sandbox/session"
    );

    const withCookieGuardRes = await fetchWithRetry(
      `${appUrl}/api/clubs/${inviteCode}/feed?sandboxActor=maya`,
      {
        headers: {
          Cookie: cookieMatch[0],
        },
      }
    );
    assert.equal(
      withCookieGuardRes.status,
      403,
      `Expected HTTP 403 for sandboxActor=maya on real club even with valid sandbox cookie, got ${withCookieGuardRes.status}`
    );
    console.log(
      "PASS [Assertion 9/13] Non-Sandbox Actor Guard: /api/clubs/[realCode]/feed?sandboxActor=maya returned HTTP 403 (with & without sandbox cookie)"
    );

    // =========================================================================
    // ASSERTION 10: Proof-of-Read Gate Blocks Direct Progress Bypass & Leaks 0 Answer Bytes
    // =========================================================================
    const mayaAdvance18 = await mayaClient
      .from("memberships")
      .update({ current_progress: 18 })
      .eq("club_id", clubId)
      .eq("user_id", mayaUserId)
      .select()
      .single();
    assert.equal(
      mayaAdvance18.error,
      null,
      `Maya advance to Ch. 18 failed: ${JSON.stringify(mayaAdvance18.error)}`
    );

    const CH17_SECRET_ANSWER = `brasskey${ts.slice(-4)}`;
    const seal15 = await mayaClient.rpc("upsert_chapter_checkpoint", {
      p_club_id: clubId,
      p_progress_unit: 15,
      p_question: "What projected onto the conservatory at high tide?",
      p_answers: ["prism cipher", "cipher"],
      p_hint: "Two words",
    });
    assert.equal(
      seal15.error,
      null,
      `Maya sealing Ch. 15 failed: ${JSON.stringify(seal15.error)}`
    );

    const seal17 = await mayaClient.rpc("upsert_chapter_checkpoint", {
      p_club_id: clubId,
      p_progress_unit: 17,
      p_question: "What unlocked the submerged boathouse under the reef?",
      p_answers: [CH17_SECRET_ANSWER, "brass key"],
      p_hint: "Hidden in beeswax",
    });
    assert.equal(
      seal17.error,
      null,
      `Maya sealing Ch. 17 failed: ${JSON.stringify(seal17.error)}`
    );

    // Leo inspects chapter_checkpoints: must contain prompts ONLY (0 bytes of answer or hash)
    const leoCheckpointsView = await leoClient
      .from("chapter_checkpoints")
      .select("*")
      .eq("club_id", clubId)
      .order("progress_unit", { ascending: true });
    assert.equal(leoCheckpointsView.error, null);
    assert.equal(leoCheckpointsView.data.length, 2);
    const checkpointsWire = JSON.stringify(leoCheckpointsView.data);
    assert.equal(
      checkpointsWire.includes(CH17_SECRET_ANSWER),
      false,
      "CRITICAL ANSWER LEAK: Checkpoint secret answer found on wire!"
    );
    assert.equal(
      checkpointsWire.includes("answer_hashes"),
      false,
      "CRITICAL HASH LEAK: answer_hashes column exposed on public.chapter_checkpoints!"
    );

    // Leo attempts to forge a checkpoint_passes row directly via PostgREST INSERT
    const forgedPass = await leoClient
      .from("checkpoint_passes")
      .insert({
        club_id: clubId,
        user_id: leoUserId,
        progress_unit: 17,
        pass_mode: "VERIFIED",
      })
      .select();
    assert.ok(
      forgedPass.error,
      "Expected direct INSERT on checkpoint_passes to be denied (read-only table for authenticated)"
    );

    // Leo attempts to cheat by directly PATCHing memberships.current_progress to 17 (and overshooting to 18)
    const leoDirectBypass17 = await leoClient
      .from("memberships")
      .update({ current_progress: 17 })
      .eq("club_id", clubId)
      .eq("user_id", leoUserId)
      .select();
    assert.ok(
      leoDirectBypass17.error,
      "Expected memberships_checkpoint_gate_trg to reject direct jump to sealed Ch. 17"
    );

    const leoOvershootBypass18 = await leoClient
      .from("memberships")
      .update({ current_progress: 18 })
      .eq("club_id", clubId)
      .eq("user_id", leoUserId)
      .select();
    assert.ok(
      leoOvershootBypass18.error,
      "Expected memberships_checkpoint_gate_trg to reject overshooting sealed Ch. 17 to Ch. 18"
    );
    console.log(
      "PASS [Assertion 10/13] Proof-of-Read Gate: 0 answer bytes on wire, forged pass denied, direct slider/overshoot bypass blocked by trigger"
    );

    // =========================================================================
    // ASSERTION 11: Target-Only Forgiving Short-Answer Verification
    // =========================================================================
    const wrongAttempt = await leoClient.rpc("resolve_chapter_checkpoint", {
      p_club_id: clubId,
      p_checkpoint_unit: 17,
      p_target_progress: 17,
      p_answer: "completely wrong guess",
      p_break_seal: false,
    });
    assert.equal(wrongAttempt.error, null);
    assert.equal(wrongAttempt.data?.passed, false);
    assert.equal(wrongAttempt.data?.reason, "WRONG_ANSWER");

    // Leo answers ONLY Ch. 17 (skipping Ch. 15's quiz under Target-Only mode) with article + punctuation + uppercase
    const rightAttempt = await leoClient.rpc("resolve_chapter_checkpoint", {
      p_club_id: clubId,
      p_checkpoint_unit: 17,
      p_target_progress: 17,
      p_answer: "  The Brass Key!! ",
      p_break_seal: false,
    });
    assert.equal(
      rightAttempt.error,
      null,
      `resolve_chapter_checkpoint failed: ${JSON.stringify(rightAttempt.error)}`
    );
    assert.equal(rightAttempt.data?.passed, true);
    assert.equal(rightAttempt.data?.passMode, "VERIFIED");
    assert.equal(rightAttempt.data?.currentProgress, 17);
    console.log(
      "PASS [Assertion 11/13] Target-Only Checkpoint Unlock: Normalized 'The Brass Key!!' -> 'brass key' verified Ch. 17 & skipped Ch. 15 quiz"
    );

    // =========================================================================
    // ASSERTION 12: Break-Seal Accountability Ledger & Anti-Wash Immutability
    // =========================================================================
    const seal18 = await mayaClient.rpc("upsert_chapter_checkpoint", {
      p_club_id: clubId,
      p_progress_unit: 18,
      p_question: "Which year was forged in the tide ledger?",
      p_answers: ["1928"],
      p_hint: "Four-digit year",
    });
    assert.equal(seal18.error, null);

    const breakSealRes = await leoClient.rpc("resolve_chapter_checkpoint", {
      p_club_id: clubId,
      p_checkpoint_unit: 18,
      p_target_progress: 18,
      p_answer: "",
      p_break_seal: true,
    });
    assert.equal(breakSealRes.error, null);
    assert.equal(breakSealRes.data?.passed, true);
    assert.equal(breakSealRes.data?.passMode, "BROKEN_SEAL");
    assert.equal(breakSealRes.data?.currentProgress, 18);

    // Leo attempts to wash away BROKEN_SEAL after peeking by submitting the real answer "1928"
    const washAttempt = await leoClient.rpc("resolve_chapter_checkpoint", {
      p_club_id: clubId,
      p_checkpoint_unit: 18,
      p_target_progress: 18,
      p_answer: "1928",
      p_break_seal: false,
    });
    assert.equal(washAttempt.error, null);
    assert.equal(
      washAttempt.data?.passMode,
      "BROKEN_SEAL",
      "BROKEN_SEAL badge must remain immutable once a reader peeks"
    );

    // Maya sees Leo's BROKEN_SEAL on Ch. 18 and VERIFIED on Ch. 17
    const mayaRosterPasses = await mayaClient
      .from("checkpoint_passes")
      .select("user_id, progress_unit, pass_mode")
      .eq("club_id", clubId)
      .eq("user_id", leoUserId)
      .order("progress_unit", { ascending: true });
    assert.equal(mayaRosterPasses.error, null);
    assert.deepEqual(mayaRosterPasses.data, [
      { user_id: leoUserId, progress_unit: 17, pass_mode: "VERIFIED" },
      { user_id: leoUserId, progress_unit: 18, pass_mode: "BROKEN_SEAL" },
    ]);
    console.log(
      "PASS [Assertion 12/13] Break-Seal Accountability: 'BROKEN_SEAL' recorded on roster & immune to post-peek answer washing"
    );

    // =========================================================================
    // ASSERTION 13: Direct Membership Insert Bypass Blocked (Invite-Code Guard)
    // =========================================================================
    const directJoinBypass = await outsiderClient
      .from("memberships")
      .insert({
        club_id: clubId,
        display_name: "Sneaky Outsider",
        avatar_color: "#B91C1C",
        current_progress: 14,
      })
      .select();
    assert.ok(
      directJoinBypass.error,
      "Expected memberships_insert_self RLS to block non-creator direct INSERT by club UUID"
    );
    console.log(
      `PASS [Assertion 13/13] Direct-Join Guard: Non-creator outsider blocked from inserting directly into memberships by club UUID (HTTP ${directJoinBypass.status}, code ${directJoinBypass.error.code})\n`
    );

    console.log("ALL 13 POSTGRESQL 17 RLS, CHECKPOINT & ISOLATION ASSERTIONS PASSED");
  } finally {
    console.log("\nTeardown: Cleaning up ephemeral club rows and test users...");
    if (outsiderClubId) {
      const delOutsiderClub = await outsiderClient
        .from("clubs")
        .delete()
        .eq("id", outsiderClubId)
        .select();
      if (delOutsiderClub.error) {
        console.warn(`  ! Failed to delete outsider club ${outsiderClubId}:`, delOutsiderClub.error);
      } else {
        console.log(`  ✓ Deleted outsider club ${outsiderClubId}`);
      }
    }
    if (clubId) {
      const delClub = await mayaClient
        .from("clubs")
        .delete()
        .eq("id", clubId)
        .select();
      if (delClub.error) {
        console.warn(`  ! Failed to delete test club ${clubId}:`, delClub.error);
      } else {
        console.log(`  ✓ Deleted test club ${clubId} (cascaded memberships & reactions)`);
      }
    }

    if (outsiderUserId) {
      await deleteEphemeralUser({
        email: outsiderEmail,
        userId: outsiderUserId,
        backendUrl,
        isLocal,
        branchArn,
      });
    }
    if (mayaUserId) {
      await deleteEphemeralUser({
        email: mayaEmail,
        userId: mayaUserId,
        backendUrl,
        isLocal,
        branchArn,
      });
    }
    if (leoUserId) {
      await deleteEphemeralUser({
        email: leoEmail,
        userId: leoUserId,
        backendUrl,
        isLocal,
        branchArn,
      });
    }
  }
}

main().catch((err) => {
  console.error("\nRLS VERIFICATION FAILED:", err);
  process.exit(1);
});
