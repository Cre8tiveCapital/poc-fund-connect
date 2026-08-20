import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sendEmail } from "@/lib/email.server";

// Return the current user's Stripe Connect status.
export const getMyStripeConnect = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("stripe_account_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    const acctId = profile?.stripe_account_id ?? null;
    if (!acctId) return { connected: false, acctId: null, payoutsEnabled: false };

    try {
      const secret = process.env.STRIPE_SECRET_KEY;
      if (!secret) return { connected: true, acctId, payoutsEnabled: false };
      const Stripe = (await import("stripe")).default;
      const stripe = new Stripe(secret);
      const acct = await stripe.accounts.retrieve(acctId);
      return {
        connected: true,
        acctId,
        payoutsEnabled: !!acct.payouts_enabled,
        chargesEnabled: !!acct.charges_enabled,
      };
    } catch (e) {
      console.warn("[stripe-connect] retrieve failed", e);
      return { connected: true, acctId, payoutsEnabled: false };
    }
  });

// Called when the user returns from Stripe onboarding — sends a one-time
// confirmation email if payouts have been enabled and we haven't emailed yet.
export const confirmStripeOnboardingComplete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) return { emailed: false };
    const Stripe = (await import("stripe")).default;
    const stripe = new Stripe(secret);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles").select("stripe_account_id, name")
      .eq("user_id", context.userId).maybeSingle();
    if (!profile?.stripe_account_id) return { emailed: false };
    const acct = await stripe.accounts.retrieve(profile.stripe_account_id);
    if (!acct.payouts_enabled) return { emailed: false };

    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(context.userId);
    if (!authUser?.user?.email) return { emailed: false };

    await sendEmail({
      to: authUser.user.email,
      subject: "You're set up to receive Cosign referral earnings",
      html: `<h2>Stripe connected ✅</h2>
        <p>Hi ${profile.name ?? "there"},</p>
        <p>Your Stripe account is connected and payouts are enabled. Your Cosign referral earnings will arrive on the 1st of each month for any balance over $10.</p>
        <p><a href="https://thecosign.app/dashboard?tab=ripple" style="color:#e2a72b;">View your Ripple dashboard →</a></p>`,
    });
    return { emailed: true };
  });

// Create (or reuse) a Stripe Connect Express account and return an onboarding URL.
export const startStripeOnboarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) throw new Error("Stripe is not configured");
    const Stripe = (await import("stripe")).default;
    const stripe = new Stripe(secret);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, stripe_account_id, name")
      .eq("user_id", context.userId)
      .maybeSingle();

    // Reuse existing account or create a new Express one
    let acctId = profile?.stripe_account_id ?? null;
    if (!acctId) {
      const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(context.userId);
      const email = authUser?.user?.email ?? undefined;
      const acct = await stripe.accounts.create({
        type: "express",
        capabilities: {
          transfers: { requested: true },
        },
        business_profile: { product_description: "Cosign referral & grant recipient" },
        email,
        metadata: { cosign_user_id: context.userId },
      });
      acctId = acct.id;
      await supabaseAdmin
        .from("profiles")
        .update({ stripe_account_id: acctId })
        .eq("user_id", context.userId);
    }

    const origin =
      getRequestHeader("origin") ||
      `https://${getRequestHeader("host") ?? "localhost"}`;

    const link = await stripe.accountLinks.create({
      account: acctId,
      refresh_url: `${origin}/dashboard?stripe=refresh`,
      return_url: `${origin}/dashboard?stripe=return`,
      type: "account_onboarding",
    });

    return { url: link.url };
  });
