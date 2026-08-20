import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/webhooks/stripe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const Stripe = (await import("stripe")).default;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sendEmail } = await import("@/lib/email.server");

        const secret = process.env.STRIPE_SECRET_KEY;
        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
        if (!secret || !webhookSecret) {
          return new Response("Stripe not configured", { status: 500 });
        }
        const stripe = new Stripe(secret);

        const sig = request.headers.get("stripe-signature");
        if (!sig) {
          console.warn("[stripe-webhook] missing signature header");
          return new Response("Missing signature", { status: 400 });
        }

        const body = await request.text();
        let event: import("stripe").Stripe.Event;
        try {
          event = await stripe.webhooks.constructEventAsync(body, sig, webhookSecret);
        } catch (err) {
          console.warn("[stripe-webhook] signature verification failed", (err as Error).message);
          return new Response(`Invalid signature`, { status: 400 });
        }

        // "completed" fires immediately for card/wallet; "async_payment_succeeded"
        // fires later for delayed methods (PayPal, some bank redirects). We ignore
        // "completed" when payment_status is "unpaid" and let the async event finalize.
        const isCompleted = event.type === "checkout.session.completed";
        const isAsyncPaid = event.type === "checkout.session.async_payment_succeeded";
        if (!isCompleted && !isAsyncPaid) {
          return new Response("ok");
        }
        if (isCompleted) {
          const s = event.data.object as import("stripe").Stripe.Checkout.Session;
          if (s.payment_status !== "paid" && s.payment_status !== "no_payment_required") {
            return new Response("ok");
          }
        }

        const session = event.data.object as import("stripe").Stripe.Checkout.Session;
        const donationId = session.metadata?.donation_id;
        if (!donationId) return new Response("ok");

        const { data: donation } = await supabaseAdmin
          .from("donations")
          .select("id, campaign_id, amount, status, message, is_anonymous, donor_name, donor_email, team_member_id, campaign_referral_id")
          .eq("id", donationId)
          .single();

        if (!donation || donation.status === "paid") {
          return new Response("ok");
        }

        const resolvedName = session.customer_details?.name ?? donation.donor_name;
        const resolvedEmail = session.customer_details?.email ?? donation.donor_email ?? null;

        await supabaseAdmin
          .from("donations")
          .update({
            status: "paid",
            donor_email: resolvedEmail ?? undefined,
            donor_name: resolvedName ?? undefined,
          })
          .eq("id", donationId);

        // Auto-post donor message to thread
        if (donation.message && donation.message.trim().length > 0) {
          await supabaseAdmin.from("campaign_comments").insert({
            campaign_id: donation.campaign_id,
            author_name: donation.is_anonymous ? "Anonymous" : (resolvedName ?? "Supporter"),
            body: donation.message.trim(),
            kind: "donor_message",
            donation_id: donation.id,
          });
        }

        // Credit campaign
        const { data: campaign } = await supabaseAdmin
          .from("campaigns")
          .select("id, title, amount_raised, donor_count, creator_id")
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

        // ---- Personal share link + team member attribution ----
        let referralOwnerUserId: string | null = null;
        if (donation.campaign_referral_id) {
          const { data: cr } = await supabaseAdmin
            .from("campaign_referrals")
            .select("id, user_id, donation_count, amount_raised")
            .eq("id", donation.campaign_referral_id)
            .maybeSingle();
          if (cr) {
            referralOwnerUserId = cr.user_id;
            await supabaseAdmin
              .from("campaign_referrals")
              .update({
                donation_count: (cr.donation_count ?? 0) + 1,
                amount_raised: Number(cr.amount_raised ?? 0) + Number(donation.amount),
              })
              .eq("id", cr.id);
          }
        }

        if (donation.team_member_id) {
          const { data: tm } = await supabaseAdmin
            .from("team_members")
            .select("id, personal_raised")
            .eq("id", donation.team_member_id)
            .maybeSingle();
          if (tm) {
            await supabaseAdmin
              .from("team_members")
              .update({ personal_raised: Number(tm.personal_raised ?? 0) + Number(donation.amount) })
              .eq("id", tm.id);
          }
        }

        // ---- Donor receipt email ----
        const tipCents = Number(session.metadata?.tip_amount_cents ?? "0");
        const tipAmount = tipCents / 100;
        if (resolvedEmail) {
          try {
            await sendEmail({
              to: resolvedEmail,
              subject: `Thank you for your donation to ${campaign?.title ?? "Cosign"}`,
              html: `<h2>Thank you, ${resolvedName ?? "friend"}!</h2>
                <p>Your donation has been processed successfully.</p>
                <table style="width:100%;border:1px solid #eee;border-radius:8px;margin:12px 0;">
                  <tr><td style="padding:8px;">Donation</td><td style="padding:8px;text-align:right;font-weight:600;">$${Number(donation.amount).toFixed(2)}</td></tr>
                  <tr><td style="padding:8px;">Platform tip</td><td style="padding:8px;text-align:right;">$${tipAmount.toFixed(2)}</td></tr>
                  <tr style="border-top:1px solid #eee;"><td style="padding:8px;font-weight:700;">Total charged</td><td style="padding:8px;text-align:right;font-weight:700;">$${(Number(donation.amount) + tipAmount).toFixed(2)}</td></tr>
                </table>
                <p>100% of your donation goes directly to <strong>${campaign?.title ?? "the creator"}</strong>. Your tip keeps Cosign free for creators and donors.</p>`,
            });
          } catch (e) { console.warn("donor receipt email failed", e); }
        }

        // ---- Creator "your campaign was funded" email ----
        if (campaign?.creator_id) {
          try {
            const { data: creator } = await supabaseAdmin
              .from("profiles").select("user_id, name").eq("id", campaign.creator_id).maybeSingle();
            if (creator?.user_id) {
              const { data: creatorAuth } = await supabaseAdmin.auth.admin.getUserById(creator.user_id);
              if (creatorAuth?.user?.email) {
                await sendEmail({
                  to: creatorAuth.user.email,
                  subject: `New donation on ${campaign.title}`,
                  html: `<h2>You just got a cosign 💌</h2>
                    <p>Hi ${creator.name ?? "there"},</p>
                    <p><strong>${donation.is_anonymous ? "An anonymous supporter" : (resolvedName ?? "A supporter")}</strong> donated <strong>$${Number(donation.amount).toFixed(2)}</strong> to <strong>${campaign.title}</strong>.</p>
                    ${donation.message ? `<blockquote style="border-left:3px solid #e2a72b;padding-left:12px;color:#333;">"${donation.message}"</blockquote>` : ""}
                    <p><a href="https://thecosign.app/campaigns/${campaign.id}" style="color:#e2a72b;">View your campaign →</a></p>`,
                });
              }
            }
          } catch (e) { console.warn("creator email failed", e); }
        }

        // ---- Community fund + referral earnings ----
        if (tipAmount > 0) {
          const fundCredit = +(tipAmount * 0.1).toFixed(2);
          try {
            await supabaseAdmin.rpc("increment_fund_balance", { _amount: fundCredit });
            await supabaseAdmin.from("fund_contributions").insert({
              donation_id: donation.id,
              tip_amount: tipAmount,
              contribution_amount: fundCredit,
            });
          } catch (e) {
            console.error("[fund] increment failed", e);
          }

          // Referral attribution
          const refCode = (session.metadata?.referral_code ?? "").trim();
          let referrerUserId: string | null = null;

          if (refCode) {
            const { data: rc } = await supabaseAdmin
              .from("referral_codes").select("user_id").eq("code", refCode).maybeSingle();
            if (rc) referrerUserId = rc.user_id;
          }

          if (!referrerUserId && referralOwnerUserId) {
            referrerUserId = referralOwnerUserId;
          }

          if (!referrerUserId && resolvedEmail) {
            try {
              const { data: users } = await supabaseAdmin.auth.admin.listUsers();
              const donorUid = users?.users?.find((u) => u.email === resolvedEmail)?.id;
              if (donorUid) {
                const { data: r1 } = await supabaseAdmin
                  .from("referrals").select("referrer_user_id")
                  .eq("referred_user_id", donorUid).eq("tier", 1).maybeSingle();
                if (r1) referrerUserId = r1.referrer_user_id;
              }
            } catch (e) {
              console.warn("[referral] donor lookup failed", e);
            }
          }

          if (referrerUserId) {
            await recordReferralEarning({
              supabaseAdmin, sendEmail,
              referrerUserId,
              donation,
              tipAmount,
              tier: 1,
            });
            const { data: r2 } = await supabaseAdmin
              .from("referrals").select("referrer_user_id")
              .eq("referred_user_id", referrerUserId).eq("tier", 1).maybeSingle();
            if (r2?.referrer_user_id) {
              await recordReferralEarning({
                supabaseAdmin, sendEmail,
                referrerUserId: r2.referrer_user_id,
                donation,
                tipAmount,
                tier: 2,
                halfRate: true,
              });
            }
          }
        }

        return new Response("ok");
      },
    },
  },
});

async function recordReferralEarning(args: {
  supabaseAdmin: any;
  sendEmail: typeof import("@/lib/email.server").sendEmail;
  referrerUserId: string;
  donation: { id: string; amount: number | string };
  tipAmount: number;
  tier: number;
  halfRate?: boolean;
}) {
  const { supabaseAdmin, sendEmail, referrerUserId, donation, tipAmount, tier, halfRate } = args;
  const { data: prof } = await supabaseAdmin
    .from("profiles").select("founding_cosigner_rate, name").eq("user_id", referrerUserId).maybeSingle();
  const baseRate = Number(prof?.founding_cosigner_rate ?? 0.1);
  const rate = halfRate ? baseRate / 2 : baseRate;
  const amount = +(tipAmount * rate).toFixed(2);
  if (amount <= 0) return;

  await supabaseAdmin.from("referral_earnings").insert({
    referrer_user_id: referrerUserId,
    donation_id: donation.id,
    tip_amount: tipAmount,
    donation_amount: Number(donation.amount),
    earning_percentage: rate,
    earning_amount: amount,
    tier,
  });

  // Immediate notify email (batching would require queue infra — noted as future work)
  try {
    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(referrerUserId);
    if (authUser?.user?.email) {
      await sendEmail({
        to: authUser.user.email,
        subject: `You just earned $${amount.toFixed(2)} on Cosign`,
        html: `<h2>Ripple earning 🌊</h2>
          <p>Hi ${prof?.name ?? "there"},</p>
          <p>A donation attributed to your referral (Tier ${tier}) just earned you <strong>$${amount.toFixed(2)}</strong>.</p>
          <p><a href="https://thecosign.app/dashboard?tab=ripple" style="color:#e2a72b;">View your Ripple dashboard →</a></p>`,
      });
    }
  } catch (e) { console.warn("referral notify email failed", e); }
}
