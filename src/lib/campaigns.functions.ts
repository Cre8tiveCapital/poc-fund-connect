import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getCampaigns = createServerFn({ method: "GET" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("campaigns")
      .select(`
        *,
        creator:profiles!creator_id(id, name, avatar_url, is_poc_verified)
      `)
      .eq("status", "active")
      .eq("moderation_status", "approved")

      .order("created_at", { ascending: false });

    if (error) throw error;
    return { campaigns: data ?? [] };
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
        creator:profiles!creator_id(id, name, avatar_url, bio, is_poc_verified),
        donations(id, amount, donor_name, message, is_anonymous, created_at, status)
      `)
      .eq("id", data.id)
      .eq("status", "active")
      .single();

    if (error) throw error;
    if (!campaign) throw new Error("Campaign not found");
    return { campaign };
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
    links?: { label: string; url: string }[];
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
      donation_labels: z.array(z.string().trim().min(1).max(60)).max(5).optional(),
      links: z
        .array(z.object({ label: z.string().trim().min(1).max(60), url: z.string().url().max(500) }))
        .max(10)
        .optional(),
    }).parse(data);
  })

  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { moderateText } = await import("@/lib/moderation.server");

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
        donation_labels: data.donation_labels ?? [],
        moderation_status: mod.decision === "approved" ? "approved" : "pending",
        creator_id: profile.id,
      })
      .select()
      .single();

    if (error) throw error;

    await supabaseAdmin.from("moderation_log").insert({
      content_type: "campaign",
      content_id: campaign.id,
      content_text: `${data.title}\n\n${data.description}`.slice(0, 4000),
      ai_decision: mod.decision,
      ai_confidence: mod.confidence,
      ai_reason: mod.reason,
      author_user_id: context.userId,
    });

    return { campaign, pending: mod.decision !== "approved" };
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
    donation_labels?: string[];
    links?: { label: string; url: string }[];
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
      donation_labels: z.array(z.string().trim().min(1).max(60)).max(5).optional(),
      links: z
        .array(z.object({ label: z.string().trim().min(1).max(60), url: z.string().url().max(500) }))
        .max(10)
        .optional(),
    }).parse(data);
  })


  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { id, ...updates } = data;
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
    const { supabase } = context;
    const { data, error } = await supabase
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
    const { error } = await supabase
      .from("profiles")
      .update(data)
      .eq("user_id", context.userId);

    if (error) throw error;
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
