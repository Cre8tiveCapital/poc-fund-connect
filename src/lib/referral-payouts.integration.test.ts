// Row 70: monthly referral payout safety.
// The unit tests always run. The integration cases move money in Stripe TEST mode against a
// disposable database and only run with RUN_PAYOUT_INTEGRATION=1 plus PAYOUT_TEST_DESTINATION
// (a payable test connected account). They refuse to start with a live key.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import type { Database } from "@/integrations/supabase/types";
import {
  findStripeTransfersForBatch,
  overviewEarningsQuery,
  payoutBatchKey,
  processPayoutBatch,
  retryReferralPayoutError,
  runReferralPayouts,
  secretsMatch,
  stripeModeFromKey,
  type PayoutDeps,
} from "./referral-payouts.server";

// Run: bun test src/lib/referral-payouts.integration.test.ts
function expect(actual: any) {
  return {
    toBe: (x: unknown) => assert.strictEqual(actual, x),
    toBeNull: () => assert.strictEqual(actual, null),
    toBeTruthy: () => assert.ok(actual),
    toHaveLength: (n: number) => assert.strictEqual(actual.length, n),
    toMatchObject: (o: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(o)) assert.deepStrictEqual(actual[k], v, `field ${k}`);
    },
  };
}

describe("payout guards", () => {
  it("treats only test keys as test mode", () => {
    expect(stripeModeFromKey("sk_test_abc")).toBe("test");
    expect(stripeModeFromKey("rk_test_abc")).toBe("test");
    expect(stripeModeFromKey("sk_live_abc")).toBe("live");
    expect(stripeModeFromKey("rk_live_abc")).toBe("live");
    expect(stripeModeFromKey("")).toBe("live");
  });
  it("names a batch the same way everywhere", () => {
    expect(payoutBatchKey("abc")).toBe("referral-payout-abc");
  });
  it("accepts only the exact scheduler secret", { timeout: T }, async () => {
    expect(await secretsMatch("s3cret", "s3cret")).toBe(true);
    expect(await secretsMatch("s3cre", "s3cret")).toBe(false);
    expect(await secretsMatch("", "s3cret")).toBe(false);
    expect(await secretsMatch(null, "s3cret")).toBe(false);
  });
});

const env = process.env;
const enabled = env["RUN_PAYOUT_INTEGRATION"] === "1";
const T = 180_000;

describe("monthly referral payout (Stripe test mode)", { skip: !enabled }, () => {
  let db: SupabaseClient<Database>;
  let stripe: Stripe;
  let deps: PayoutDeps;
  let live: PayoutDeps;
  const dest = env["PAYOUT_TEST_DESTINATION"] ?? "";
  const users: string[] = [];
  const report: string[] = [];

  async function makeUser(tag: string, stripeAccount: string | null) {
    const { data, error } = await db.auth.admin.createUser({
      email: `payout-${tag}-${Date.now()}@example.com`,
      email_confirm: true,
      user_metadata: { name: `Payout ${tag}` },
    });
    if (error || !data.user) throw new Error(error?.message ?? "no user");
    const id = data.user.id;
    users.push(id);
    if (stripeAccount) {
      const { error: e } = await db.from("profiles").update({ stripe_account_id: stripeAccount }).eq("user_id", id);
      if (e) throw new Error(e.message);
    }
    return id;
  }

  async function addEarnings(userId: string, cents: number, count = 1, isTest = false) {
    const rows = Array.from({ length: count }, () => ({
      referrer_user_id: userId,
      tip_amount: cents / 10,
      donation_amount: cents,
      earning_percentage: 0.1,
      earning_amount: cents / 100,
      tier: 1,
      is_test: isTest,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await db.from("referral_earnings").insert(rows.slice(i, i + 500));
      if (error) throw new Error(error.message);
    }
  }

  async function state(userId: string) {
    const count = async (f: (q: any) => any) => {
      const { count: c, error } = await f(
        db.from("referral_earnings").select("id", { count: "exact", head: true }).eq("referrer_user_id", userId),
      );
      if (error) throw new Error(error.message);
      return c ?? 0;
    };
    const { data: batches } = await db
      .from("referral_payout_batches").select("*").eq("referrer_user_id", userId).order("created_at");
    const { data: errors } = await db.from("payout_errors").select("*").eq("user_id", userId).order("created_at");
    let transfers = 0;
    const transferIds: string[] = [];
    for (const b of batches ?? []) {
      const found = await findStripeTransfersForBatch(stripe, b.id);
      transfers += found.length;
      transferIds.push(...found.map((t) => t.id));
    }
    const { data: ids } = await db
      .from("referral_earnings").select("stripe_transfer_id").eq("referrer_user_id", userId).eq("paid_out", true).limit(1);
    return {
      total: await count((q) => q),
      paid: await count((q) => q.eq("paid_out", true)),
      claimedUnpaid: await count((q) => q.eq("paid_out", false).not("payout_batch_id", "is", null)),
      untouched: await count((q) => q.eq("paid_out", false).is("payout_batch_id", null)),
      batches: batches ?? [],
      errors: errors ?? [],
      transfers,
      transferIds,
      rowTransferId: ids?.[0]?.stripe_transfer_id ?? null,
    };
  }

  before(async () => {
    const key = env["STRIPE_SECRET_KEY"] ?? "";
    if (stripeModeFromKey(key) !== "test") throw new Error("Refusing to run: Stripe key is not a test key");
    if (!dest) throw new Error("PAYOUT_TEST_DESTINATION is required");
    db = createClient<Database>(env["SUPABASE_URL"]!, env["SUPABASE_SERVICE_ROLE_KEY"]!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    stripe = new Stripe(key);
    deps = { db, stripe, mode: "test" };
    live = { db, stripe, mode: "live" }; // simulated live key: same test client, live-mode rules
    const { count } = await db.from("referral_earnings").select("id", { count: "exact", head: true });
    if ((count ?? 0) > 0) throw new Error("Refusing to run: this database already holds referral earnings");
  });

  after(async () => {
    if (!db) return;
    for (const u of users) {
      await db.from("referral_earnings").delete().eq("referrer_user_id", u);
      await db.from("referral_payout_batches").delete().eq("referrer_user_id", u);
      await db.from("payout_errors").delete().eq("user_id", u);
      await db.auth.admin.deleteUser(u);
    }
    console.log("\n=== ROW 70 REPORT ===\n" + report.join("\n"));
  });

  it("1+2+3: pays $12.00 once, leaves $6.00 alone, and a second run sends nothing", { timeout: T }, async () => {
    const a = await makeUser("twelve", dest);
    const b = await makeUser("six", dest);
    await addEarnings(a, 700);
    await addEarnings(a, 500);
    await addEarnings(b, 600);

    const r1 = await runReferralPayouts(deps);
    const sa = await state(a);
    const sb = await state(b);
    expect(r1.processed).toBe(1);
    expect(r1.transferredCents).toBe(1200);
    expect(sa.paid).toBe(2);
    expect(sa.transfers).toBe(1);
    expect(sa.batches[0]!.amount_cents).toBe(1200);
    expect(sa.rowTransferId).toBe(sa.transferIds[0]);
    const t = await stripe.transfers.retrieve(sa.transferIds[0]!);
    expect(t.amount).toBe(1200);
    report.push(`1. $12.00 unpaid -> one transfer ${t.id} for ${t.amount} cents; 2 rows marked paid with that id`);

    expect(sb).toMatchObject({ total: 1, paid: 0, claimedUnpaid: 0, untouched: 1, transfers: 0 });
    expect(sb.batches).toHaveLength(0);
    report.push("2. $6.00 unpaid -> no batch, no transfer, row untouched");

    const r2 = await runReferralPayouts(deps);
    expect(r2.processed).toBe(0);
    expect(r2.transferredCents).toBe(0);
    expect((await state(a)).transfers).toBe(1);
    report.push("3. second run -> processed 0, still exactly one transfer");
  });

  it("4: two runs at the same moment make exactly one transfer per referrer", { timeout: T }, async () => {
    const ids = [await makeUser("race1", dest), await makeUser("race2", dest), await makeUser("race3", dest)];
    for (const u of ids) await addEarnings(u, 400, 3);
    const [x, y] = await Promise.all([runReferralPayouts(deps), runReferralPayouts({ ...deps })]);
    expect(x.processed + y.processed).toBe(3);
    expect(x.transferredCents + y.transferredCents).toBe(3600);
    for (const u of ids) {
      const s = await state(u);
      expect(s.batches).toHaveLength(1);
      expect(s.transfers).toBe(1);
      expect(s.paid).toBe(3);
    }
    report.push(`4. two simultaneous runs over 3 referrers -> run A paid ${x.processed}, run B paid ${y.processed}; one batch and one transfer each`);
  });

  it("5: a failed mark-paid after a successful transfer is reconciled, not paid again", { timeout: T }, async () => {
    const u = await makeUser("markfail", dest);
    await addEarnings(u, 1500);
    const r1 = await runReferralPayouts({
      ...deps,
      hooks: { beforeMarkPaid: () => { throw new Error("simulated database outage"); } },
    });
    const s1 = await state(u);
    expect(r1.stuck).toBe(1);
    expect(s1).toMatchObject({ paid: 0, claimedUnpaid: 1, transfers: 1 });
    expect(s1.errors.at(-1)!.stripe_error_code).toBe("mark_paid_failed");

    const r2 = await runReferralPayouts(deps);
    const s2 = await state(u);
    expect(r2.reconciled).toBe(1);
    expect(r2.transferredCents).toBe(0);
    expect(s2).toMatchObject({ paid: 1, claimedUnpaid: 0, transfers: 1 });
    expect(s2.rowTransferId).toBe(s1.transferIds[0]);
    expect(s2.errors.every((e) => e.resolved)).toBe(true);
    report.push(`5. mark-paid forced to fail -> rows stayed claimed; next run found ${s1.transferIds[0]} in Stripe and marked paid; still one transfer`);
  });

  it("5b: a crash right after claiming is finished by the next run with one transfer", { timeout: T }, async () => {
    const u = await makeUser("crash", dest);
    await addEarnings(u, 1100);
    const { data: n } = await db.rpc("claim_referral_payout_batches", { _include_test: true });
    expect(n).toBe(1);
    expect(await state(u)).toMatchObject({ claimedUnpaid: 1, transfers: 0 });
    await runReferralPayouts(deps);
    await runReferralPayouts(deps);
    expect(await state(u)).toMatchObject({ paid: 1, transfers: 1 });
    report.push("5b. claimed-then-crashed batch -> rows stayed claimed, next run sent one transfer, run after sent none");
  });

  it("6: a referrer with no Stripe account is skipped and logged, rows untouched", { timeout: T }, async () => {
    const u = await makeUser("nostripe", null);
    await addEarnings(u, 2000);
    const r = await runReferralPayouts(deps);
    await runReferralPayouts(deps);
    const s = await state(u);
    expect(r.skippedNoStripe).toBe(1);
    expect(s).toMatchObject({ paid: 0, claimedUnpaid: 0, untouched: 1, transfers: 0 });
    expect(s.batches).toHaveLength(0);
    expect(s.errors).toHaveLength(1);
    expect(s.errors[0]).toMatchObject({ kind: "referral_payout_skipped", stripe_error_code: "no_stripe_account", amount: 20 });
    report.push("6. no Stripe account -> skipped, one log entry (no_stripe_account, $20.00), row untouched");
    await db.from("referral_earnings").delete().eq("referrer_user_id", u);
  });

  it("7+8: one failing transfer does not stop the others; retry after rows were paid sends nothing", { timeout: T }, async () => {
    const bad = await makeUser("bad", "acct_1NoSuchAccountXYZ");
    const good = await makeUser("good", dest);
    await addEarnings(bad, 1300);
    await addEarnings(good, 1400);
    const r = await runReferralPayouts(deps);
    const sBad = await state(bad);
    const sGood = await state(good);
    expect(r.failed).toBe(1);
    expect(r.processed).toBe(1);
    expect(sGood).toMatchObject({ paid: 1, transfers: 1 });
    expect(sBad).toMatchObject({ paid: 0, claimedUnpaid: 0, untouched: 1, transfers: 0 });
    expect(sBad.batches[0]!.status).toBe("released");
    const err = sBad.errors[0]!;
    expect(err.stripe_error_code).toBeTruthy();
    expect(err.amount).toBe(13);
    expect(err.payout_batch_id).toBe(sBad.batches[0]!.id);
    report.push(`7. bad destination -> error logged with stripe_error_code "${err.stripe_error_code}", $13.00, rows released after Stripe confirmed no transfer; other referrer paid`);

    await db.from("profiles").update({ stripe_account_id: dest }).eq("user_id", bad);
    const r2 = await runReferralPayouts(deps);
    expect(r2.processed).toBe(1);
    const retry = await retryReferralPayoutError(deps, err.id);
    const after = await state(bad);
    expect(retry.outcome).toBe("no_longer_unpaid");
    expect(retry.transfer_id).toBeNull();
    expect(after).toMatchObject({ paid: 1, transfers: 1 });
    expect(after.batches).toHaveLength(2);
    expect(after.errors.find((e) => e.id === err.id)!.resolved).toBe(true);
    report.push(`8. retry on an error whose rows were since paid -> "${retry.message}"; still one transfer`);
  });

  it("8b: retry while rows are still unpaid reuses the batch id and sends once", { timeout: T }, async () => {
    const u = await makeUser("retry", "acct_1NoSuchAccountXYZ");
    await addEarnings(u, 1600);
    await runReferralPayouts(deps);
    const s0 = await state(u);
    const err = s0.errors[0]!;
    await db.from("profiles").update({ stripe_account_id: dest }).eq("user_id", u);
    const first = await retryReferralPayoutError(deps, err.id);
    expect(first.outcome).toBe("paid");
    await assert.rejects(retryReferralPayoutError(deps, err.id), /Already resolved/);
    const s = await state(u);
    expect(s.batches).toHaveLength(1);
    expect(s.batches[0]!.id).toBe(err.payout_batch_id);
    expect(s).toMatchObject({ paid: 1, transfers: 1 });
    const t = await stripe.transfers.retrieve(first.transfer_id!);
    expect(t.transfer_group).toBe(payoutBatchKey(err.payout_batch_id!));
    expect(t.metadata["payout_batch_id"]).toBe(err.payout_batch_id);
    report.push(`8b. retry while still unpaid -> same batch ${err.payout_batch_id}, one transfer ${t.id}; second retry refused`);
  });

  it("9: test earnings are refused under a live key, paid in test mode, and left out of overview totals", { timeout: T }, async () => {
    const u = await makeUser("testrows", dest);
    await addEarnings(u, 1200, 1, true);

    const { data: overview } = await overviewEarningsQuery(db).eq("referrer_user_id", u);
    expect(overview).toHaveLength(0);

    const rLive = await runReferralPayouts(live);
    expect(rLive.processed).toBe(0);
    expect(await state(u)).toMatchObject({ untouched: 1, transfers: 0 });

    await db.rpc("claim_referral_payout_batches", { _include_test: true });
    const claimed = await state(u);
    const direct = await processPayoutBatch(live, claimed.batches[0]!.id);
    const rLive2 = await runReferralPayouts(live);
    expect(direct.outcome).toBe("refused_test_rows");
    expect(rLive2.refusedTestBatches).toBe(1);
    expect(await state(u)).toMatchObject({ paid: 0, transfers: 0 });

    const rTest = await runReferralPayouts(deps);
    expect(rTest.processed).toBe(1);
    expect(await state(u)).toMatchObject({ paid: 1, transfers: 1 });
    const { data: overviewAfter } = await overviewEarningsQuery(db).eq("referrer_user_id", u);
    expect(overviewAfter).toHaveLength(0);
    report.push("9. test earnings -> not claimed under simulated live key; an already-claimed test batch refused under live; paid in test mode; absent from overview totals before and after");
  });

  it("10: more than 1,000 unpaid rows are totalled correctly", { timeout: T }, async () => {
    const a = await makeUser("many1", dest);
    const b = await makeUser("many2", dest);
    await addEarnings(a, 1, 1200);
    await addEarnings(b, 2, 1500);
    const r = await runReferralPayouts(deps);
    const sa = await state(a);
    const sb = await state(b);
    expect(r.processed).toBe(2);
    expect(r.transferredCents).toBe(1200 + 3000);
    expect(sa.batches[0]).toMatchObject({ amount_cents: 1200, row_count: 1200 });
    expect(sb.batches[0]).toMatchObject({ amount_cents: 3000, row_count: 1500 });
    expect(sa).toMatchObject({ paid: 1200, transfers: 1 });
    expect(sb).toMatchObject({ paid: 1500, transfers: 1 });
    expect((await stripe.transfers.retrieve(sa.transferIds[0]!)).amount).toBe(1200);
    expect((await stripe.transfers.retrieve(sb.transferIds[0]!)).amount).toBe(3000);
    report.push("10. 1,200 rows x $0.01 -> one $12.00 transfer; 1,500 rows x $0.02 -> one $30.00 transfer; every row marked paid");
  });
});
