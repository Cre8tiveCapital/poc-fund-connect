import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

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
      .eq("is_visible", true)
      .order("created_at", { ascending: true })
      .limit(500);
    if (error) throw error;

    // "Viral Voice" badge next to the author's name.
    const authorIds = [...new Set((comments ?? []).map((c) => c.author_id).filter(Boolean))] as string[];
    const viralVoices = new Set<string>();
    if (authorIds.length) {
      const { data: profiles } = await supabaseAdmin
        .from("profiles")
        .select("user_id, viral_voice_at")
        .in("user_id", authorIds)
        .not("viral_voice_at", "is", null);
      for (const p of profiles ?? []) viralVoices.add(p.user_id);
    }

    return {
      comments: (comments ?? []).map((c) => ({
        ...c,
        // cosign_count is a denormalised counter maintained by a DB trigger.
        cosign_count: c.cosign_count ?? 0,
        author_is_viral_voice: c.author_id ? viralVoices.has(c.author_id) : false,
      })),
    };
  });

/** Cosigns the signed-in user has given on this campaign's thread. */
export const getMyCosigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { campaign_id: string }) =>
    z.object({ campaign_id: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: ids } = await supabaseAdmin
      .from("campaign_comments")
      .select("id")
      .eq("campaign_id", data.campaign_id);
    const commentIds = (ids ?? []).map((c) => c.id);
    if (!commentIds.length) return { cosigned: [] as string[] };
    const { data: rows } = await supabaseAdmin
      .from("comment_cosigns")
      .select("comment_id")
      .eq("user_id", context.userId)
      .in("comment_id", commentIds);
    return { cosigned: (rows ?? []).map((r) => r.comment_id) };
  });

export const toggleCosign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { comment_id: string }) =>
    z.object({ comment_id: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Anti-gaming: per-user like rate limit (admin-adjustable).
    const { data: settings } = await supabaseAdmin
      .from("platform_settings")
      .select("like_rate_limit_per_minute")
      .eq("id", 1)
      .maybeSingle();
    const limit = settings?.like_rate_limit_per_minute ?? 20;
    const since = new Date(Date.now() - 60_000).toISOString();
    const { count: recent } = await supabaseAdmin
      .from("cosign_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", context.userId)
      .gte("created_at", since);
    if ((recent ?? 0) >= limit) {
      throw new Error("You're cosigning very quickly — take a breather and try again in a minute.");
    }

    // Fraud-review metadata, using request signals the app already receives.
    let ip: string | null = null;
    let ua: string | null = null;
    try {
      const req = getRequest();
      ip =
        req.headers.get("cf-connecting-ip") ??
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        null;
      ua = req.headers.get("user-agent");
    } catch {
      /* headers unavailable — logging is best-effort */
    }

    const { data: existing } = await supabaseAdmin
      .from("comment_cosigns")
      .select("id")
      .eq("comment_id", data.comment_id)
      .eq("user_id", context.userId)
      .maybeSingle();

    if (existing) {
      await supabaseAdmin.from("comment_cosigns").delete().eq("id", existing.id);
      await supabaseAdmin.from("cosign_events").insert({
        comment_id: data.comment_id,
        user_id: context.userId,
        action: "uncosign",
        ip_address: ip,
        user_agent: ua,
      });
      return { cosigned: false };
    }
    const { error } = await supabaseAdmin
      .from("comment_cosigns")
      .insert({ comment_id: data.comment_id, user_id: context.userId });
    if (error) throw error;
    await supabaseAdmin.from("cosign_events").insert({
      comment_id: data.comment_id,
      user_id: context.userId,
      action: "cosign",
      ip_address: ip,
      user_agent: ua,
    });
    return { cosigned: true };
  });


async function moderateAndDecide(opts: {
  text: string;
  kind: string;
  authorUserId: string;
}) {
  const { moderateText } = await import("@/lib/moderation.server");
  const result = await moderateText(opts.text, opts.kind);
  return result;
}

async function logModeration(opts: {
  contentId: string | null;
  contentType: string;
  text: string;
  authorUserId: string;
  result: { decision: string; confidence: number; reason: string; categories: string[] };
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("moderation_log").insert({
    content_type: opts.contentType,
    content_id: opts.contentId,
    content_text: opts.text.slice(0, 4000),
    ai_decision: opts.result.decision,
    ai_confidence: opts.result.confidence,
    ai_reason: `${opts.result.reason}${opts.result.categories.length ? ` [${opts.result.categories.join(", ")}]` : ""}`,
    author_user_id: opts.authorUserId,
  });
}

const postSchema = z.object({
  campaign_id: z.string().uuid(),
  body: z.string().trim().min(1).max(1000),
  parent_comment_id: z.string().uuid().optional(),
});

export const postSupporterMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { campaign_id: string; body: string; parent_comment_id?: string }) =>
    postSchema.parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, name")
      .eq("user_id", context.userId)
      .single();
    if (!profile) throw new Error("Profile not found");

    // Section 7: max two levels of nesting — a reply, and a reply to that reply.
    if (data.parent_comment_id) {
      const { data: parent } = await supabase
        .from("campaign_comments")
        .select("id, parent_comment_id")
        .eq("id", data.parent_comment_id)
        .single();
      if (!parent) throw new Error("That comment no longer exists");
      if (parent.parent_comment_id) {
        const { data: grandparent } = await supabase
          .from("campaign_comments")
          .select("parent_comment_id")
          .eq("id", parent.parent_comment_id)
          .single();
        if (grandparent?.parent_comment_id) {
          throw new Error("Replies can only go two levels deep.");
        }
      }
    }



    const mod = await moderateAndDecide({
      text: data.body,
      kind: "community thread message",
      authorUserId: context.userId,
    });
    if (mod.decision === "rejected") {
      await logModeration({
        contentId: null,
        contentType: "comment",
        text: data.body,
        authorUserId: context.userId,
        result: mod,
      });
      throw new Error(
        "This message can't be posted because it appears to break our community rules. You can appeal from the Trust & Safety page.",
      );
    }

    const visible = mod.decision === "approved";
    const { data: inserted, error } = await supabase
      .from("campaign_comments")
      .insert({
        campaign_id: data.campaign_id,
        author_id: context.userId,
        author_name: profile.name ?? "Supporter",
        body: data.body,
        kind: "supporter_message",
        parent_comment_id: data.parent_comment_id ?? null,
        is_visible: visible,
      })
      .select("id")
      .single();
    if (error) throw error;

    await logModeration({
      contentId: inserted.id,
      contentType: "comment",
      text: data.body,
      authorUserId: context.userId,
      result: mod,
    });

    return { success: true, pending: !visible };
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

    const mod = await moderateAndDecide({
      text: data.body,
      kind: "creator update",
      authorUserId: context.userId,
    });
    if (mod.decision === "rejected") {
      await logModeration({
        contentId: null,
        contentType: "comment",
        text: data.body,
        authorUserId: context.userId,
        result: mod,
      });
      throw new Error("This update can't be posted because it appears to break our community rules.");
    }

    const { data: inserted, error } = await supabase
      .from("campaign_comments")
      .insert({
        campaign_id: data.campaign_id,
        author_id: context.userId,
        author_name: profile.name ?? "Creator",
        body: data.body,
        kind: "creator_update",
        is_visible: mod.decision === "approved",
      })
      .select("id")
      .single();
    if (error) throw error;

    await logModeration({
      contentId: inserted.id,
      contentType: "comment",
      text: data.body,
      authorUserId: context.userId,
      result: mod,
    });

    return { success: true, pending: mod.decision !== "approved" };
  });

/** Creator pins/unpins a message in their own campaign thread. */
export const togglePinComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { comment_id: string; pinned: boolean }) =>
    z.object({ comment_id: z.string().uuid(), pinned: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: profile } = await supabase
      .from("profiles")
      .select("id")
      .eq("user_id", context.userId)
      .single();
    if (!profile) throw new Error("Profile not found");

    const { data: comment, error: cErr } = await supabase
      .from("campaign_comments")
      .select("id, campaign_id")
      .eq("id", data.comment_id)
      .single();
    if (cErr) throw cErr;

    const { data: campaign } = await supabase
      .from("campaigns")
      .select("creator_id")
      .eq("id", comment.campaign_id)
      .single();
    if (!campaign || campaign.creator_id !== profile.id) {
      throw new Error("Only the campaign creator can pin messages");
    }

    const { error } = await supabase
      .from("campaign_comments")
      .update({ is_pinned: data.pinned })
      .eq("id", data.comment_id);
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
      reporter_id: context.userId,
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
        reason: z.enum(["Misrepresentation", "Spam", "Other"]),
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
      reporter_id: context.userId,
      reason: data.reason,
      note: data.note,
    });
    if (error) throw error;

    // Server-side escalation: three or more open reports alert Trust & Safety.
    // badge_report_count itself is maintained atomically by a database trigger.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: reports } = await supabaseAdmin
      .from("badge_reports")
      .select("reason, note, created_at, status")
      .eq("campaign_id", data.campaign_id);
    const open = (reports ?? []).filter((r: any) => r.status !== "dismissed");

    if (open.length >= 3) {
      const { data: campaign } = await supabaseAdmin
        .from("campaigns")
        .select("id, title, creator_id")
        .eq("id", data.campaign_id)
        .single();
      if (campaign) {
        const { sendEmail } = await import("@/lib/email.server");
        const rows = open
          .map(
            (r: any) =>
              `<li><strong>${r.reason}</strong>${r.note ? ` — ${String(r.note).slice(0, 500)}` : ""}</li>`,
          )
          .join("");
        const result = await sendEmail({
          to: "safety@thecosign.app",
          subject: `Badge Report Alert: Campaign ${campaign.title} has received 3 or more reports`,
          html: `<p>A campaign badge has reached the report threshold.</p>
            <p><strong>Campaign ID:</strong> ${campaign.id}<br/>
            <strong>Title:</strong> ${campaign.title}<br/>
            <strong>Creator ID:</strong> ${campaign.creator_id}<br/>
            <strong>Total open reports:</strong> ${open.length}</p>
            <p><strong>Reasons and notes:</strong></p><ul>${rows}</ul>
            <p><a href="https://thecosign.app/admin">Open the admin panel</a></p>`,
        }).catch((e) => ({ sent: false, reason: String(e?.message ?? e) }));
        // Record every safety-alert attempt so escalation is auditable even if delivery fails.
        await supabaseAdmin.from("audit_log").insert({
          event_type: "badge_report_safety_alert",
          subject_type: "campaign",
          subject_id: campaign.id,
          actor_id: context.userId,
          details: { open_reports: open.length, ...result },
        });
      }
    }

    return { success: true };
  });

