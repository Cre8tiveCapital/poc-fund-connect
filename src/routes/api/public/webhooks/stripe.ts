import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/webhooks/stripe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const Stripe = (await import("stripe")).default;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const secret = process.env.STRIPE_SECRET_KEY;
        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
        if (!secret || !webhookSecret) {
          return new Response("Stripe not configured", { status: 500 });
        }
        const stripe = new Stripe(secret);

        const sig = request.headers.get("stripe-signature");
        if (!sig) return new Response("Missing signature", { status: 400 });

        const body = await request.text();
        let event: import("stripe").Stripe.Event;
        try {
          event = await stripe.webhooks.constructEventAsync(body, sig, webhookSecret);
        } catch (err) {
          return new Response(`Invalid signature: ${(err as Error).message}`, { status: 400 });
        }

        if (event.type === "checkout.session.completed") {
          const session = event.data.object as import("stripe").Stripe.Checkout.Session;
          const donationId = session.metadata?.donation_id;
          if (!donationId) return new Response("ok");

          const { data: donation } = await supabaseAdmin
            .from("donations")
            .select("id, campaign_id, amount, status, message, is_anonymous, donor_name, donor_email")
            .eq("id", donationId)
            .single();

          if (!donation || donation.status === "paid") {
            return new Response("ok");
          }

          const resolvedName = session.customer_details?.name ?? donation.donor_name;

          // Pull email/name from Stripe if missing
          await supabaseAdmin
            .from("donations")
            .update({
              status: "paid",
              donor_email: session.customer_details?.email ?? undefined,
              donor_name: resolvedName ?? undefined,
            })
            .eq("id", donationId);

          // Auto-post a "cosigned" thread entry
          if (donation.message && donation.message.trim().length > 0) {
            await supabaseAdmin.from("campaign_comments").insert({
              campaign_id: donation.campaign_id,
              author_name: donation.is_anonymous ? "Anonymous" : (resolvedName ?? "Supporter"),
              body: donation.message.trim(),
              kind: "donor_message",
              donation_id: donation.id,
            });
          }

          // Credit campaign with the DONATION amount only — tip goes to the platform.
          const { data: campaign } = await supabaseAdmin
            .from("campaigns")
            .select("amount_raised, donor_count")
            .eq("id", donation.campaign_id)
            .single();

          if (campaign) {
            await supabaseAdmin
              .from("campaigns")
              .update({
                amount_raised: Number(campaign.amount_raised) + Number(donation.amount),
                donor_count: (campaign.donor_count ?? 0) + 1,
              })
              .eq("id", donation.campaign_id);
          }

          // ============ Ripple earnings + Put It On Me fund ============
          const tipCents = Number(session.metadata?.tip_amount_cents ?? "0");
          const tipAmount = tipCents / 100;
          if (tipAmount > 0) {
            // 10% of every tip -> community fund
            const fundCredit = +(tipAmount * 0.10).toFixed(2);
            const { data: settings } = await supabaseAdmin
              .from("platform_settings")
              .select("fund_balance, fund_total_contributed")
              .eq("id", 1).maybeSingle();
            if (settings) {
              await supabaseAdmin.from("platform_settings").update({
                fund_balance: Number(settings.fund_balance) + fundCredit,
                fund_total_contributed: Number(settings.fund_total_contributed) + fundCredit,
                updated_at: new Date().toISOString(),
              }).eq("id", 1);
            }

            // Referral attribution: prefer referral_code in metadata; else lookup by donor email -> user_id -> referrals row.
            const refCode = (session.metadata?.referral_code ?? "").trim();
            let referrerUserId: string | null = null;
            let tier1UserId: string | null = null;

            if (refCode) {
              const { data: rc } = await supabaseAdmin
                .from("referral_codes").select("user_id").eq("code", refCode).maybeSingle();
              if (rc) referrerUserId = rc.user_id;
            }
            // Or: attributed to donor's referrer if donor is a signed-up user
            const donorEmail = session.customer_details?.email ?? donation.donor_email ?? null;
            if (!referrerUserId && donorEmail) {
              const { data: dp } = await supabaseAdmin
                .from("profiles").select("user_id").eq("user_id",
                  (await supabaseAdmin.auth.admin.listUsers()).data.users.find((u: any) => u.email === donorEmail)?.id ?? "___"
                ).maybeSingle();
              if (dp) {
                const { data: r1 } = await supabaseAdmin
                  .from("referrals").select("referrer_user_id")
                  .eq("referred_user_id", dp.user_id).eq("tier", 1).maybeSingle();
                if (r1) referrerUserId = r1.referrer_user_id;
              }
            }

            if (referrerUserId) {
              tier1UserId = referrerUserId;
              const { data: prof } = await supabaseAdmin
                .from("profiles").select("founding_cosigner_rate").eq("user_id", referrerUserId).maybeSingle();
              const rate1 = Number(prof?.founding_cosigner_rate ?? 0.10);
              const amount1 = +(tipAmount * rate1).toFixed(2);
              await supabaseAdmin.from("referral_earnings").insert({
                referrer_user_id: referrerUserId,
                donation_id: donation.id,
                tip_amount: tipAmount,
                donation_amount: Number(donation.amount),
                earning_percentage: rate1,
                earning_amount: amount1,
                tier: 1,
              });
              // Tier 2: the tier-1 referrer's own referrer
              const { data: r2 } = await supabaseAdmin
                .from("referrals").select("referrer_user_id")
                .eq("referred_user_id", tier1UserId).eq("tier", 1).maybeSingle();
              if (r2) {
                const { data: prof2 } = await supabaseAdmin
                  .from("profiles").select("founding_cosigner_rate").eq("user_id", r2.referrer_user_id).maybeSingle();
                const rate2 = Number(prof2?.founding_cosigner_rate ?? 0.10) / 2;
                const amount2 = +(tipAmount * rate2).toFixed(2);
                await supabaseAdmin.from("referral_earnings").insert({
                  referrer_user_id: r2.referrer_user_id,
                  donation_id: donation.id,
                  tip_amount: tipAmount,
                  donation_amount: Number(donation.amount),
                  earning_percentage: rate2,
                  earning_amount: amount2,
                  tier: 2,
                });
              }
            }
          }
        }

        return new Response("ok");
      },
    },
  },
});
