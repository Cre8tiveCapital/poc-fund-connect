import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";

const checkoutInput = z.object({
  return_origin: z.string().url().max(255),
  campaign_id: z.string().uuid(),
  amount: z.number().min(1).max(1000000),
  tip_amount: z.number().min(0).max(1000000),
  donor_name: z.string().min(1).max(100),
  donor_email: z.string().email().max(255),
  message: z.string().max(500).optional(),
  is_anonymous: z.boolean().optional(),
  show_amount: z.boolean().optional(),
  team_member_id: z.string().uuid().optional(),
  ref_code: z.string().min(3).max(32).optional(),
});


export const createDonationCheckout = createServerFn({ method: "POST" })
  .inputValidator((d: z.infer<typeof checkoutInput>) => checkoutInput.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const Stripe = (await import("stripe")).default;

    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) throw new Error("Stripe is not configured");
    const stripe = new Stripe(secret);

    // Look up campaign for title + validation
    const { data: campaign, error: cErr } = await supabaseAdmin
      .from("campaigns")
      .select("id, title, status")
      .eq("id", data.campaign_id)
      .single();
    if (cErr || !campaign) throw new Error("Campaign not found");
    if (campaign.status !== "active") throw new Error("Campaign is not active");

    // Resolve campaign-level referral attribution (personal share links)
    let campaignReferralId: string | null = null;
    if (data.ref_code) {
      const { data: cr } = await supabaseAdmin
        .from("campaign_referrals")
        .select("id, campaign_id")
        .eq("code", data.ref_code)
        .maybeSingle();
      if (cr && cr.campaign_id === data.campaign_id) campaignReferralId = cr.id;
    }

    // Validate the team member belongs to this campaign
    let teamMemberId: string | null = null;
    if (data.team_member_id) {
      const { data: tm } = await supabaseAdmin
        .from("team_members")
        .select("id, campaign_id")
        .eq("id", data.team_member_id)
        .maybeSingle();
      if (tm && tm.campaign_id === data.campaign_id) teamMemberId = tm.id;
    }

    // Pre-create a pending donation row (webhook flips it to 'paid')
    const { data: pending, error: pErr } = await supabaseAdmin
      .from("donations")
      .insert({
        campaign_id: data.campaign_id,
        amount: data.amount,
        tip_amount: data.tip_amount,
        donor_name: data.donor_name,
        donor_email: data.donor_email,
        message: data.message,
        is_anonymous: data.is_anonymous ?? false,
        show_amount: data.show_amount ?? true,
        team_member_id: teamMemberId,
        campaign_referral_id: campaignReferralId,
        status: "pending",
      })
      .select("id")
      .single();
    if (pErr || !pending) throw new Error("Could not create donation");


    const { checkoutReturnOrigin } = await import("@/lib/checkout-origin");
    const origin = checkoutReturnOrigin(data.return_origin);

    const line_items: Array<{
      quantity: number;
      price_data: {
        currency: string;
        unit_amount: number;
        product_data: { name: string; description?: string };
      };
    }> = [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: Math.round(data.amount * 100),
          product_data: {
            name: `Donation: ${campaign.title}`,
            description: "100% goes to the campaign creator",
          },
        },
      },
    ];

    if (data.tip_amount > 0) {
      line_items.push({
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: Math.round(data.tip_amount * 100),
          product_data: {
            name: "Platform tip (Cosign)",
            description: "Supports the platform that makes this possible",
          },
        },
      });
    }

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      // Card unlocks Apple Pay / Google Pay wallets automatically.
      // PayPal is added explicitly. Stripe Link is intentionally omitted
      // so saved bank accounts from other sites don't appear.
      payment_method_types: ["card"],
      line_items,
      customer_email: data.donor_email,
      success_url: `${origin}/donation-success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/campaigns/${data.campaign_id}`,
      metadata: {
        donation_id: pending.id,
        campaign_id: data.campaign_id,
        donation_amount_cents: String(Math.round(data.amount * 100)),
        tip_amount_cents: String(Math.round(data.tip_amount * 100)),
        referral_code: (() => {
          const cookie = getRequestHeader("cookie") ?? "";
          const m = cookie.match(/(?:^|;\s*)cosign_ref=([a-z0-9]+)/i);
          return m ? m[1].slice(0, 32) : "";
        })(),
      },
    });

    // Stash the session id on the pending donation
    await supabaseAdmin
      .from("donations")
      .update({ stripe_session_id: session.id })
      .eq("id", pending.id);

    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return { url: session.url };
  });

const platformInput = z.object({
  return_origin: z.string().url().max(255),
  amount: z.number().min(1).max(1000000),
  donor_name: z.string().min(1).max(100),
  donor_email: z.string().email().max(255),
});

export const createPlatformCheckout = createServerFn({ method: "POST" })
  .inputValidator((d: z.infer<typeof platformInput>) => platformInput.parse(d))
  .handler(async ({ data }) => {
    const Stripe = (await import("stripe")).default;
    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) throw new Error("Stripe is not configured");
    const stripe = new Stripe(secret);

    const { checkoutReturnOrigin } = await import("@/lib/checkout-origin");
    const origin = checkoutReturnOrigin(data.return_origin);

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      customer_email: data.donor_email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(data.amount * 100),
            product_data: {
              name: "Support Cosign",
              description: "Keeps the platform free for creators and donors.",
            },
          },
        },
      ],
      success_url: `${origin}/support-cosign?thanks=1`,
      cancel_url: `${origin}/support-cosign`,
      metadata: {
        platform_support: "true",
        donor_name: data.donor_name,
      },
    });

    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return { url: session.url };
  });

export const getCheckoutResult = createServerFn({ method: "GET" })
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().regex(/^cs_(test_|live_)?[A-Za-z0-9]+$/).max(255) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const Stripe = (await import("stripe")).default;
    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) throw new Error("Stripe is not configured");
    const session = await new Stripe(secret).checkout.sessions.retrieve(data.session_id);
    const { finalizeDonationSession } = await import("@/lib/donation-confirmation.server");
    await finalizeDonationSession(session);
    const { data: donation } = await supabaseAdmin
      .from("donations")
      .select(
        "id, amount, tip_amount, is_anonymous, status, campaign:campaigns(id, title)",
      )
      .eq("stripe_session_id", data.session_id)
      .maybeSingle();

    return { donation };
  });
