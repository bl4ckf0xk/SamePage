#!/usr/bin/env node
/**
 * SamePage — Automated Two-User Data API PostgreSQL 17 RLS Verification Suite
 *
 * Proves that Spoiler-Shield Row-Level Security physically withholds future chapter
 * reactions at the database layer via Amplify Gen 3's PostgREST Data API
 * (`@aws-amplifygen3/backend-client-js`) — NEVER via `db query` (which runs as
 * `amplify_admin` with BYPASSRLS).
 *
 * Supports both:
 *   1. Local offline stack (`amplify.local.json` -> `local.endpoint` + `hpk_v1.local`)
 *   2. Cloud deployed `preview` environment (`.env.local`, env vars, or `aws amplifygen3 backend info`)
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

  return {
    backendUrl: process.env.AMPLIFY_BACKEND_URL,
    isLocal,
    branchArn,
  };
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
  const { backendUrl, isLocal, branchArn } = hydrateBackendEnvironment();
  const ts = `${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;
  // Use a standard non-reserved test domain so cloud auth avoids reserved-domain flags while email verification is off
  const mayaEmail = `rls-maya-${ts}@samepage-rls-verify.org`;
  const leoEmail = `rls-leo-${ts}@samepage-rls-verify.org`;
  const testPassword = `SpRls!${crypto.randomBytes(9).toString("base64url")}9A`;
  const inviteCode = `RL${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  const CH9_SENTINEL = `SECRET_CH9_CIPHER_TWIST_${ts}`;
  const CH14_SENTINEL = `SECRET_CH14_BEESWAX_LEDGER_${ts}`;

  console.log("=== SamePage PostgreSQL 17 RLS Data API Leak Verification ===");
  console.log(`Target Backend : ${backendUrl} (${isLocal ? "local stack" : "cloud preview"})`);
  console.log(`Ephemeral Maya : ${mayaEmail}`);
  console.log(`Ephemeral Leo  : ${leoEmail}\n`);

  // Three isolated SDK clients: Maya, Leo, and unauthenticated Anon
  const mayaClient = createClientFromEnv();
  const leoClient = createClientFromEnv();
  const anonClient = createClientFromEnv();

  let mayaUserId = null;
  let leoUserId = null;
  let clubId = null;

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
      "PASS [Assertion 1/5] Zero Spoiler Leak: Leo at Ch. 6 receives ONLY Ch. [3, 6] (0 future bytes on wire)"
    );

    // =========================================================================
    // ASSERTION 2: Write Gate on INSERT + Body Immutability Guard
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

    // Also verify Leo can toggle verdict on unlocked Ch. 6 theory, but CANNOT tamper with Maya's body text
    const ch6TheoryId = leoFeedAt6.data.find((r) => r.progress_unit === 6).id;
    const verdictToggle = await leoClient
      .from("reactions")
      .update({ verdict: "AGED_POORLY" })
      .eq("id", ch6TheoryId)
      .select()
      .single();
    assert.equal(verdictToggle.error, null, "Leo should be able to mark unlocked Ch. 6 theory verdict");
    assert.equal(verdictToggle.data.verdict, "AGED_POORLY");

    const bodyTamper = await leoClient
      .from("reactions")
      .update({ body: "Tampered body text!" })
      .eq("id", ch6TheoryId)
      .select();
    assert.ok(
      bodyTamper.error,
      "Expected column-immutability trigger to block altering another member's reaction body"
    );
    console.log(
      "PASS [Assertion 2/5] Write Gate: Leo blocked from posting at Ch. 10 while at Ch. 6 (409 WRITE_CONFLICT) & body tampering refused"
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
      "PASS [Assertion 3/5] Zero-Leak Vault Counts: RPC returned [{9: 1}, {14: 1}] with zero text columns"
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
      `PASS [Assertion 4/5] Anon Gate: Unauthenticated read rejected (HTTP ${anonSelect.status}, code ${anonSelect.error.code})`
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
      "PASS [Assertion 5/5] Dynamic Time-Capsule Unlock: Advancing Leo to Ch. 14 unlocked Ch. 9 & Ch. 14 in full!\n"
    );

    console.log("ALL 5 POSTGRESQL 17 RLS ASSERTIONS PASSED");
  } finally {
    console.log("\nTeardown: Cleaning up ephemeral club row and test users...");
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
