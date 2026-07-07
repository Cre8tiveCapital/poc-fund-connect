import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getThread = createServerFn({ method: "GET" })
  .inputValidator((data: { campaign_id: string }) =>
    z.object({ campaign_id: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: comments, error } = await supabaseAdmin
      .from("campaign_comments")
      .select("*")
      .eq("campaign_id", data.campaign_id)
      .eq("is_hidden", false)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return { comments: comments ?? [] };
  });

export const postSupporterMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { campaign_id: string; body: string }) =>
    z
      .object({
        campaign_id: z.string().uuid(),
        body: z.string().trim().min(1).max(1000),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, name")
      .eq("user_id", context.userId)
      .single();
    if (!profile) throw new Error("Profile not found");
    const { error } = await supabase.from("campaign_comments").insert({
      campaign_id: data.campaign_id,
      author_id: profile.id,
      author_name: profile.name ?? "Supporter",
      body: data.body,
      kind: "supporter_message",
    });
    if (error) throw error;
    return { success: true };
  });

export const postCreatorUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { campaign_id: string; body: string }) =>
    z
      .object({
        campaign_id: z.string().uuid(),
        body: z.string().trim().min(1).max(2000),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, name")
      .eq("user_id", context.userId)
      .single();
    if (!profile) throw new Error("Profile not found");
    const { data: campaign, error: cErr } = await supabase
      .from("campaigns")
      .select("id, creator_id")
      .eq("id", data.campaign_id)
      .single();
    if (cErr) throw cErr;
    if (campaign.creator_id !== profile.id) throw new Error("Only the creator can post updates");
    const { error } = await supabase.from("campaign_comments").insert({
      campaign_id: data.campaign_id,
      author_id: profile.id,
      author_name: profile.name ?? "Creator",
      body: data.body,
      kind: "creator_update",
    });
    if (error) throw error;
    return { success: true };
  });

export const reportComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { comment_id: string; reason: string; note?: string }) =>
    z
      .object({
        comment_id: z.string().uuid(),
        reason: z.string().min(1).max(80),
        note: z.string().max(500).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: profile } = await supabase
      .from("profiles")
      .select("id")
      .eq("user_id", context.userId)
      .single();
    if (!profile) throw new Error("Profile not found");
    const { error } = await supabase.from("comment_reports").insert({
      comment_id: data.comment_id,
      reporter_id: profile.id,
      reason: data.reason,
      note: data.note,
    });
    if (error) throw error;
    return { success: true };
  });

export const reportBadge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { campaign_id: string; reason: string; note?: string }) =>
    z
      .object({
        campaign_id: z.string().uuid(),
        reason: z.string().min(1).max(80),
        note: z.string().max(500).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: profile } = await supabase
      .from("profiles")
      .select("id")
      .eq("user_id", context.userId)
      .single();
    if (!profile) throw new Error("Profile not found");
    const { error } = await supabase.from("badge_reports").insert({
      campaign_id: data.campaign_id,
      reporter_id: profile.id,
      reason: data.reason,
      note: data.note,
    });
    if (error) throw error;
    return { success: true };
  });
