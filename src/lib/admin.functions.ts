import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const isAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .rpc("has_role", { _user_id: context.userId, _role: "admin" });
    return { isAdmin: !!data };
  });

async function requireAdmin(context: { userId: string; supabase: any }) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId, _role: "admin",
  });
  if (!data) throw new Error("Forbidden");
}

export const adminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [
      { data: earn },
      { data: settings },
      { count: codeCount },
      { data: profiles },
      { data: grants },
      { data: donations },
      { data: campaigns },
      { data: badgeReports },
      { data: payoutErrs },
    ] = await Promise.all([
      supabaseAdmin.from("referral_earnings").select("referrer_user_id, tier, earning_amount, donation_amount, paid_out, created_at"),
      supabaseAdmin.from("platform_settings").select("*").eq("id", 1).maybeSingle(),
      supabaseAdmin.from("referral_codes").select("id", { count: "exact", head: true }),
      supabaseAdmin.from("profiles").select("id, user_id, name, founding_cosigner, founding_cosigner_rate, is_nominator, avatar_url, stripe_account_id, role"),
      supabaseAdmin.from("grants").select("id, amount, approved_at, stripe_transfer_id, campaigns:campaign_id(title)").order("approved_at", { ascending: false }).limit(50),
      supabaseAdmin.from("donations").select("amount, tip_amount, status"),
      supabaseAdmin.from("campaigns").select("id, title, status, amount_raised, is_poc_verified, community_campaign, moderation_status, badge_report_count, creator_id, created_at"),
      supabaseAdmin.from("badge_reports").select("id, campaign_id, reason, note, status, created_at"),
      supabaseAdmin.from("payout_errors").select("id, user_id, kind, amount, error_message, resolved, created_at, context").order("created_at", { ascending: false }).limit(50),
    ]);

    const list: any[] = earn ?? [];
    const paidOut = list.filter((r) => r.paid_out).reduce((s, r) => s + Number(r.earning_amount), 0);
    const pending = list.filter((r) => !r.paid_out).reduce((s, r) => s + Number(r.earning_amount), 0);

    const byReferrer = new Map<string, { earnings: number; volume: number }>();
    list.forEach((r) => {
      const cur = byReferrer.get(r.referrer_user_id) ?? { earnings: 0, volume: 0 };
      cur.earnings += Number(r.earning_amount);
      cur.volume += Number(r.donation_amount);
      byReferrer.set(r.referrer_user_id, cur);
    });
    const profileMap = new Map((profiles ?? []).map((p: any) => [p.user_id, p]));
    const topByEarnings = [...byReferrer.entries()]
      .sort((a, b) => b[1].earnings - a[1].earnings).slice(0, 10)
      .map(([uid, v]) => ({ user_id: uid, name: profileMap.get(uid)?.name ?? "Anonymous", amount: v.earnings }));
    const topByVolume = [...byReferrer.entries()]
      .sort((a, b) => b[1].volume - a[1].volume).slice(0, 10)
      .map(([uid, v]) => ({ user_id: uid, name: profileMap.get(uid)?.name ?? "Anonymous", amount: v.volume }));

    const monthly = new Map<string, { tier1: number; tier2: number }>();
    list.forEach((r) => {
      const key = new Date(r.created_at).toISOString().slice(0, 7);
      const cur = monthly.get(key) ?? { tier1: 0, tier2: 0 };
      if (r.tier === 1) cur.tier1 += 1; else cur.tier2 += 1;
      monthly.set(key, cur);
    });
    const monthlyEvents = [...monthly.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, v]) => ({ month, ...v }));

    const foundingCount = (profiles ?? []).filter((p: any) => p.founding_cosigner).length;

    const paidDonations = (donations ?? []).filter((d: any) => d.status === "paid");
    const totalDonations = paidDonations.reduce((s: number, d: any) => s + Number(d.amount), 0);
    const totalTips = paidDonations.reduce((s: number, d: any) => s + Number(d.tip_amount), 0);

    // Badge report counts per campaign
    const reportCounts = new Map<string, number>();
    const reportDetails = new Map<string, any[]>();
    (badgeReports ?? [])
      .filter((r: any) => r.status !== "dismissed")
      .forEach((r: any) => {
        reportCounts.set(r.campaign_id, (reportCounts.get(r.campaign_id) ?? 0) + 1);
        reportDetails.set(r.campaign_id, [...(reportDetails.get(r.campaign_id) ?? []), r]);
      });
    const campaignsWithReports = (campaigns ?? []).map((c: any) => ({
      ...c,
      report_count: reportCounts.get(c.id) ?? 0,
      reports: reportDetails.get(c.id) ?? [],
      creator_name: (profiles ?? []).find((p: any) => p.id === c.creator_id)?.name ?? "—",
    }));

    return {
      paidOut,
      pending,
      activeCodes: codeCount ?? 0,
      topByEarnings,
      topByVolume,
      monthlyEvents,
      settings,
      grants: grants ?? [],
      profiles: profiles ?? [],
      foundingCount,
      totalDonations,
      totalTips,
      campaigns: campaignsWithReports,
      badgeReports: badgeReports ?? [],
      payoutErrors: payoutErrs ?? [],
    };
  });

// Admin trigger for the monthly payout (same logic path as the cron)
export const adminRunPayouts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    // Delegate to the cron endpoint logic by calling it directly. We can't call
    // the route from a server fn, so we duplicate the core loop here.
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) throw new Error("Stripe not configured");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendEmail } = await import("@/lib/email.server");
    const Stripe = (await import("stripe")).default;
    const stripe = new Stripe(stripeKey);

    const { data: rows } = await supabaseAdmin
      .from("referral_earnings")
      .select("id, referrer_user_id, earning_amount, tier, created_at")
      .eq("paid_out", false);
    if (!rows || rows.length === 0) return { processed: 0, skippedNoStripe: 0, failed: 0 };

    const byUser = new Map<string, { total: number; ids: string[]; events: typeof rows }>();
    rows.forEach((r) => {
      const cur = byUser.get(r.referrer_user_id) ?? { total: 0, ids: [], events: [] };
      cur.total += Number(r.earning_amount);
      cur.ids.push(r.id);
      cur.events.push(r);
      byUser.set(r.referrer_user_id, cur);
    });

    let processed = 0, skippedNoStripe = 0, failed = 0;
    for (const [uid, v] of byUser) {
      if (v.total < 10) continue;
      const { data: profile } = await supabaseAdmin
        .from("profiles").select("stripe_account_id, name").eq("user_id", uid).maybeSingle();
      const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(uid);
      const email = authUser?.user?.email ?? null;
      if (!profile?.stripe_account_id) { skippedNoStripe += 1; continue; }
      try {
        const transfer = await stripe.transfers.create({
          amount: Math.round(v.total * 100),
          currency: "usd",
          destination: profile.stripe_account_id,
          description: `Cosign referral payout (admin-run)`,
          metadata: { cosign_user_id: uid, kind: "referral_payout" },
        });
        await supabaseAdmin.from("referral_earnings")
          .update({ paid_out: true, payout_date: new Date().toISOString(), stripe_transfer_id: transfer.id })
          .in("id", v.ids);
        processed += 1;
        if (email) {
          try {
            await sendEmail({
              to: email,
              subject: "Your Cosign referral earnings have been paid",
              html: `<p>Hi ${profile?.name ?? "there"},</p><p>Your payout of <strong>$${v.total.toFixed(2)}</strong> was sent to your connected Stripe account.</p>`,
            });
          } catch { /* noop */ }
        }
      } catch (err) {
        failed += 1;
        const msg = err instanceof Error ? err.message : String(err);
        await supabaseAdmin.from("payout_errors").insert({
          user_id: uid, kind: "referral_payout", amount: v.total, error_message: msg, context: { earning_ids: v.ids },
        });
      }
    }
    return { processed, skippedNoStripe, failed };
  });

// Retry a specific failed payout
export const adminRetryPayoutError = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) throw new Error("Stripe not configured");
    const Stripe = (await import("stripe")).default;
    const stripe = new Stripe(stripeKey);

    const { data: err } = await supabaseAdmin
      .from("payout_errors").select("*").eq("id", data.id).single();
    if (!err) throw new Error("Not found");
    if (err.resolved) throw new Error("Already resolved");
    if (!err.user_id) throw new Error("No user on this error record");
    const { data: profile } = await supabaseAdmin
      .from("profiles").select("stripe_account_id").eq("user_id", err.user_id).maybeSingle();
    if (!profile?.stripe_account_id) throw new Error("User has no connected Stripe account");

    const transfer = await stripe.transfers.create({
      amount: Math.round(Number(err.amount) * 100),
      currency: "usd",
      destination: profile.stripe_account_id,
      description: `Cosign retry: ${err.kind}`,
      metadata: { retry_of: err.id, cosign_user_id: err.user_id },
    });

    const ctx = (err.context ?? {}) as { earning_ids?: string[] };
    if (err.kind === "referral_payout" && Array.isArray(ctx.earning_ids)) {
      await supabaseAdmin.from("referral_earnings")
        .update({ paid_out: true, payout_date: new Date().toISOString(), stripe_transfer_id: transfer.id })
        .in("id", ctx.earning_ids);
    }
    await supabaseAdmin.from("payout_errors")
      .update({ resolved: true }).eq("id", err.id);
    return { transfer_id: transfer.id };
  });

// Suspend campaign (admin moderation)
export const adminSetCampaignStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string; status: "active" | "suspended" | "removed" }) =>
    z.object({
      campaign_id: z.string().uuid(),
      status: z.enum(["active", "suspended", "removed"]),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("campaigns").update({ status: data.status }).eq("id", data.campaign_id);
    if (error) throw error;
    return { success: true };
  });

// Remove a verification badge (POC-Owned or Community Campaign) and notify the creator.
export const adminRemoveBadge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string }) =>
    z.object({ campaign_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: campaign, error } = await supabaseAdmin
      .from("campaigns")
      .update({
        is_poc_verified: false,
        community_campaign: false,
        moderation_status: "badge_removed",
      })
      .eq("id", data.campaign_id)
      .select("id, title, creator_id")
      .single();
    if (error) throw error;

    // Notify the creator at their registered email address.
    if (campaign) {
      const { data: profile } = await supabaseAdmin
        .from("profiles").select("user_id, name").eq("id", campaign.creator_id).single();
      if (profile?.user_id) {
        const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(profile.user_id);
        const email = authUser?.user?.email;
        if (email) {
          const { sendEmail } = await import("@/lib/email.server");
          await sendEmail({
            to: email,
            subject: "Your Cosign campaign badge has been reviewed",
            html: `<p>Hi ${profile.name ?? "there"},</p>
              <p>After review, the verification badge on your campaign
              <strong>${campaign.title}</strong> has been removed. Your campaign remains live and
              can still receive cosigns.</p>
              <p>If you believe this was a mistake, reply to this message or email
              <a href="mailto:safety@thecosign.app">safety@thecosign.app</a> to appeal, and a human
              reviewer will take another look.</p>
              <p><a href="https://thecosign.app/campaigns/${campaign.id}">View your campaign</a></p>`,
            reply_to: "safety@thecosign.app",
          }).catch(() => {});
        }
      }
    }

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      event_type: "badge_removed",
      subject_type: "campaign",
      subject_id: data.campaign_id,
      details: {},
    });

    return { success: true };
  });

// Dismiss all outstanding badge reports for a campaign without removing the badge.
export const adminDismissBadgeReports = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string }) =>
    z.object({ campaign_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("badge_reports")
      .update({ status: "dismissed" })
      .eq("campaign_id", data.campaign_id)
      .neq("status", "dismissed");
    if (error) throw error;
    return { success: true };
  });

// Restore a badge on a campaign whose badge was previously removed.
export const adminRestoreBadge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string; badge: "poc" | "community" }) =>
    z.object({
      campaign_id: z.string().uuid(),
      badge: z.enum(["poc", "community"]),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("campaigns")
      .update({
        is_poc_verified: data.badge === "poc",
        community_campaign: data.badge === "community",
        moderation_status: "approved",
      })
      .eq("id", data.campaign_id);
    if (error) throw error;

    await supabaseAdmin
      .from("badge_reports")
      .update({ status: "dismissed" })
      .eq("campaign_id", data.campaign_id)
      .neq("status", "dismissed");

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      event_type: "badge_restored",
      subject_type: "campaign",
      subject_id: data.campaign_id,
      details: { badge: data.badge },
    });

    return { success: true };
  });

