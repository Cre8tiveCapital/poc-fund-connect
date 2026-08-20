import { createFileRoute } from "@tanstack/react-router";

// Monthly referral payouts. Trigger via pg_cron:
//   POST /api/public/cron/process-payouts with header  x-cron-secret: $CRON_SECRET
export const Route = createFileRoute("/api/public/cron/process-payouts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.CRON_SECRET;
        if (!secret) {
          return new Response("CRON_SECRET not configured", { status: 500 });
        }
        if (request.headers.get("x-cron-secret") !== secret) {
          return new Response("Unauthorized", { status: 401 });
        }

        const stripeKey = process.env.STRIPE_SECRET_KEY;
        if (!stripeKey) return new Response("Stripe not configured", { status: 500 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sendEmail } = await import("@/lib/email.server");
        const Stripe = (await import("stripe")).default;
        const stripe = new Stripe(stripeKey);

        const { data: rows } = await supabaseAdmin
          .from("referral_earnings")
          .select("id, referrer_user_id, earning_amount, tier, created_at")
          .eq("paid_out", false);

        if (!rows || rows.length === 0) return Response.json({ processed: 0 });

        const byUser = new Map<
          string,
          { total: number; ids: string[]; events: typeof rows }
        >();
        rows.forEach((r) => {
          const cur = byUser.get(r.referrer_user_id) ?? { total: 0, ids: [], events: [] };
          cur.total += Number(r.earning_amount);
          cur.ids.push(r.id);
          cur.events.push(r);
          byUser.set(r.referrer_user_id, cur);
        });

        let processed = 0;
        let skippedNoStripe = 0;
        let failed = 0;

        for (const [uid, v] of byUser) {
          if (v.total < 10) continue;

          const { data: profile } = await supabaseAdmin
            .from("profiles")
            .select("stripe_account_id, name")
            .eq("user_id", uid)
            .maybeSingle();
          const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(uid);
          const email = authUser?.user?.email ?? null;

          if (!profile?.stripe_account_id) {
            skippedNoStripe += 1;
            if (email) {
              try {
                await sendEmail({
                  to: email,
                  subject: "You have referral earnings waiting on Cosign",
                  html: `<h2>Your earnings are ready to pay out</h2>
                    <p>Hi ${profile?.name ?? "there"},</p>
                    <p>You've accumulated <strong>$${v.total.toFixed(2)}</strong> in referral earnings, but we can't send them until you connect a Stripe account to receive payouts.</p>
                    <p><a href="https://thecosign.app/dashboard?tab=ripple" style="display:inline-block;background:#e2a72b;color:#111;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">Connect Stripe</a></p>
                    <p style="color:#777;font-size:13px;">Payouts run on the 1st of each month for balances over $10.</p>`,
                });
              } catch (e) {
                console.warn("no-stripe email failed", e);
              }
            }
            continue;
          }

          try {
            const transfer = await stripe.transfers.create({
              amount: Math.round(v.total * 100),
              currency: "usd",
              destination: profile.stripe_account_id,
              description: `Cosign referral payout (${v.ids.length} events)`,
              metadata: {
                cosign_user_id: uid,
                event_count: String(v.ids.length),
                kind: "referral_payout",
              },
            });

            const nowIso = new Date().toISOString();
            await supabaseAdmin
              .from("referral_earnings")
              .update({
                paid_out: true,
                payout_date: nowIso,
                stripe_transfer_id: transfer.id,
              })
              .in("id", v.ids);

            processed += 1;

            if (email) {
              const breakdown = v.events
                .map(
                  (e) =>
                    `<tr><td style="padding:4px 8px;">Tier ${e.tier} · ${new Date(e.created_at).toLocaleDateString()}</td><td style="padding:4px 8px;text-align:right;font-weight:600;">$${Number(e.earning_amount).toFixed(2)}</td></tr>`,
                )
                .join("");
              try {
                await sendEmail({
                  to: email,
                  subject: "Your Cosign referral earnings have been paid",
                  html: `<h2>Payout sent 🎉</h2>
                    <p>Hi ${profile?.name ?? "there"},</p>
                    <p>We just sent <strong>$${v.total.toFixed(2)}</strong> to your connected Stripe account.</p>
                    <table style="width:100%;border:1px solid #eee;border-radius:8px;margin:12px 0;">${breakdown}
                      <tr style="border-top:1px solid #eee;"><td style="padding:8px;font-weight:700;">Total</td><td style="padding:8px;text-align:right;font-weight:700;">$${v.total.toFixed(2)}</td></tr>
                    </table>
                    <p style="color:#777;font-size:13px;">Transferred ${new Date().toLocaleDateString()} · Stripe transfer <code>${transfer.id}</code></p>`,
                });
              } catch (e) {
                console.warn("payout email failed", e);
              }
            }
          } catch (err) {
            failed += 1;
            const msg = err instanceof Error ? err.message : String(err);
            console.error("[payout] Stripe transfer failed", uid, msg);
            await supabaseAdmin.from("payout_errors").insert({
              user_id: uid,
              kind: "referral_payout",
              amount: v.total,
              error_message: msg,
              context: { earning_ids: v.ids },
            });
            try {
              await sendEmail({
                to: "hello@thecosign.app",
                subject: `[Cosign] Payout failed for user ${uid}`,
                html: `<p>Referral payout failed for user <code>${uid}</code>.</p>
                  <p>Amount: <strong>$${v.total.toFixed(2)}</strong></p>
                  <p>Error: <code>${msg}</code></p>
                  <p>Impacted earning IDs: ${v.ids.join(", ")}</p>`,
              });
            } catch (e) {
              console.warn("admin alert failed", e);
            }
          }
        }

        return Response.json({ processed, skippedNoStripe, failed });
      },
    },
  },
});
