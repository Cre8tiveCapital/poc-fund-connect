import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function requireAdmin(context: { userId: string; supabase: any }) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId, _role: "admin",
  });
  if (!data) throw new Error("Forbidden");
}

// TEST: create a paid donation directly (bypass Stripe) and run all downstream effects
export const testTriggerDonation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string; amount: number; tip: number; referral_code?: string }) =>
    z.object({
      campaign_id: z.string().uuid(),
      amount: z.number().min(1).max(10000),
      tip: z.number().min(0).max(10000),
      referral_code: z.string().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: donation, error } = await supabaseAdmin.from("donations").insert({
      campaign_id: data.campaign_id,
      amount: data.amount,
      tip_amount: data.tip,
      donor_name: "TEST Donor",
      donor_email: "test@thecosign.app",
      is_anonymous: false,
      status: "paid",
      stripe_session_id: `test_${Date.now()}`,
    }).select("id").single();
    if (error) throw error;

    // Credit campaign
    const { data: c } = await supabaseAdmin.from("campaigns")
      .select("amount_raised, donor_count").eq("id", data.campaign_id).single();
    if (c) {
      await supabaseAdmin.from("campaigns").update({
        amount_raised: Number(c.amount_raised) + data.amount,
        donor_count: (c.donor_count ?? 0) + 1,
      }).eq("id", data.campaign_id);
    }

    // Fund + referral effects
    if (data.tip > 0) {
      const fundCredit = +(data.tip * 0.1).toFixed(2);
      await supabaseAdmin.rpc("increment_fund_balance", { _amount: fundCredit });
      await supabaseAdmin.from("fund_contributions").insert({
        donation_id: donation.id,
        tip_amount: data.tip,
        contribution_amount: fundCredit,
      });
      if (data.referral_code) {
        const { data: rc } = await supabaseAdmin
          .from("referral_codes").select("user_id").eq("code", data.referral_code).maybeSingle();
        if (rc) {
          await supabaseAdmin.from("referral_earnings").insert({
            referrer_user_id: rc.user_id,
            donation_id: donation.id,
            tip_amount: data.tip,
            donation_amount: data.amount,
            earning_percentage: 0.10,
            earning_amount: +(data.tip * 0.10).toFixed(2),
            tier: 1,
            is_test: true,
          });
        }
      }
    }
    return { donation_id: donation.id, note: "TEST donation created. Emails only fire from real Stripe webhook path." };
  });

// TEST: manually add a small referral earning to my own account
export const testAddReferralEarning = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { amount: number }) =>
    z.object({ amount: z.number().min(0.01).max(100) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("referral_earnings").insert({
      referrer_user_id: context.userId,
      tip_amount: data.amount * 10,
      donation_amount: data.amount * 100,
      earning_percentage: 0.10,
      earning_amount: data.amount,
      tier: 1,
      is_test: true,
    });
    return { ok: true };
  });

// TEST: file a badge report on an arbitrary campaign
export const testFileBadgeReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string; count: number }) =>
    z.object({
      campaign_id: z.string().uuid(),
      count: z.number().min(1).max(5),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendEmail } = await import("@/lib/email.server");
    const rows = Array.from({ length: data.count }, () => ({
      campaign_id: data.campaign_id,
      reporter_id: context.userId,
      reason: "TEST — automated safety report",
    }));
    await supabaseAdmin.from("badge_reports").insert(rows);
    const { count } = await supabaseAdmin
      .from("badge_reports").select("id", { count: "exact", head: true }).eq("campaign_id", data.campaign_id);
    if ((count ?? 0) >= 3) {
      try {
        await sendEmail({
          to: "safety@thecosign.app",
          subject: `[Cosign] Campaign flagged: ${data.campaign_id}`,
          html: `<p>Campaign <code>${data.campaign_id}</code> has received ${count} badge reports and is now flagged for review.</p>`,
        });
      } catch (e) { console.warn("safety alert email failed", e); }
    }
    return { totalReports: count ?? 0 };
  });

// List admin's own campaigns to seed test buttons
export const testListMyCampaigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("campaigns").select("id, title").order("created_at", { ascending: false }).limit(10);
    return { campaigns: data ?? [] };
  });
