import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(context: any) {
  const { data: ok } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!ok) throw new Error("Forbidden");
}

/** Generate AI donation button labels for a campaign draft. */
export const generateDonationLabels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { title: string; description: string; category: string }) =>
    z
      .object({
        title: z.string().trim().min(1).max(120),
        description: z.string().trim().min(10).max(5000),
        category: z.string().trim().min(1).max(50),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { generateLabels } = await import("@/lib/moderation.server");
    const labels = await generateLabels(data);
    return { labels };
  });

/** Moderate arbitrary text and log the result. Returns the decision. */
export const moderateContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { text: string; content_type: string; content_id?: string }) =>
    z
      .object({
        text: z.string().trim().min(1).max(6000),
        content_type: z.string().min(1).max(40),
        content_id: z.string().uuid().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { moderateText } = await import("@/lib/moderation.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await moderateText(data.text, data.content_type);
    await supabaseAdmin.from("moderation_log").insert({
      content_type: data.content_type,
      content_id: data.content_id ?? null,
      content_text: data.text.slice(0, 4000),
      ai_decision: result.decision,
      ai_confidence: result.confidence,
      ai_reason: `${result.reason}${result.categories.length ? ` [${result.categories.join(", ")}]` : ""}`,
      author_user_id: context.userId,
    });
    return result;
  });

/** Moderate an uploaded campaign image. */
export const moderateImageUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { image_url: string; campaign_id?: string }) =>
    z.object({ image_url: z.string().url(), campaign_id: z.string().uuid().optional() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { moderateImage } = await import("@/lib/moderation.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await moderateImage(data.image_url);
    await supabaseAdmin.from("moderation_log").insert({
      content_type: "campaign_image",
      content_id: data.campaign_id ?? null,
      content_text: data.image_url,
      ai_decision: result.decision,
      ai_confidence: result.confidence,
      ai_reason: result.reason,
      author_user_id: context.userId,
    });
    return result;
  });

/** Admin: pending moderation queue (AI flagged, no admin decision yet). */
export const adminModerationQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: queue } = await supabaseAdmin
      .from("moderation_log")
      .select("*")
      .is("admin_decision", null)
      .neq("ai_decision", "approved")
      .order("created_at", { ascending: false })
      .limit(100);

    const { data: recent } = await supabaseAdmin
      .from("moderation_log")
      .select("ai_decision, admin_decision, created_at")
      .order("created_at", { ascending: false })
      .limit(500);

    const stats = {
      total: recent?.length ?? 0,
      approved: (recent ?? []).filter((r) => r.ai_decision === "approved").length,
      flagged: (recent ?? []).filter((r) => r.ai_decision === "flagged").length,
      rejected: (recent ?? []).filter((r) => r.ai_decision === "rejected").length,
      overridden: (recent ?? []).filter((r) => r.admin_decision && r.admin_decision !== r.ai_decision).length,
    };

    return { queue: queue ?? [], stats };
  });

/** Admin: approve or reject a queued item; applies the effect to the content. */
export const adminModerationDecision = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { log_id: string; decision: "approved" | "rejected" }) =>
    z.object({ log_id: z.string().uuid(), decision: z.enum(["approved", "rejected"]) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: log, error } = await supabaseAdmin
      .from("moderation_log")
      .select("*")
      .eq("id", data.log_id)
      .single();
    if (error) throw error;

    if (log.content_id) {
      if (log.content_type === "comment") {
        await supabaseAdmin
          .from("campaign_comments")
          .update({ is_visible: data.decision === "approved", is_hidden: data.decision !== "approved" })
          .eq("id", log.content_id);
      } else if (log.content_type === "campaign" || log.content_type === "campaign_image") {
        await supabaseAdmin
          .from("campaigns")
          .update({ moderation_status: data.decision === "approved" ? "approved" : "rejected" })
          .eq("id", log.content_id);
      }
    }

    await supabaseAdmin
      .from("moderation_log")
      .update({
        admin_decision: data.decision,
        admin_user_id: context.userId,
        decided_at: new Date().toISOString(),
      })
      .eq("id", data.log_id);

    return { success: true };
  });

/** Submit an appeal for removed content. */
export const submitAppeal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { content_type: string; content_description: string; appeal_reason: string }) =>
    z
      .object({
        content_type: z.string().min(1).max(40),
        content_description: z.string().trim().min(1).max(300),
        appeal_reason: z.string().trim().min(10).max(1500),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { error } = await supabase.from("content_appeals").insert({
      user_id: context.userId,
      content_type: data.content_type,
      content_description: data.content_description,
      appeal_reason: data.appeal_reason,
    });
    if (error) throw error;
    return { success: true };
  });

/** Admin: list appeals. */
export const adminListAppeals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("content_appeals")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    return { appeals: data ?? [] };
  });

/** Admin: decide an appeal. */
export const adminDecideAppeal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { appeal_id: string; decision: "upheld" | "overturned" }) =>
    z.object({ appeal_id: z.string().uuid(), decision: z.enum(["upheld", "overturned"]) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("content_appeals")
      .update({
        admin_decision: data.decision,
        admin_user_id: context.userId,
        decided_at: new Date().toISOString(),
      })
      .eq("id", data.appeal_id);
    if (error) throw error;
    return { success: true };
  });
