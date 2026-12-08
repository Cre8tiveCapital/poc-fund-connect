import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const SAFETY_INBOX = "admin@thecosign.app";

async function assertAdmin(context: any) {
  const { data: ok } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!ok) throw new Error("Forbidden");
}

async function lookupUser(admin: any, userId: string | null) {
  if (!userId) return { email: null as string | null, name: null as string | null, created_at: null as string | null };
  const { data: profile } = await admin
    .from("profiles")
    .select("name, created_at")
    .eq("user_id", userId)
    .maybeSingle();
  let email: string | null = null;
  try {
    const { data } = await admin.auth.admin.getUserById(userId);
    email = data?.user?.email ?? null;
  } catch {
    email = null;
  }
  return { email, name: profile?.name ?? null, created_at: profile?.created_at ?? null };
}

/**
 * Section 1 + Section 4: generate seven labels for the seven preset amounts,
 * then silently swap any label that fails moderation for a neutral fallback.
 */
export const generateDonationLabels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { title: string; description?: string; category?: string }) =>
    z
      .object({
        title: z.string().trim().min(1).max(120),
        description: z.string().trim().max(5000).optional(),
        category: z.string().trim().max(50).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { generateLabels, moderateText, FALLBACK_LABELS, PRESET_AMOUNTS } = await import(
      "@/lib/moderation.server"
    );
    const raw = await generateLabels(data);
    if (raw.length !== 7) {
      return { labels: [] as string[], amounts: [...PRESET_AMOUNTS], signature: null, signed_title: data.title };
    }

    const checked = await Promise.all(
      raw.map(async (label, i) => {
        const res = await moderateText(label, "donation_label");
        return res.decision === "approved" ? label : FALLBACK_LABELS[i];
      }),
    );
    // Signed so createCampaign can tell this set really came from here.
    const { signLabels } = await import("@/lib/label-signature.server");
    const signature = await signLabels({ userId: context.userId, title: data.title, labels: checked });
    return { labels: checked, amounts: [...PRESET_AMOUNTS], signature, signed_title: data.title };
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

/**
 * Section 4: moderate an uploaded campaign image. On REJECT the object is
 * deleted from storage and the creator is emailed an invitation to re-upload.
 */
export const moderateImageUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { image_url: string; storage_path?: string; campaign_id?: string }) =>
    z
      .object({
        image_url: z.string().url(),
        storage_path: z.string().max(400).optional(),
        campaign_id: z.string().uuid().optional(),
      })
      .parse(data),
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
      ...(result.decision === "rejected"
        ? { admin_decision: "rejected", decided_at: new Date().toISOString() }
        : {}),
    });

    if (result.decision === "rejected") {
      if (data.storage_path) {
        await supabaseAdmin.storage.from("campaign-photos").remove([data.storage_path]);
      }
      if (data.campaign_id) {
        await supabaseAdmin.from("campaigns").update({ photo: null }).eq("id", data.campaign_id);
      }
      const { sendEmail } = await import("@/lib/email.server");
      const who = await lookupUser(supabaseAdmin, context.userId);
      if (who.email) {
        await sendEmail({
          to: who.email,
          subject: "Your campaign photo was removed",
          html: `<p>Hi${who.name ? ` ${who.name}` : ""},</p>
            <p>The photo you uploaded didn't meet our community guidelines, so we removed it before your campaign went live.</p>
            <p><strong>Why:</strong> ${result.reason || "The image was flagged by our automated safety check."}</p>
            <p>You can upload a replacement image any time from your campaign editor. If you believe this was a mistake, you can
            <a href="https://thecosign.app/appeal">submit an appeal</a>.</p>`,
        });
      }
    } else if (result.decision === "flagged" && data.campaign_id) {
      await supabaseAdmin
        .from("campaigns")
        .update({ moderation_status: "pending" })
        .eq("id", data.campaign_id);
    }

    return result;
  });

/** Section 4: moderate a display name on signup or profile rename. */
export const moderateProfileName = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { name: string }) => z.object({ name: z.string().trim().min(1).max(100) }).parse(data))
  .handler(async ({ data, context }) => {
    const { moderateText } = await import("@/lib/moderation.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await moderateText(data.name, "profile_name");
    if (result.decision !== "approved") {
      await supabaseAdmin.from("moderation_log").insert({
        content_type: "profile_name",
        content_text: data.name,
        ai_decision: result.decision,
        ai_confidence: result.confidence,
        ai_reason: result.reason,
        author_user_id: context.userId,
      });
    }
    return result;
  });

/** Admin: pending moderation queue (AI flagged, no admin decision yet). */
export const adminModerationQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Section 5: oldest first so nothing rots at the bottom of the queue.
    const { data: queue } = await supabaseAdmin
      .from("moderation_log")
      .select("*")
      .is("admin_decision", null)
      .neq("ai_decision", "approved")
      .order("created_at", { ascending: true })
      .limit(100);

    const authorIds = Array.from(
      new Set((queue ?? []).map((q) => q.author_user_id).filter(Boolean) as string[]),
    );
    const { data: authors } = authorIds.length
      ? await supabaseAdmin.from("profiles").select("user_id, name, created_at").in("user_id", authorIds)
      : { data: [] as any[] };
    const authorMap = new Map((authors ?? []).map((a: any) => [a.user_id, a]));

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

    return {
      queue: (queue ?? []).map((q) => ({
        ...q,
        author_name: authorMap.get(q.author_user_id ?? "")?.name ?? "Unknown",
        author_since: authorMap.get(q.author_user_id ?? "")?.created_at ?? null,
      })),
      stats,
    };
  });

/**
 * Section 8: live moderation analytics for the current month.
 */
export const adminModerationAnalytics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

    const { data: logs } = await supabaseAdmin
      .from("moderation_log")
      .select("*")
      .gte("created_at", monthStart)
      .order("created_at", { ascending: false })
      .limit(2000);
    const rows = logs ?? [];

    const byType: Record<string, { total: number; approved: number; approvalRate: number }> = {};
    for (const r of rows) {
      const t = r.content_type ?? "unknown";
      byType[t] ??= { total: 0, approved: 0, approvalRate: 0 };
      byType[t].total += 1;
      if ((r.admin_decision ?? r.ai_decision) === "approved") byType[t].approved += 1;
    }
    for (const t of Object.keys(byType)) {
      byType[t].approvalRate = byType[t].total
        ? Math.round((byType[t].approved / byType[t].total) * 100)
        : 0;
    }

    const confidences = rows.map((r) => Number(r.ai_confidence)).filter((n) => !Number.isNaN(n));
    const avgConfidence = confidences.length
      ? Math.round((confidences.reduce((a, b) => a + b, 0) / confidences.length) * 100)
      : 0;

    const escalated = rows.filter((r) => r.ai_decision !== "approved").length;
    const overrideRows = rows.filter(
      (r) => r.admin_decision === "approved" && r.ai_decision !== "approved",
    );

    const overrideUserIds = Array.from(
      new Set(overrideRows.slice(0, 10).map((r) => r.admin_user_id).filter(Boolean) as string[]),
    );
    const { data: admins } = overrideUserIds.length
      ? await supabaseAdmin.from("profiles").select("user_id, name").in("user_id", overrideUserIds)
      : { data: [] as any[] };
    const adminMap = new Map((admins ?? []).map((a: any) => [a.user_id, a.name]));

    const { data: appeals } = await supabaseAdmin
      .from("content_appeals")
      .select("admin_decision, created_at")
      .gte("created_at", monthStart);
    const appealRows = appeals ?? [];
    const decidedAppeals = appealRows.filter((a) => a.admin_decision);
    const appealApprovalRate = decidedAppeals.length
      ? Math.round(
          (decidedAppeals.filter((a) => a.admin_decision === "overturned").length / decidedAppeals.length) * 100,
        )
      : 0;

    const totalDecided = rows.filter((r) => r.admin_decision).length;
    const overrideRate = totalDecided ? Math.round((overrideRows.length / totalDecided) * 100) : 0;

    return {
      monthStart,
      totalModerated: rows.length,
      byType,
      overallApprovalRate: rows.length
        ? Math.round(
            (rows.filter((r) => (r.admin_decision ?? r.ai_decision) === "approved").length / rows.length) * 100,
          )
        : 0,
      avgConfidence,
      escalated,
      overrideCount: overrideRows.length,
      overrideRate,
      appealsReceived: appealRows.length,
      appealApprovalRate,
      recentOverrides: overrideRows.slice(0, 10).map((r) => ({
        id: r.id,
        content_type: r.content_type,
        content_text: r.content_text,
        ai_reason: r.ai_reason,
        decided_at: r.decided_at,
        admin_name: adminMap.get(r.admin_user_id ?? "") ?? "Admin",
      })),
    };
  });

/**
 * Section 5: accounts with 3+ rejections in the last 24 hours.
 * Surfaced for a human decision — never auto-restricted.
 */
export const adminFlaggedAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data: rejects } = await supabaseAdmin
      .from("moderation_log")
      .select("author_user_id, content_type, content_text, ai_reason, decided_at, created_at")
      .eq("admin_decision", "rejected")
      .gte("created_at", since)
      .limit(500);

    const grouped = new Map<string, any[]>();
    for (const r of rejects ?? []) {
      if (!r.author_user_id) continue;
      grouped.set(r.author_user_id, [...(grouped.get(r.author_user_id) ?? []), r]);
    }
    const flaggedIds = [...grouped.entries()].filter(([, v]) => v.length >= 3).map(([k]) => k);
    if (!flaggedIds.length) return { accounts: [] };

    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("user_id, name, created_at")
      .in("user_id", flaggedIds);
    const pMap = new Map((profiles ?? []).map((p: any) => [p.user_id, p]));

    return {
      accounts: flaggedIds.map((id) => ({
        user_id: id,
        name: pMap.get(id)?.name ?? "Unknown",
        account_created_at: pMap.get(id)?.created_at ?? null,
        rejection_count: grouped.get(id)!.length,
        items: grouped.get(id)!,
      })),
    };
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
    const { sendEmail } = await import("@/lib/email.server");

    const { data: log, error } = await supabaseAdmin
      .from("moderation_log")
      .select("*")
      .eq("id", data.log_id)
      .single();
    if (error) throw error;

    const approved = data.decision === "approved";

    // A custom donation label: flip the matching entry on its campaign.
    if (log.content_type === "donation_label" && log.campaign_id && log.label_position !== null) {
      const { applyLabelDecision } = await import("@/lib/label-display");
      const { data: target } = await supabaseAdmin
        .from("campaigns")
        .select("pending_labels")
        .eq("id", log.campaign_id)
        .maybeSingle();
      const next = applyLabelDecision(target?.pending_labels, log.id, log.label_position, data.decision);
      if (next.matched) {
        const { error: labelError } = await supabaseAdmin
          .from("campaigns")
          .update({ pending_labels: next.labels as Json })
          .eq("id", log.campaign_id);
        if (labelError) throw labelError;
      }
    }

    if (log.content_id) {
      if (log.content_type === "comment" || log.content_type === "creator_update") {
        await supabaseAdmin
          .from("campaign_comments")
          .update({ is_visible: approved, is_hidden: !approved })
          .eq("id", log.content_id);
      } else if (
        log.content_type === "campaign" ||
        log.content_type === "campaign_title" ||
        log.content_type === "campaign_description" ||
        log.content_type === "campaign_image" ||
        log.content_type === "external_link"
      ) {
        await supabaseAdmin
          .from("campaigns")
          .update({ moderation_status: approved ? "approved" : "rejected" })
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

    if (!approved) {
      const who = await lookupUser(supabaseAdmin, log.author_user_id);
      const reason = log.ai_reason || "It didn't meet our community guidelines.";
      const body = `<p><strong>Content type:</strong> ${log.content_type}</p>
        <p><strong>Reason:</strong> ${reason}</p>
        <blockquote style="border-left:3px solid #eaeaea;margin:12px 0;padding:4px 12px;color:#555;">${String(
          log.content_text ?? "",
        ).slice(0, 500)}</blockquote>`;

      if (who.email) {
        await sendEmail({
          to: who.email,
          subject: "Content removed from Cosign",
          html: `<p>Hi${who.name ? ` ${who.name}` : ""},</p>
            <p>A moderator reviewed your submission and removed it from Cosign.</p>
            ${body}
            <p>If you think we got this wrong, you can <a href="https://thecosign.app/appeal">submit an appeal</a>.</p>`,
        });
      }

      // Internal copy of every rejection.
      await sendEmail({
        to: SAFETY_INBOX,
        subject: `Content removed from Cosign — ${log.content_type}`,
        html: `<p>Rejection logged.</p><p><strong>User:</strong> ${who.name ?? "Unknown"} (${
          who.email ?? log.author_user_id ?? "unknown"
        })</p>${body}`,
      });

      // Rate-limit escalation: 3+ rejections inside 24h.
      if (log.author_user_id) {
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const { data: recentRejects } = await supabaseAdmin
          .from("moderation_log")
          .select("content_type, content_text, ai_reason")
          .eq("author_user_id", log.author_user_id)
          .eq("admin_decision", "rejected")
          .gte("created_at", since);
        if ((recentRejects?.length ?? 0) >= 3) {
          await sendEmail({
            to: SAFETY_INBOX,
            subject: `Flagged account: ${who.name ?? log.author_user_id}`,
            html: `<p><strong>${who.name ?? "Unknown"}</strong> has ${recentRejects!.length} pieces of content
              rejected in the last 24 hours.</p>
              <p><strong>Account created:</strong> ${who.created_at ?? "unknown"}</p>
              <ul>${recentRejects!
                .map(
                  (r) =>
                    `<li>${r.content_type}: ${String(r.content_text ?? "").slice(0, 160)} — ${r.ai_reason ?? ""}</li>`,
                )
                .join("")}</ul>
              <p>No automatic restriction has been applied. Review in the admin panel.</p>`,
          });
        }
      }
    }

    return { success: true };
  });

/** Section 6: submit an appeal for removed content. */
export const submitAppeal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { content_type: string; content_description: string; appeal_reason: string }) =>
    z
      .object({
        content_type: z.enum(["Campaign", "Comment", "Creator Update", "Profile Name", "Photo"]),
        content_description: z.string().trim().min(1).max(500),
        appeal_reason: z.string().trim().min(10).max(500),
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

/** Users see their own appeal history. */
export const myAppeals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("content_appeals")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20);
    return { appeals: data ?? [] };
  });

/** Admin: list appeals, oldest pending first. */
export const adminListAppeals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("content_appeals")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(100);

    const ids = Array.from(new Set((data ?? []).map((a) => a.user_id).filter(Boolean) as string[]));
    const { data: profiles } = ids.length
      ? await supabaseAdmin.from("profiles").select("user_id, name").in("user_id", ids)
      : { data: [] as any[] };
    const nameMap = new Map((profiles ?? []).map((p: any) => [p.user_id, p.name]));

    return {
      appeals: (data ?? []).map((a) => ({ ...a, user_name: nameMap.get(a.user_id ?? "") ?? "Unknown" })),
    };
  });

/** Section 6: decide an appeal — restores content on approval and emails the user. */
export const adminDecideAppeal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { appeal_id: string; decision: "upheld" | "overturned" }) =>
    z.object({ appeal_id: z.string().uuid(), decision: z.enum(["upheld", "overturned"]) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendEmail } = await import("@/lib/email.server");

    const { data: appeal, error: readErr } = await supabaseAdmin
      .from("content_appeals")
      .select("*")
      .eq("id", data.appeal_id)
      .single();
    if (readErr) throw readErr;

    const decidedAt = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from("content_appeals")
      .update({ admin_decision: data.decision, admin_user_id: context.userId, decided_at: decidedAt })
      .eq("id", data.appeal_id);
    if (error) throw error;

    const who = await lookupUser(supabaseAdmin, appeal.user_id);

    if (data.decision === "overturned") {
      // Restore the user's most recent rejected item of the appealed type.
      const typeMap: Record<string, string[]> = {
        Campaign: ["campaign", "campaign_title", "campaign_description"],
        Comment: ["comment"],
        "Creator Update": ["creator_update"],
        "Profile Name": ["profile_name"],
        Photo: ["campaign_image"],
      };
      const types = typeMap[appeal.content_type] ?? [];
      const { data: target } = types.length
        ? await supabaseAdmin
            .from("moderation_log")
            .select("*")
            .eq("author_user_id", appeal.user_id)
            .eq("admin_decision", "rejected")
            .in("content_type", types)
            .order("decided_at", { ascending: false })
            .limit(1)
            .maybeSingle()
        : { data: null as any };

      if (target) {
        if (target.content_id) {
          if (target.content_type === "comment" || target.content_type === "creator_update") {
            await supabaseAdmin
              .from("campaign_comments")
              .update({ is_visible: true, is_hidden: false })
              .eq("id", target.content_id);
          } else {
            await supabaseAdmin
              .from("campaigns")
              .update({ moderation_status: "approved" })
              .eq("id", target.content_id);
          }
        }
        await supabaseAdmin
          .from("moderation_log")
          .update({ admin_decision: "approved", admin_user_id: context.userId, decided_at: decidedAt })
          .eq("id", target.id);
      }

      if (who.email) {
        await sendEmail({
          to: who.email,
          subject: "Your appeal was approved",
          html: `<p>Hi${who.name ? ` ${who.name}` : ""},</p>
            <p>We reviewed your appeal and agreed with you — your ${String(
              appeal.content_type,
            ).toLowerCase()} has been restored and is visible on Cosign again.</p>
            <p>Thanks for pushing back. It helps us keep the filter honest.</p>`,
        });
      }
    } else if (who.email) {
      await sendEmail({
        to: who.email,
        subject: "Your appeal decision from Cosign",
        html: `<p>Hi${who.name ? ` ${who.name}` : ""},</p>
          <p>We reviewed your appeal and the original decision stands — the content remains removed.</p>
          <p>This was the final review for that specific piece of content, so no further appeals are available for it.
          You're welcome to post new content that follows our community guidelines.</p>`,
      });
    }

    return { success: true };
  });

/**
 * Step 4: regenerate the seven AI donation button labels for an existing
 * campaign the caller owns. Used by the Creator Dashboard for campaigns that
 * were published before labels shipped (donation_labels null or empty).
 */
export const regenerateCampaignLabels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { campaign_id: string }) =>
    z.object({ campaign_id: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { generateLabels, moderateText, logLabelFailure, FALLBACK_LABELS } = await import(
      "@/lib/moderation.server"
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Label columns are writable by the service role only (database trigger),
    // so ownership is checked here instead of by RLS.
    // Every failure here is logged and returned as "no labels": the creator
    // never sees an error and the campaign keeps the labels it already has.
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("user_id", context.userId)
      .maybeSingle();
    const { data: campaign, error } = await supabaseAdmin
      .from("campaigns")
      .select("id, title, description, category, creator_id")
      .eq("id", data.campaign_id)
      .maybeSingle();
    if (error || !campaign) {
      logLabelFailure("campaign_lookup_failed", error?.message ?? "campaign not found");
      return { labels: [] as string[] };
    }
    if (!profile || campaign.creator_id !== profile.id) {
      logLabelFailure("campaign_lookup_failed", "caller does not own this campaign");
      return { labels: [] as string[] };
    }

    const raw = await generateLabels({
      title: campaign.title,
      description: campaign.description ?? undefined,
      category: campaign.category ?? undefined,
    });
    if (raw.length !== 7) return { labels: [] as string[] };

    const checked = await Promise.all(
      raw.map(async (label, i) => {
        const res = await moderateText(label, "donation_label");
        return res.decision === "approved" ? label : FALLBACK_LABELS[i];
      }),
    );

    const { error: updateError } = await supabaseAdmin
      .from("campaigns")
      .update({ donation_labels: checked })
      .eq("id", data.campaign_id)
      .eq("creator_id", profile.id);
    if (updateError) {
      logLabelFailure("save_failed", updateError.message);
      return { labels: [] as string[] };
    }

    return { labels: checked };
  });
