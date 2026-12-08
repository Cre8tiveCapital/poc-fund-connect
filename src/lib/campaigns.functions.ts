import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { withPublicLabels, type PendingLabel } from "@/lib/label-display";
import type { Json } from "@/integrations/supabase/types";

export const getCampaigns = createServerFn({ method: "GET" })
  .inputValidator((data?: { badge?: "all" | "poc" | "community" }) =>
    z
      .object({ badge: z.enum(["all", "poc", "community"]).optional() })
      .optional()
      .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Section 2D — the badge filter is applied in the database query itself,
    // never client-side over an already-loaded list.
    let query = supabaseAdmin
      .from("campaigns")
      .select(`
        *,
        creator:profiles!creator_id(id, name, avatar_url, is_poc_verified)
      `)
      .eq("status", "active")
      // A campaign whose badge was removed after review stays live, just without the badge.
      .in("moderation_status", ["approved", "badge_removed"]);

    if (data?.badge === "poc") query = query.eq("is_poc_verified", true);
    if (data?.badge === "community") query = query.eq("community_campaign", true);

    const { data: rows, error } = await query.order("created_at", { ascending: false });

    if (error) throw error;
    // Public payload: custom labels that are not approved never leave the server.
    return { campaigns: (rows ?? []).map(withPublicLabels) };
  });


export const getCampaign = createServerFn({ method: "GET" })
  .inputValidator((data: { id: string }) => {
    return z.object({ id: z.string().uuid() }).parse(data);
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: campaign, error } = await supabaseAdmin
      .from("campaigns")
      .select(`
        *,
        creator:profiles!creator_id(id, name, avatar_url, bio, is_poc_verified)
      `)
      .eq("id", data.id)
      .eq("status", "active")
      .single();


    if (error) throw error;
    if (!campaign) throw new Error("Campaign not found");
    // Public payload: custom labels that are not approved never leave the server.
    return { campaign: withPublicLabels(campaign) };
  });

export const createCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: {
    title: string;
    tagline?: string;
    description: string;
    goal_amount: number;
    category: string;
    photo?: string;
    gallery?: string[];
    video_url?: string;
    donation_labels?: string[];
    labels_signature?: string | null;
    labels_title?: string;
    custom_labels?: { position: number; text: string }[];
    links?: { label: string; url: string }[];
    poc_verified?: boolean;
    community_campaign?: boolean;
  }) => {
    return z.object({
      title: z.string().min(1).max(120),
      tagline: z.string().trim().max(120).optional(),
      description: z.string().min(10).max(5000),
      goal_amount: z.number().min(100).max(10000000),
      category: z.string().trim().min(1).max(60),
      photo: z.string().optional(),
      gallery: z.array(z.string().url()).max(10).optional(),
      video_url: z.string().url().optional(),
      donation_labels: z.array(z.string().trim().min(1).max(60)).max(7).optional(),
      labels_signature: z.string().max(200).nullable().optional(),
      labels_title: z.string().max(120).optional(),
      custom_labels: z
        .array(z.object({ position: z.number().int().min(0).max(6), text: z.string().trim().min(1).max(30) }))
        .max(7)
        .optional(),
      links: z
        .array(z.object({ label: z.string().trim().min(1).max(60), url: z.string().url().max(500) }))
        .max(10)
        .optional(),
      poc_verified: z.boolean().optional(),
      community_campaign: z.boolean().optional(),
    })
      .refine((d) => !(d.poc_verified && d.community_campaign), {
        message: "A campaign can be POC-Owned or a Community Campaign, not both.",
      })
      .parse(data);
  })

  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { moderateText } = await import("@/lib/moderation.server");

    // Section 2H — creators must verify their email before publishing.
    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(context.userId);
    if (authUser?.user && !authUser.user.email_confirmed_at) {
      throw new Error("EMAIL_NOT_VERIFIED");
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, role")
      .eq("user_id", context.userId)
      .single();

    if (!profile) throw new Error("Profile not found");

    const mod = await moderateText(`${data.title}\n\n${data.description}`, "campaign");
    if (mod.decision === "rejected") {
      await supabaseAdmin.from("moderation_log").insert({
        content_type: "campaign",
        content_text: `${data.title}\n\n${data.description}`.slice(0, 4000),
        ai_decision: mod.decision,
        ai_confidence: mod.confidence,
        ai_reason: mod.reason,
        author_user_id: context.userId,
      });
      throw new Error(
        "This campaign can't be published because it appears to break our community rules. You can appeal from the Trust & Safety page.",
      );
    }

    // AI labels are kept only when they are the set this server generated and
    // signed for this creator's preview; anything else is dropped.
    const { verifyLabels } = await import("@/lib/label-signature.server");
    const aiLabels =
      data.donation_labels?.length === 7 &&
      (await verifyLabels({
        userId: context.userId,
        title: data.labels_title ?? data.title,
        labels: data.donation_labels,
        signature: data.labels_signature,
      }))
        ? data.donation_labels
        : [];

    // Creator-written labels are checked here, on the server, and stored apart
    // from the AI labels: approved ones go live, review ones wait for an admin.
    const { checkCustomLabels } = await import("@/lib/custom-labels.server");
    const checked = await checkCustomLabels(
      data.custom_labels ?? [],
      (text) => moderateText(text, "donation_label"),
      new Date().toISOString(),
    );
    const logRow = (r: (typeof checked.reviews)[number]) => ({
      content_type: "donation_label",
      content_text: r.text,
      ai_decision: r.verdict.decision,
      ai_confidence: r.verdict.confidence,
      ai_reason: r.verdict.reason,
      author_user_id: context.userId,
    });
    if (checked.errors.length) {
      if (checked.rejected.length) {
        await supabaseAdmin.from("moderation_log").insert(checked.rejected.map(logRow));
      }
      return { campaign: null, pending: false, label_errors: checked.errors, label_notices: checked.notices };
    }
    // Each label awaiting review gets the id of its review row up front.
    const pendingLabels: PendingLabel[] = checked.entries.map((e) =>
      e.status === "pending" ? { ...e, moderation_log_id: crypto.randomUUID() } : e,
    );

    const { data: campaign, error } = await supabaseAdmin
      .from("campaigns")
      .insert({
        title: data.title,
        tagline: data.tagline || null,
        links: data.links ?? [],

        description: data.description,
        goal_amount: data.goal_amount,
        category: data.category,
        photo: data.photo,
        gallery: data.gallery ?? [],
        video_url: data.video_url,
        donation_labels: aiLabels,
        pending_labels: pendingLabels.length ? (pendingLabels as unknown as Json) : null,
        is_poc_verified: data.poc_verified === true,
        community_campaign: data.community_campaign === true,
        moderation_status: mod.decision === "approved" ? "approved" : "pending",
        creator_id: profile.id,
      })
      .select()
      .single();

    if (error) throw error;

    const reviewRows = checked.reviews.map((r) => ({
      ...logRow(r),
      id: pendingLabels.find((p) => p.position === r.position)!.moderation_log_id!,
      campaign_id: campaign.id,
      label_position: r.position,
    }));
    if (reviewRows.length) {
      const { error: reviewError } = await supabaseAdmin.from("moderation_log").insert(reviewRows);
      if (reviewError) console.error("[labels] review rows not saved:", reviewError.message);
    }

    await supabaseAdmin.from("moderation_log").insert({
      content_type: "campaign",
      content_id: campaign.id,
      content_text: `${data.title}\n\n${data.description}`.slice(0, 4000),
      ai_decision: mod.decision,
      ai_confidence: mod.confidence,
      ai_reason: mod.reason,
      author_user_id: context.userId,
    });

    return {
      campaign,
      pending: mod.decision !== "approved",
      label_errors: [] as { position: number; message: string }[],
      label_notices: checked.notices,
    };
  });



export const updateCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: {
    id: string;
    title?: string;
    tagline?: string | null;
    description?: string;
    goal_amount?: number;
    category?: string;
    photo?: string | null;
    gallery?: string[];
    video_url?: string | null;
    links?: { label: string; url: string }[];
    poc_verified?: boolean;
    community_campaign?: boolean;
  }) => {
    return z.object({
      id: z.string().uuid(),
      title: z.string().min(1).max(120).optional(),
      tagline: z.string().trim().max(120).nullable().optional(),
      description: z.string().min(10).max(5000).optional(),
      goal_amount: z.number().min(100).max(10000000).optional(),
      category: z.string().trim().min(1).max(60).optional(),
      photo: z.string().nullable().optional(),
      gallery: z.array(z.string().url()).max(10).optional(),
      video_url: z.string().url().nullable().optional(),
      links: z
        .array(z.object({ label: z.string().trim().min(1).max(60), url: z.string().url().max(500) }))
        .max(10)
        .optional(),
      poc_verified: z.boolean().optional(),
      community_campaign: z.boolean().optional(),
    })
      .refine((d) => !(d.poc_verified && d.community_campaign), {
        message: "A campaign can be POC-Owned or a Community Campaign, not both.",
      })
      .parse(data);
  })


  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { id, poc_verified, community_campaign, ...rest } = data;

    // Section 2G — verification flags are only writable by the campaign's own
    // creator. The user-scoped client means RLS rejects any other writer, and we
    // additionally confirm ownership here before touching the badge fields.
    const updates: any = { ...rest };
    if (poc_verified !== undefined || community_campaign !== undefined) {
      const { data: profile } = await supabase
        .from("profiles").select("id").eq("user_id", context.userId).single();
      const { data: owned } = await supabase
        .from("campaigns").select("id, creator_id, moderation_status").eq("id", id).single();
      if (!profile || !owned || owned.creator_id !== profile.id) {
        throw new Error("You can only change verification on your own campaign.");
      }
      if (owned.moderation_status === "badge_removed") {
        throw new Error(
          "This campaign's badge was removed by our safety team. Contact safety@thecosign.app to appeal.",
        );
      }
      if (poc_verified !== undefined) updates.is_poc_verified = poc_verified;
      if (community_campaign !== undefined) updates.community_campaign = community_campaign;
    }

    const { data: campaign, error } = await supabase
      .from("campaigns")
      .update(updates)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return { campaign };

  });

export const deleteCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string }) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { error } = await supabase.from("campaigns").delete().eq("id", data.id);
    if (error) throw error;
    return { success: true };
  });


export const getMyCampaigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data: profile } = await supabase
      .from("profiles")
      .select("id")
      .eq("user_id", context.userId)
      .single();

    if (!profile) throw new Error("Profile not found");

    const { data, error } = await supabase
      .from("campaigns")
      .select("*")
      .eq("creator_id", profile.id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    return { campaigns: data ?? [] };
  });

export const getMyCampaign = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string }) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: campaign, error } = await supabase
      .from("campaigns")
      .select("*")
      .eq("id", data.id)
      .single();
    if (error) throw error;
    return { campaign };
  });


export const getMyProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Contact/payout columns are hidden from the authenticated role; read the caller's own row server-side.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("user_id", context.userId)
      .single();

    if (error) throw error;
    return { profile: data };
  });

export const updateProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: {
    name?: string;
    bio?: string;
    avatar_url?: string;
    role?: string;
  }) => {
    return z.object({
      name: z.string().min(1).max(100).optional(),
      bio: z.string().max(500).optional(),
      avatar_url: z.string().url().optional(),
      role: z.enum(["creator", "donor"]).optional(),
    }).parse(data);
  })
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: updated, error } = await supabase
      .from("profiles")
      .update(data)
      .eq("user_id", context.userId)
      .select("id");

    if (error) throw error;
    if (!updated?.length) {
      // Some older accounts never got a profile row; create it for the caller.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: insertError } = await supabaseAdmin
        .from("profiles")
        .insert({ user_id: context.userId, role: "donor", ...data, name: data.name ?? "Supporter" });
      if (insertError) throw insertError;
    }
    return { success: true };
  });

export const createDonation = createServerFn({ method: "POST" })
  .inputValidator((data: {
    campaign_id: string;
    amount: number;
    donor_name: string;
    donor_email: string;
    message?: string;
    is_anonymous?: boolean;
  }) => {
    return z.object({
      campaign_id: z.string().uuid(),
      amount: z.number().min(1).max(1000000),
      donor_name: z.string().min(1).max(100),
      donor_email: z.string().email().max(255),
      message: z.string().max(500).optional(),
      is_anonymous: z.boolean().optional(),
    }).parse(data);
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error: donationError } = await supabaseAdmin
      .from("donations")
      .insert({
        campaign_id: data.campaign_id,
        amount: data.amount,
        donor_name: data.donor_name,
        donor_email: data.donor_email,
        message: data.message,
        is_anonymous: data.is_anonymous ?? false,
      });

    if (donationError) throw donationError;

    const { data: campaign } = await supabaseAdmin
      .from("campaigns")
      .select("amount_raised, donor_count")
      .eq("id", data.campaign_id)
      .single();

    if (campaign) {
      await supabaseAdmin
        .from("campaigns")
        .update({
          amount_raised: Number(campaign.amount_raised) + data.amount,
          donor_count: (campaign.donor_count ?? 0) + 1,
        })
        .eq("id", data.campaign_id);
    }

    return { success: true };
  });
