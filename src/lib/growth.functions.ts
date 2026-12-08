import { withPublicLabels } from "@/lib/label-display";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

// ---------------------------------------------------------------- helpers
const uuid = z.string().uuid();

// ============================ PART 1: REFERRALS ============================

/** Get (or lazily create) the signed-in user's personal share code for a campaign. */
export const getCampaignShareLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string }) =>
    z.object({ campaign_id: uuid }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { data: existing } = await supabaseAdmin
      .from("campaign_referrals")
      .select("id, code, click_count, donation_count, amount_raised")
      .eq("campaign_id", data.campaign_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (existing) return { referral: existing };

    let code = "";
    for (let i = 0; i < 10; i++) {
      const candidate = Math.random().toString(36).slice(2, 10);
      const { data: clash } = await supabaseAdmin
        .from("campaign_referrals")
        .select("id")
        .eq("code", candidate)
        .maybeSingle();
      if (!clash) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error("Could not generate a share code");

    const { data: created, error } = await supabaseAdmin
      .from("campaign_referrals")
      .insert({ campaign_id: data.campaign_id, user_id: userId, code })
      .select("id, code, click_count, donation_count, amount_raised")
      .single();
    if (error) throw error;
    return { referral: created };
  });

/** Public: count a click on a campaign share link. */
export const trackReferralClick = createServerFn({ method: "POST" })
  .inputValidator((d: { code: string }) =>
    z.object({ code: z.string().min(3).max(32) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("campaign_referrals")
      .select("id, click_count")
      .eq("code", data.code)
      .maybeSingle();
    if (!row) return { tracked: false };
    await supabaseAdmin
      .from("campaign_referrals")
      .update({ click_count: (row.click_count ?? 0) + 1 })
      .eq("id", row.id);
    return { tracked: true };
  });

/** Owner view: who is helping spread the word. */
export const getTopSharers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string }) =>
    z.object({ campaign_id: uuid }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: campaign } = await supabaseAdmin
      .from("campaigns")
      .select("id, creator:profiles!creator_id(user_id)")
      .eq("id", data.campaign_id)
      .maybeSingle();
    const ownerUserId = (campaign as any)?.creator?.user_id;
    if (!campaign || ownerUserId !== context.userId) throw new Error("Not allowed");

    const { data: rows } = await supabaseAdmin
      .from("campaign_referrals")
      .select("user_id, click_count, donation_count, amount_raised")
      .eq("campaign_id", data.campaign_id)
      .order("donation_count", { ascending: false })
      .limit(25);

    const list = rows ?? [];
    const names: Record<string, string> = {};
    if (list.length) {
      const { data: profiles } = await supabaseAdmin
        .from("profiles")
        .select("user_id, name")
        .in("user_id", list.map((r) => r.user_id));
      for (const p of profiles ?? []) names[p.user_id] = p.name ?? "A supporter";
    }

    return {
      sharers: list.map((r) => ({
        name: names[r.user_id] ?? "A supporter",
        clicks: r.click_count ?? 0,
        donations: r.donation_count ?? 0,
        amount: Number(r.amount_raised ?? 0),
      })),
    };
  });

// ============================ PART 2: UPDATES ============================

export const getCampaignUpdates = createServerFn({ method: "POST" })
  .inputValidator((d: { campaign_id: string }) =>
    z.object({ campaign_id: uuid }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: updates } = await supabaseAdmin
      .from("campaign_updates")
      .select("id, title, body, image_url, created_at, cosign_count")

      .eq("campaign_id", data.campaign_id)
      .order("created_at", { ascending: false })
      .limit(50);
    return { updates: updates ?? [] };
  });

export const postCampaignUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string; title?: string; body: string; image_url?: string }) =>
    z
      .object({
        campaign_id: uuid,
        title: z.string().trim().max(120).optional(),
        body: z.string().trim().min(2).max(4000),
        image_url: z.string().url().max(1000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendEmail } = await import("@/lib/email.server");

    const { data: campaign } = await supabaseAdmin
      .from("campaigns")
      .select("id, title, creator:profiles!creator_id(user_id)")
      .eq("id", data.campaign_id)
      .maybeSingle();
    if (!campaign || (campaign as any).creator?.user_id !== context.userId) {
      throw new Error("Only the campaign owner can post updates");
    }

    const { data: update, error } = await supabaseAdmin
      .from("campaign_updates")
      .insert({
        campaign_id: data.campaign_id,
        author_user_id: context.userId,
        title: data.title || null,
        body: data.body,
        image_url: data.image_url || null,
      })
      .select("id, title, body, image_url, created_at")
      .single();
    if (error) throw error;

    // Notify everyone who cosigned this campaign.
    try {
      const { data: donors } = await supabaseAdmin
        .from("donations")
        .select("donor_email")
        .eq("campaign_id", data.campaign_id)
        .eq("status", "paid");
      const emails = Array.from(
        new Set((donors ?? []).map((d) => d.donor_email).filter(Boolean) as string[]),
      ).slice(0, 500);
      for (const to of emails) {
        await sendEmail({
          to,
          subject: `New update from ${campaign.title}`,
          html: `<h2>${data.title ? data.title : "A new update"}</h2>
            <p>${data.body.replace(/</g, "&lt;").slice(0, 1500)}</p>
            ${data.image_url ? `<p><img src="${data.image_url}" alt="" style="max-width:100%;border-radius:12px;" /></p>` : ""}
            <p><a href="https://thecosign.app/campaigns/${data.campaign_id}" style="color:#e2a72b;">See the campaign →</a></p>`,
        });
      }
    } catch (e) {
      console.warn("[updates] donor notify failed", e);
    }

    return { update };
  });

// ============================ PART 2b: DONOR WALL ============================

export const getDonorWall = createServerFn({ method: "POST" })
  .inputValidator((d: { campaign_id: string }) =>
    z.object({ campaign_id: uuid }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin
      .from("donations")
      .select("id, amount, donor_name, message, is_anonymous, show_amount, message_hidden, created_at, team_member_id")
      .eq("campaign_id", data.campaign_id)
      .eq("status", "paid")
      .order("created_at", { ascending: false })
      .limit(100);

    return {
      donors: (rows ?? []).map((d) => ({
        id: d.id,
        name: d.is_anonymous ? "Anonymous" : (d.donor_name ?? "A supporter"),
        amount: d.show_amount === false ? null : Number(d.amount),
        message: d.message_hidden ? null : (d.message ?? null),
        message_hidden: !!d.message_hidden,
        has_message: !!d.message,
        created_at: d.created_at,
      })),
    };
  });

export const moderateDonorMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { donation_id: string; hidden: boolean }) =>
    z.object({ donation_id: uuid, hidden: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: donation } = await supabaseAdmin
      .from("donations")
      .select("id, campaign_id")
      .eq("id", data.donation_id)
      .maybeSingle();
    if (!donation) throw new Error("Donation not found");

    const { data: campaign } = await supabaseAdmin
      .from("campaigns")
      .select("id, creator:profiles!creator_id(user_id)")
      .eq("id", donation.campaign_id)
      .maybeSingle();
    if ((campaign as any)?.creator?.user_id !== context.userId) {
      throw new Error("Only the campaign owner can moderate messages");
    }

    await supabaseAdmin
      .from("donations")
      .update({ message_hidden: data.hidden })
      .eq("id", data.donation_id);

    await supabaseAdmin.from("audit_log").insert({
      event_type: data.hidden ? "donor_message_hidden" : "donor_message_restored",
      subject_type: "donation",
      subject_id: data.donation_id,
      actor_id: context.userId,
      details: {},
    });

    return { success: true };
  });

// ============================ PART 2c: MILESTONES ============================

/** Records the highest celebrated milestone so the confetti only fires once per tier. */
export const recordMilestone = createServerFn({ method: "POST" })
  .inputValidator((d: { campaign_id: string; milestone: number }) =>
    z
      .object({ campaign_id: uuid, milestone: z.union([z.literal(25), z.literal(50), z.literal(75), z.literal(100)]) })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: campaign } = await supabaseAdmin
      .from("campaigns")
      .select("id, goal_amount, amount_raised, milestone_reached")
      .eq("id", data.campaign_id)
      .maybeSingle();
    if (!campaign) return { recorded: false };

    const pct = (Number(campaign.amount_raised) / Number(campaign.goal_amount)) * 100;
    if (pct < data.milestone) return { recorded: false };
    if ((campaign.milestone_reached ?? 0) >= data.milestone) return { recorded: false };

    await supabaseAdmin
      .from("campaigns")
      .update({ milestone_reached: data.milestone })
      .eq("id", data.campaign_id);
    return { recorded: true };
  });

// ============================ PART 3: TEAM FUNDRAISING ============================

export const setTeamMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string; allow_team: boolean }) =>
    z.object({ campaign_id: uuid, allow_team: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: campaign } = await supabaseAdmin
      .from("campaigns")
      .select("id, team_invite_code, creator:profiles!creator_id(user_id)")
      .eq("id", data.campaign_id)
      .maybeSingle();
    if (!campaign || (campaign as any).creator?.user_id !== context.userId) {
      throw new Error("Not allowed");
    }

    const invite =
      campaign.team_invite_code ?? Math.random().toString(36).slice(2, 10);

    const { error } = await supabaseAdmin
      .from("campaigns")
      .update({ allow_team: data.allow_team, team_invite_code: invite })
      .eq("id", data.campaign_id);
    if (error) throw error;

    return { allow_team: data.allow_team, invite_code: invite };
  });

export const getTeam = createServerFn({ method: "POST" })
  .inputValidator((d: { campaign_id: string }) =>
    z.object({ campaign_id: uuid }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: members } = await supabaseAdmin
      .from("team_members")
      .select("id, display_name, avatar_url, personal_goal, personal_raised, personal_message, joined_at")
      .eq("campaign_id", data.campaign_id)
      .order("joined_at", { ascending: true });
    return { members: members ?? [] };
  });

export const getTeamInvite = createServerFn({ method: "POST" })
  .inputValidator((d: { code: string }) =>
    z.object({ code: z.string().min(3).max(32) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: campaign } = await supabaseAdmin
      .from("campaigns")
      .select("id, title, tagline, photo, allow_team")
      .eq("team_invite_code", data.code)
      .maybeSingle();
    if (!campaign || !campaign.allow_team) return { campaign: null };
    return { campaign };
  });

export const joinTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { code: string; personal_message?: string; personal_goal?: number }) =>
    z
      .object({
        code: z.string().min(3).max(32),
        personal_message: z.string().trim().max(1000).optional(),
        personal_goal: z.number().min(1).max(10000000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: campaign } = await supabaseAdmin
      .from("campaigns")
      .select("id, allow_team")
      .eq("team_invite_code", data.code)
      .maybeSingle();
    if (!campaign || !campaign.allow_team) throw new Error("This invite link is no longer active");

    const { data: existing } = await supabaseAdmin
      .from("team_members")
      .select("id")
      .eq("campaign_id", campaign.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (existing) return { member_id: existing.id, campaign_id: campaign.id };

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("name, avatar_url")
      .eq("user_id", context.userId)
      .maybeSingle();

    const { data: member, error } = await supabaseAdmin
      .from("team_members")
      .insert({
        campaign_id: campaign.id,
        user_id: context.userId,
        display_name: profile?.name ?? "A supporter",
        avatar_url: profile?.avatar_url ?? null,
        personal_message: data.personal_message || null,
        personal_goal: data.personal_goal ?? null,
        invite_code: Math.random().toString(36).slice(2, 10),
      })
      .select("id")
      .single();
    if (error) throw error;
    return { member_id: member.id, campaign_id: campaign.id };
  });

export const getTeamMemberPage = createServerFn({ method: "POST" })
  .inputValidator((d: { member_id: string }) =>
    z.object({ member_id: uuid }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: member } = await supabaseAdmin
      .from("team_members")
      .select("id, campaign_id, display_name, avatar_url, personal_goal, personal_raised, personal_message")
      .eq("id", data.member_id)
      .maybeSingle();
    if (!member) return { member: null, campaign: null };

    const { data: campaign } = await supabaseAdmin
      .from("campaigns")
      .select("id, title, tagline, description, photo, goal_amount, amount_raised, donor_count, is_poc_verified, donation_labels, pending_labels, creator:profiles!creator_id(name, avatar_url, bio, is_poc_verified)")
      .eq("id", member.campaign_id)
      .maybeSingle();

    // Public payload: custom labels that are not approved never leave the server.
    return { member, campaign: campaign ? withPublicLabels(campaign) : null };
  });

export const updateTeamMemberPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { member_id: string; personal_message?: string; personal_goal?: number | null }) =>
    z
      .object({
        member_id: uuid,
        personal_message: z.string().trim().max(1000).optional(),
        personal_goal: z.number().min(1).max(10000000).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { member_id, ...updates } = data;
    const { error } = await context.supabase
      .from("team_members")
      .update(updates)
      .eq("id", member_id)
      .eq("user_id", context.userId);
    if (error) throw error;
    return { success: true };
  });

export const getMyTeamMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string }) =>
    z.object({ campaign_id: uuid }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: member } = await context.supabase
      .from("team_members")
      .select("id, personal_goal, personal_raised, personal_message")
      .eq("campaign_id", data.campaign_id)
      .eq("user_id", context.userId)
      .maybeSingle();
    return { member: member ?? null };
  });

// ==================== UPDATE POST REACTIONS (likes) ====================
// One like per user per update, toggleable. Counts are denormalised onto
// campaign_updates.cosign_count by a DB trigger (no live table scans).

export const getMyUpdateCosigns = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string }) => z.object({ campaign_id: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: updates } = await supabaseAdmin
      .from("campaign_updates")
      .select("id")
      .eq("campaign_id", data.campaign_id);
    const ids = (updates ?? []).map((u) => u.id);
    if (!ids.length) return { cosigned: [] as string[] };
    const { data: rows } = await supabaseAdmin
      .from("update_cosigns")
      .select("update_id")
      .eq("user_id", context.userId)
      .in("update_id", ids);
    return { cosigned: (rows ?? []).map((r) => r.update_id) };
  });

export const toggleUpdateCosign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { update_id: string }) => z.object({ update_id: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Anti-gaming: same per-minute like budget as thread cosigns.
    const { data: settings } = await supabaseAdmin
      .from("platform_settings")
      .select("like_rate_limit_per_minute")
      .eq("id", 1)
      .maybeSingle();
    const limit = settings?.like_rate_limit_per_minute ?? 20;
    const { count: recent } = await supabaseAdmin
      .from("cosign_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", context.userId)
      .gte("created_at", new Date(Date.now() - 60_000).toISOString());
    if ((recent ?? 0) >= limit) {
      throw new Error("You're cosigning very quickly — try again in a minute.");
    }

    const { data: existing } = await supabaseAdmin
      .from("update_cosigns")
      .select("id")
      .eq("update_id", data.update_id)
      .eq("user_id", context.userId)
      .maybeSingle();

    if (existing) {
      await supabaseAdmin.from("update_cosigns").delete().eq("id", existing.id);
      await supabaseAdmin
        .from("cosign_events")
        .insert({ user_id: context.userId, action: "uncosign_update", update_id: data.update_id });
      return { cosigned: false };
    }
    const { error } = await supabaseAdmin
      .from("update_cosigns")
      .insert({ update_id: data.update_id, user_id: context.userId });
    if (error) throw error;
    await supabaseAdmin
      .from("cosign_events")
      .insert({ user_id: context.userId, action: "cosign_update", update_id: data.update_id });
    return { cosigned: true };
  });
