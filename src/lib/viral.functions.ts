// CASH REWARDS ARE DISABLED PENDING LEGAL REVIEW OF CHARITABLE SOLICITATION AND CONTEST LAW
// COMPLIANCE. DO NOT ENABLE cash_rewards_enabled WITHOUT SIGN-OFF.
//
// Everything in this file that touches reward pools / payouts / sponsor contests is scaffolding
// only. The database also refuses to write reward_payouts rows while the flag is false.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const uuid = z.string().uuid();

async function requireAdmin(context: { userId: string; supabase: any }) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!data) throw new Error("Forbidden");
}

/** Public: recent viral comments across every campaign. */
export const getCommunitySpotlight = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: comments } = await supabaseAdmin
    .from("campaign_comments")
    .select("id, campaign_id, author_name, body, cosign_count, verified_viral_at")
    .not("verified_viral_at", "is", null)
    .eq("is_hidden", false)
    .eq("is_visible", true)
    .order("verified_viral_at", { ascending: false })
    .limit(50);

  const ids = [...new Set((comments ?? []).map((c) => c.campaign_id))];
  let titles: Record<string, string> = {};
  if (ids.length) {
    const { data: campaigns } = await supabaseAdmin
      .from("campaigns")
      .select("id, title")
      .in("id", ids);
    for (const c of campaigns ?? []) titles[c.id] = c.title;
  }

  return {
    comments: (comments ?? []).map((c) => ({ ...c, campaign_title: titles[c.campaign_id] ?? "Campaign" })),
  };
});

/** In-app notifications for the signed-in user (viral alerts land here). */
export const getMyNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("user_notifications")
      .select("id, kind, title, body, link, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(30);
    return { notifications: data ?? [] };
  });

export const markNotificationRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    await context.supabase
      .from("user_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", data.id);
    return { success: true };
  });

/** Admin: viral thresholds + anti-gaming knobs + the (disabled) cash rewards flag. */
export const getViralSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("platform_settings")
      .select(
        "viral_like_threshold, viral_velocity_likes, viral_velocity_window_minutes, like_rate_limit_per_minute, cash_rewards_enabled",
      )
      .eq("id", 1)
      .maybeSingle();
    return { settings: data };
  });

export const updateViralSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      viral_like_threshold: number;
      viral_velocity_likes: number;
      viral_velocity_window_minutes: number;
      like_rate_limit_per_minute: number;
    }) =>
      z
        .object({
          viral_like_threshold: z.number().int().min(1).max(10_000_000),
          viral_velocity_likes: z.number().int().min(1).max(10_000_000),
          viral_velocity_window_minutes: z.number().int().min(1).max(1440),
          like_rate_limit_per_minute: z.number().int().min(1).max(600),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("platform_settings").update(data).eq("id", 1);
    if (error) throw error;
    return { success: true };
  });

/** Admin: comments held back because their like velocity looked automated. */
export const getViralReviewQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("campaign_comments")
      .select("id, campaign_id, author_name, body, cosign_count, created_at")
      .eq("viral_review_status", "pending_review")
      .order("cosign_count", { ascending: false })
      .limit(50);
    return { comments: data ?? [] };
  });

export const decideViralReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { comment_id: string; approve: boolean }) =>
    z.object({ comment_id: uuid, approve: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: comment } = await supabaseAdmin
      .from("campaign_comments")
      .select("id, campaign_id, author_id, cosign_count")
      .eq("id", data.comment_id)
      .single();
    if (!comment) throw new Error("Comment not found");

    if (!data.approve) {
      await supabaseAdmin
        .from("campaign_comments")
        .update({ viral_review_status: "rejected" })
        .eq("id", data.comment_id);
      return { success: true, approved: false };
    }

    await supabaseAdmin
      .from("campaign_comments")
      .update({
        viral_review_status: "approved",
        verified_viral_at: new Date().toISOString(),
        is_pinned: true,
      })
      .eq("id", data.comment_id);

    if (comment.author_id) {
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("id, user_id, viral_voice_at")
        .eq("user_id", comment.author_id)
        .maybeSingle();
      if (profile) {
        if (!profile.viral_voice_at) {
          await supabaseAdmin
            .from("profiles")
            .update({ viral_voice_at: new Date().toISOString() })
            .eq("id", profile.id);
        }
        await supabaseAdmin.from("user_notifications").insert({
          user_id: profile.user_id,
          kind: "comment_viral",
          title: "Your comment is blowing up! 🎉",
          body: `Your comment crossed ${comment.cosign_count} cosigns and is now featured in the Community Spotlight.`,
          link: `/campaigns/${comment.campaign_id}`,
        });
      }
    }

    await supabaseAdmin.from("audit_log").insert({
      event_type: "viral_comment_approved",
      subject_type: "comment",
      subject_id: data.comment_id,
      actor_id: context.userId,
      details: { cosign_count: comment.cosign_count },
    });

    return { success: true, approved: true };
  });

/* ------------------------------------------------------------------------ */
/* CASH REWARD SCAFFOLDING — inert while cash_rewards_enabled is false.      */
/* ------------------------------------------------------------------------ */

export const getCashRewardsEnabled = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("platform_settings")
    .select("cash_rewards_enabled")
    .eq("id", 1)
    .maybeSingle();
  return { enabled: !!data?.cash_rewards_enabled };
});

export const getRewardScaffolding = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [pools, payouts, contests, settings] = await Promise.all([
      supabaseAdmin.from("reward_pools").select("*").order("created_at", { ascending: false }).limit(50),
      supabaseAdmin.from("reward_payouts").select("*").order("created_at", { ascending: false }).limit(50),
      supabaseAdmin.from("sponsor_contests").select("*").order("created_at", { ascending: false }).limit(50),
      supabaseAdmin.from("platform_settings").select("cash_rewards_enabled").eq("id", 1).maybeSingle(),
    ]);
    return {
      enabled: !!settings.data?.cash_rewards_enabled,
      pools: pools.data ?? [],
      payouts: payouts.data ?? [],
      contests: contests.data ?? [],
    };
  });

/** Admin-only contest definition. Never rendered publicly while the flag is off. */
export const upsertSponsorContest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      sponsor_name: string;
      budget: number;
      period_start?: string;
      period_end?: string;
      official_rules_url?: string;
    }) =>
      z
        .object({
          sponsor_name: z.string().trim().min(1).max(120),
          budget: z.number().min(0).max(10_000_000),
          period_start: z.string().optional(),
          period_end: z.string().optional(),
          official_rules_url: z.string().url().max(500).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("sponsor_contests").insert({
      sponsor_name: data.sponsor_name,
      budget: data.budget,
      period_start: data.period_start || null,
      period_end: data.period_end || null,
      official_rules_url: data.official_rules_url || null,
      is_active: false,
    });
    if (error) throw error;
    return { success: true };
  });

/** Peer tipping stub. Refuses to do anything while cash rewards are disabled. */
export const tipComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { comment_id: string }) => z.object({ comment_id: uuid }).parse(d))
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("platform_settings")
      .select("cash_rewards_enabled")
      .eq("id", 1)
      .maybeSingle();
    if (!data?.cash_rewards_enabled) {
      throw new Error("Tipping is coming soon.");
    }
    // Intentionally unimplemented: no live money movement until legal sign-off.
    throw new Error("Tipping is not available yet.");
  });
