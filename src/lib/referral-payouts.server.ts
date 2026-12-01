// Monthly referral payouts: the ONE code path used by the scheduled route, the admin
// "Run Monthly Payouts" button, the test-suite "Process payouts" button and "Retry".
//
// Safety rules (do not relax without re-running src/lib/referral-payouts.integration.test.ts):
// - Rows are claimed atomically in the database, only for referrers at or over $10.00.
// - The batch id is the Stripe idempotency key, transfer_group and metadata on every transfer.
// - Stripe idempotency keys expire after 24 hours, so Stripe is ALWAYS asked for an existing
//   transfer for the batch before anything is sent or released.
// - Claimed rows are never released on a timer; only after Stripe confirms no transfer exists.
// - All money is integer cents; the transfer must equal the sum of the claimed rows.
// - Test earnings are payable only with a Stripe test-mode key.
import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export const PAYOUT_THRESHOLD_CENTS = 1000;
const LEASE_SECONDS = 900;
const PAGE = 500;

export type StripeMode = "test" | "live";
type Batch = Database["public"]["Tables"]["referral_payout_batches"]["Row"];

export type PayoutDeps = {
  db: SupabaseClient<Database>;
  stripe: Stripe;
  mode: StripeMode;
  sendEmail?: (opts: { to: string; subject: string; html: string }) => Promise<unknown>;
  /** Test-only fault injection. Never set outside tests. */
  hooks?: { beforeMarkPaid?: (batch: Batch) => Promise<void> | void };
};

export type BatchOutcome =
  | { outcome: "paid"; transferId: string; reconciled: boolean }
  | { outcome: "paid_unrecorded"; transferId: string }
  | { outcome: "failed_released"; code: string | null; message: string }
  | { outcome: "stuck"; code: string | null; message: string }
  | { outcome: "needs_review"; message: string }
  | { outcome: "refused_test_rows" }
  | { outcome: "busy" };

export type PayoutRunResult = {
  processed: number;
  skippedNoStripe: number;
  failed: number;
  reconciled: number;
  stuck: number;
  refusedTestBatches: number;
  transferredCents: number;
};

/** Anything that is not clearly a test key is treated as live, so test rows stay unpaid. */
export function stripeModeFromKey(key: string): StripeMode {
  return /^(sk|rk)_test_/.test(key) ? "test" : "live";
}

/** One name for the batch everywhere in Stripe: idempotency key, transfer_group, metadata. */
export function payoutBatchKey(batchId: string): string {
  return `referral-payout-${batchId}`;
}

function idempotencyKeyFor(batch: Batch): string {
  // `attempt` only increases after Stripe returned a definite error AND confirmed no transfer
  // exists for this batch. Stripe replays a stored error for the same key for 24 hours, so a
  // retry of a definitely-failed batch needs a fresh key; transfer_group stays the batch key.
  const key = payoutBatchKey(batch.id);
  return batch.attempt > 0 ? `${key}-attempt-${batch.attempt}` : key;
}

export function centsToDollars(cents: number): number {
  return Math.round(cents) / 100;
}

function stripeErrorInfo(err: unknown): { code: string | null; message: string; definite: boolean } {
  const e = (err ?? {}) as { type?: string; code?: string; statusCode?: number; message?: string };
  const message = e.message ?? String(err);
  const code = e.code ?? e.type ?? null;
  const status = typeof e.statusCode === "number" ? e.statusCode : 0;
  // "Definite" = Stripe answered and refused. Timeouts, 5xx, 409 (same key still in flight) and
  // 429 are ambiguous: a transfer may exist or be created, so the batch must stay claimed.
  const definite =
    status >= 400 && status < 500 && status !== 409 && status !== 429 &&
    e.type !== "StripeIdempotencyError" && e.type !== "StripeConnectionError";
  return { code, message, definite };
}

/**
 * RECONCILIATION LOOKUP. Asks Stripe for every transfer already made for this batch.
 * Used before any send, any retry and any release.
 */
export async function findStripeTransfersForBatch(stripe: Stripe, batchId: string): Promise<Stripe.Transfer[]> {
  const found: Stripe.Transfer[] = [];
  for await (const t of stripe.transfers.list({ transfer_group: payoutBatchKey(batchId), limit: 100 })) {
    found.push(t);
  }
  return found;
}

async function logPayoutError(
  deps: PayoutDeps,
  batch: Pick<Batch, "id" | "referrer_user_id" | "amount_cents" | "row_count" | "earning_ids" | "is_test">,
  message: string,
  code: string | null,
  extra: Record<string, unknown> = {},
) {
  const { error } = await deps.db.from("payout_errors").insert({
    user_id: batch.referrer_user_id,
    kind: "referral_payout",
    amount: centsToDollars(batch.amount_cents),
    error_message: message,
    stripe_error_code: code,
    payout_batch_id: batch.id,
    context: {
      payout_batch_id: batch.id,
      amount_cents: batch.amount_cents,
      row_count: batch.row_count,
      earning_ids: batch.earning_ids,
      is_test: batch.is_test,
      ...extra,
    },
  });
  if (error) console.error("[payout] could not write payout_errors", batch.id, error.message);
}

async function unlock(deps: PayoutDeps, batchId: string, patch: Partial<Batch> = {}) {
  await deps.db
    .from("referral_payout_batches")
    .update({ ...patch, locked_until: null, updated_at: new Date().toISOString() })
    .eq("id", batchId);
}

async function markNeedsReview(deps: PayoutDeps, batch: Batch, message: string, code: string): Promise<BatchOutcome> {
  await unlock(deps, batch.id, { status: "needs_review", last_error: message });
  await logPayoutError(deps, batch, message, code);
  return { outcome: "needs_review", message };
}

async function recipient(deps: PayoutDeps, userId: string) {
  const [{ data: profile }, { data: authUser }] = await Promise.all([
    deps.db.from("profiles").select("name").eq("user_id", userId).maybeSingle(),
    deps.db.auth.admin.getUserById(userId),
  ]);
  return { name: profile?.name ?? "there", email: authUser?.user?.email ?? null };
}

async function markPaid(deps: PayoutDeps, batch: Batch, transferId: string, reconciled: boolean): Promise<BatchOutcome> {
  try {
    await deps.hooks?.beforeMarkPaid?.(batch);
    const { error } = await deps.db.rpc("finish_referral_payout_batch", {
      _batch_id: batch.id,
      _transfer_id: transferId,
    });
    if (error) throw new Error(error.message);
  } catch (err) {
    // Money has moved but the rows are not marked. Keep them claimed: the next run finds the
    // transfer in Stripe by batch id and marks them paid instead of sending again.
    const message = `Transfer ${transferId} succeeded but rows could not be marked paid: ${err instanceof Error ? err.message : String(err)}`;
    console.error("[payout]", batch.id, message);
    await unlock(deps, batch.id, { stripe_transfer_id: transferId, last_error: message });
    await logPayoutError(deps, batch, message, "mark_paid_failed", { stripe_transfer_id: transferId });
    return { outcome: "paid_unrecorded", transferId };
  }

  if (deps.sendEmail) {
    try {
      const to = await recipient(deps, batch.referrer_user_id);
      if (to.email) {
        const amount = centsToDollars(batch.amount_cents).toFixed(2);
        await deps.sendEmail({
          to: to.email,
          subject: "Your Cosign referral earnings have been paid",
          html: `<h2>Payout sent 🎉</h2>
            <p>Hi ${to.name},</p>
            <p>We just sent <strong>$${amount}</strong> to your connected Stripe account for ${batch.row_count} referral earning${batch.row_count === 1 ? "" : "s"}.</p>
            <p style="color:#777;font-size:13px;">Stripe transfer <code>${transferId}</code></p>`,
        });
      }
    } catch (e) {
      console.warn("[payout] payout email failed", e);
    }
  }
  return { outcome: "paid", transferId, reconciled };
}

/**
 * RECONCILE-THEN-PAY for one claimed batch. Safe to call any number of times, from any path.
 *   1. Take an exclusive lock on the batch (a second caller gets "busy").
 *   2. Refuse test earnings unless Stripe is in test mode.
 *   3. Ask Stripe whether a transfer for this batch already exists.
 *        one, matching   -> mark rows paid with that transfer id (no new transfer)
 *        one, different  -> needs review, rows stay claimed
 *        several         -> needs review, rows stay claimed
 *   4. None exists: check the claimed rows still add up to the batch amount in cents.
 *        mismatch        -> release rows, log the error (Stripe confirmed nothing was sent)
 *   5. Send one transfer for the exact amount.
 *        success         -> mark rows paid
 *        definite refusal-> ask Stripe again; if still nothing, release rows and log
 *        unclear result  -> rows stay claimed for the next reconciliation
 */
export async function processPayoutBatch(deps: PayoutDeps, batchId: string): Promise<BatchOutcome> {
  const { db, stripe } = deps;
  const { data: leased, error: leaseError } = await db.rpc("lease_referral_payout_batch", {
    _batch_id: batchId,
    _seconds: LEASE_SECONDS,
  });
  if (leaseError) throw new Error(leaseError.message);
  const batch = leased?.[0];
  if (!batch) return { outcome: "busy" };

  try {
    if (batch.is_test && deps.mode !== "test") {
      await unlock(deps, batch.id);
      return { outcome: "refused_test_rows" };
    }

    const existing = await findStripeTransfersForBatch(stripe, batch.id);
    if (existing.length > 1) {
      return await markNeedsReview(deps, batch, `Stripe shows ${existing.length} transfers for this batch`, "multiple_transfers");
    }
    const prior = existing[0];
    if (prior) {
      const dest = typeof prior.destination === "string" ? prior.destination : prior.destination?.id;
      if (prior.amount !== batch.amount_cents || prior.currency !== "usd" || prior.reversed || prior.amount_reversed > 0 || dest !== batch.destination) {
        return await markNeedsReview(deps, batch, `Stripe transfer ${prior.id} does not match this batch`, "transfer_mismatch");
      }
      return await markPaid(deps, batch, prior.id, true);
    }

    // Stripe confirms nothing was sent for this batch.
    const { data: totals, error: totalsError } = await db.rpc("referral_payout_batch_totals", { _batch_id: batch.id });
    if (totalsError) throw new Error(totalsError.message);
    const rowsCents = Number(totals?.[0]?.amount_cents ?? 0);
    const rowsCount = Number(totals?.[0]?.row_count ?? 0);
    if (rowsCents !== batch.amount_cents || rowsCount !== batch.row_count || !Number.isInteger(batch.amount_cents)) {
      const message = `Claimed rows total ${rowsCents} cents (${rowsCount} rows) but batch expects ${batch.amount_cents} cents (${batch.row_count} rows); nothing sent`;
      const { error } = await db.rpc("release_referral_payout_batch", { _batch_id: batch.id, _reason: message });
      if (error) throw new Error(error.message);
      await logPayoutError(deps, batch, message, "amount_mismatch", { rows_cents: rowsCents, rows_count: rowsCount });
      return { outcome: "failed_released", code: "amount_mismatch", message };
    }

    const key = payoutBatchKey(batch.id);
    let transfer: Stripe.Transfer;
    try {
      transfer = await stripe.transfers.create(
        {
          amount: batch.amount_cents,
          currency: "usd",
          destination: batch.destination,
          description: `Cosign referral payout (${batch.row_count} earnings)`,
          transfer_group: key,
          metadata: {
            kind: "referral_payout",
            payout_batch_id: batch.id,
            cosign_user_id: batch.referrer_user_id,
            event_count: String(batch.row_count),
            is_test: String(batch.is_test),
          },
        },
        { idempotencyKey: idempotencyKeyFor(batch) },
      );
    } catch (err) {
      const info = stripeErrorInfo(err);
      console.error("[payout] Stripe transfer failed", batch.id, info.code, info.message);
      if (info.definite) {
        let after: Stripe.Transfer[] | null = null;
        try { after = await findStripeTransfersForBatch(stripe, batch.id); } catch { after = null; }
        if (after && after.length === 0) {
          const { error } = await db.rpc("release_referral_payout_batch", { _batch_id: batch.id, _reason: info.message });
          if (error) throw new Error(error.message);
          await logPayoutError(deps, batch, info.message, info.code);
          await alertAdmin(deps, batch, info.message);
          return { outcome: "failed_released", code: info.code, message: info.message };
        }
        const one = after && after.length === 1 ? after[0] : undefined;
        if (one && one.amount === batch.amount_cents && !one.reversed) {
          return await markPaid(deps, batch, one.id, true);
        }
      }
      await unlock(deps, batch.id, { last_error: info.message });
      await logPayoutError(deps, batch, `${info.message} (outcome unclear; rows kept claimed until checked against Stripe)`, info.code);
      await alertAdmin(deps, batch, info.message);
      return { outcome: "stuck", code: info.code, message: info.message };
    }

    if (transfer.amount !== batch.amount_cents) {
      return await markNeedsReview(deps, batch, `Stripe transfer ${transfer.id} amount ${transfer.amount} differs from batch ${batch.amount_cents}`, "transfer_mismatch");
    }
    return await markPaid(deps, batch, transfer.id, false);
  } catch (err) {
    // Unexpected failure (database or Stripe lookup). Rows stay claimed; just drop our lock.
    const message = err instanceof Error ? err.message : String(err);
    console.error("[payout] batch left claimed", batch.id, message);
    await unlock(deps, batch.id, { last_error: message });
    await logPayoutError(deps, batch, `${message} (rows kept claimed until checked against Stripe)`, "reconcile_error");
    return { outcome: "stuck", code: "reconcile_error", message };
  }
}

async function alertAdmin(deps: PayoutDeps, batch: Batch, message: string) {
  if (!deps.sendEmail) return;
  try {
    await deps.sendEmail({
      to: "hello@thecosign.app",
      subject: `[Cosign] Payout failed for user ${batch.referrer_user_id}`,
      html: `<p>Referral payout failed for user <code>${batch.referrer_user_id}</code>.</p>
        <p>Amount: <strong>$${centsToDollars(batch.amount_cents).toFixed(2)}</strong></p>
        <p>Error: <code>${message}</code></p>
        <p>Payout batch: <code>${batch.id}</code></p>`,
    });
  } catch (e) {
    console.warn("[payout] admin alert failed", e);
  }
}

async function logSkippedNoStripe(deps: PayoutDeps, includeTest: boolean): Promise<number> {
  let skipped = 0;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await deps.db
      .rpc("referral_payout_skipped_no_stripe", { _include_test: includeTest })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    for (const row of rows) {
      skipped += 1;
      const amount = centsToDollars(Number(row.amount_cents));
      console.warn("[payout] skipped, no Stripe account", row.referrer_user_id, amount);
      const { data: open } = await deps.db
        .from("payout_errors")
        .select("id")
        .eq("user_id", row.referrer_user_id)
        .eq("kind", "referral_payout_skipped")
        .eq("resolved", false)
        .limit(1);
      const context = { amount_cents: Number(row.amount_cents), row_count: Number(row.row_count), is_test: row.is_test, last_skipped_at: new Date().toISOString() };
      const existingId = open?.[0]?.id;
      if (existingId) {
        await deps.db.from("payout_errors").update({ amount, context }).eq("id", existingId);
      } else {
        await deps.db.from("payout_errors").insert({
          user_id: row.referrer_user_id,
          kind: "referral_payout_skipped",
          amount,
          error_message: "Skipped: no connected Stripe account. Earnings left unpaid and unclaimed.",
          stripe_error_code: "no_stripe_account",
          context,
        });
      }
      if (deps.sendEmail) {
        try {
          const to = await recipient(deps, row.referrer_user_id);
          if (to.email) {
            await deps.sendEmail({
              to: to.email,
              subject: "You have referral earnings waiting on Cosign",
              html: `<h2>Your earnings are ready to pay out</h2>
                <p>Hi ${to.name},</p>
                <p>You've accumulated <strong>$${amount.toFixed(2)}</strong> in referral earnings, but we can't send them until you connect a Stripe account to receive payouts.</p>
                <p><a href="https://thecosign.app/dashboard?tab=ripple" style="display:inline-block;background:#e2a72b;color:#111;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">Connect Stripe</a></p>
                <p style="color:#777;font-size:13px;">Payouts run on the 1st of each month for balances over $10.</p>`,
            });
          }
        } catch (e) {
          console.warn("[payout] no-stripe email failed", e);
        }
      }
    }
    if (rows.length < PAGE) break;
  }
  return skipped;
}

/** The monthly run. Every entry point calls this and nothing else. */
export async function runReferralPayouts(deps: PayoutDeps): Promise<PayoutRunResult> {
  const includeTest = deps.mode === "test";
  const result: PayoutRunResult = {
    processed: 0, skippedNoStripe: 0, failed: 0, reconciled: 0, stuck: 0, refusedTestBatches: 0, transferredCents: 0,
  };

  result.skippedNoStripe = await logSkippedNoStripe(deps, includeTest);

  // Grouping, the $10.00 threshold and the claim all happen in one database statement.
  const { error: claimError } = await deps.db.rpc("claim_referral_payout_batches", { _include_test: includeTest });
  if (claimError) throw new Error(claimError.message);

  // Every claimed batch: the ones just created and any left unfinished by an earlier run.
  const batches: Pick<Batch, "id" | "is_test" | "amount_cents">[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await deps.db
      .from("referral_payout_batches")
      .select("id, is_test, amount_cents")
      .eq("status", "claimed")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    batches.push(...(data ?? []));
    if ((data ?? []).length < PAGE) break;
  }

  for (const b of batches) {
    if (b.is_test && !includeTest) { result.refusedTestBatches += 1; continue; }
    const r = await processPayoutBatch(deps, b.id);
    switch (r.outcome) {
      case "paid":
        result.processed += 1;
        if (r.reconciled) result.reconciled += 1; else result.transferredCents += b.amount_cents;
        break;
      case "paid_unrecorded":
        result.stuck += 1; result.transferredCents += b.amount_cents; break;
      case "failed_released": result.failed += 1; break;
      case "needs_review": result.failed += 1; break;
      case "stuck": result.failed += 1; result.stuck += 1; break;
      case "refused_test_rows": result.refusedTestBatches += 1; break;
      case "busy": break;
    }
  }
  return result;
}

export type RetryResult = { outcome: string; transfer_id: string | null; message: string };

/** "Retry" on a referral payout error. Same batch id, same Stripe lookup, never a blind re-send. */
export async function retryReferralPayoutError(deps: PayoutDeps, errorId: string): Promise<RetryResult> {
  const { data: err } = await deps.db.from("payout_errors").select("*").eq("id", errorId).maybeSingle();
  if (!err) throw new Error("Not found");
  if (err.resolved) throw new Error("Already resolved");
  if (err.kind !== "referral_payout") throw new Error("Not a referral payout error");
  if (!err.payout_batch_id) {
    throw new Error("This error predates payout batches. Its earnings are still unpaid and will be picked up by the next payout run.");
  }
  const resolve = () => deps.db.from("payout_errors").update({ resolved: true }).eq("id", err.id);

  const { data: batch } = await deps.db
    .from("referral_payout_batches").select("*").eq("id", err.payout_batch_id).maybeSingle();
  if (!batch) throw new Error("Payout batch not found");

  if (batch.status === "paid") {
    await resolve();
    return { outcome: "already_paid", transfer_id: batch.stripe_transfer_id, message: "Already paid; no transfer sent." };
  }
  if (batch.status === "needs_review") throw new Error("This batch needs manual review against Stripe before it can be retried.");
  if (batch.status === "released") {
    const { data: reclaimed, error } = await deps.db.rpc("reclaim_referral_payout_batch", { _batch_id: batch.id });
    if (error) throw new Error(error.message);
    if (!reclaimed) {
      await resolve();
      return { outcome: "no_longer_unpaid", transfer_id: null, message: "These earnings were since paid or claimed by another payout; no transfer sent." };
    }
  }

  const r = await processPayoutBatch(deps, batch.id);
  switch (r.outcome) {
    case "paid":
      return { outcome: r.reconciled ? "reconciled" : "paid", transfer_id: r.transferId, message: r.reconciled ? "Stripe already had this transfer; rows marked paid." : "Transfer sent." };
    case "busy":
      throw new Error("Another payout run is working on this batch. Try again shortly.");
    case "refused_test_rows":
      throw new Error("Test earnings can only be paid with a Stripe test-mode key.");
    case "paid_unrecorded":
      throw new Error("Stripe has the transfer but the rows could not be marked paid. Retry to reconcile.");
    default:
      throw new Error(r.message);
  }
}

/** Earnings that count in Platform Overview totals: test earnings are always left out. */
export function overviewEarningsQuery(db: SupabaseClient<Database>) {
  return db
    .from("referral_earnings")
    .select("referrer_user_id, tier, earning_amount, donation_amount, paid_out, created_at")
    .eq("is_test", false);
}

/** Builds the real dependencies from server secrets. */
export async function buildPayoutDeps(): Promise<PayoutDeps> {
  const stripeKey = process.env["STRIPE_SECRET_KEY"];
  if (!stripeKey) throw new Error("Stripe not configured");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { sendEmail } = await import("@/lib/email.server");
  const Stripe = (await import("stripe")).default;
  return {
    db: supabaseAdmin,
    stripe: new Stripe(stripeKey),
    mode: stripeModeFromKey(stripeKey),
    sendEmail,
  };
}

/** Constant-time comparison for the scheduler secret. */
export async function secretsMatch(given: string | null, expected: string): Promise<boolean> {
  if (given === null) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(given)),
    crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}
