import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

// ============ Public: resolve code to referrer for cookie landing ============
export const resolveReferralCode = createServerFn({ method: "GET" })
  .inputValidator((d: { code: string }) =>
    z.object({ code: z.string().min(3).max(32) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("referral_codes")
      .select("code, user_id")
      .eq("code", data.code)
      .maybeSingle();
    return { valid: !!row };
  });

// ============ Attach a referrer to a newly signed-in user ============
export const attachReferrer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { code: string }) =>
    z.object({ code: z.string().min(3).max(32) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    // Find referrer by code
    const { data: rc } = await supabaseAdmin
      .from("referral_codes")
      .select("user_id")
      .eq("code", data.code)
      .maybeSingle();
    if (!rc || rc.user_id === userId) return { attached: false };

    // Insert tier 1
    const { error: e1 } = await supabaseAdmin
      .from("referrals")
      .insert({
        referrer_user_id: rc.user_id,
        referred_user_id: userId,
        referral_code: data.code,
        tier: 1,
      });
    // Ignore unique violation (already attached)
    if (e1 && !String(e1.message).includes("duplicate")) throw e1;

    // Look up tier 2 (the referrer's own referrer)
    const { data: parent } = await supabaseAdmin
      .from("referrals")
      .select("referrer_user_id, referral_code")
      .eq("referred_user_id", rc.user_id)
      .eq("tier", 1)
      .maybeSingle();
    if (parent && parent.referrer_user_id !== userId) {
      await supabaseAdmin.from("referrals").insert({
        referrer_user_id: parent.referrer_user_id,
        referred_user_id: userId,
        referral_code: parent.referral_code,
        tier: 2,
      });
    }
    return { attached: true };
  });

// ============ Get my referral overview ============
export const getMyRipple = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId, supabase } = context;

    const { data: code } = await supabase
      .from("referral_codes")
      .select("code")
      .eq("user_id", userId)
      .maybeSingle();

    const { data: earnings } = await supabase
      .from("referral_earnings")
      .select("id, tier, earning_amount, tip_amount, donation_amount, paid_out, created_at")
      .eq("referrer_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);

    const list = earnings ?? [];
    const totalEarnings = list.reduce((s, e: any) => s + Number(e.earning_amount), 0);
    const pending = list.filter((e: any) => !e.paid_out)
      .reduce((s, e: any) => s + Number(e.earning_amount), 0);
    const volume = list.reduce((s, e: any) => s + Number(e.donation_amount), 0);

    const { count: directCount } = await supabase
      .from("referrals")
      .select("id", { count: "exact", head: true })
      .eq("referrer_user_id", userId)
      .eq("tier", 1);

    // Payout columns are not readable by the authenticated role (column-level
    // grants), so read the caller's own row with the service client.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("founding_cosigner, founding_cosigner_rate, payout_method, payout_email")
      .eq("user_id", userId)
      .maybeSingle();


    return {
      code: code?.code ?? null,
      totalEarnings,
      pendingEarnings: pending,
      directReferrals: directCount ?? 0,
      volumeDriven: volume,
      earnings: list,
      profile,
    };
  });

// ============ Save payout details ============
export const savePayoutSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { payout_method: "paypal" | "stripe"; payout_email: string }) =>
    z.object({
      payout_method: z.enum(["paypal", "stripe"]),
      payout_email: z.string().email().max(255),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("profiles")
      .update({ payout_method: data.payout_method, payout_email: data.payout_email })
      .eq("user_id", context.userId);
    if (error) throw error;
    return { success: true };
  });
