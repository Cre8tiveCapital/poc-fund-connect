import { createFileRoute } from "@tanstack/react-router";

// Flushes batched creator notifications for new supporter comments.
// Send one email per campaign whose oldest pending comment is >= 15 minutes old.
// Schedule via pg_cron every 5 minutes:
//   POST /api/public/cron/send-comment-digests  with header  x-cron-secret: $CRON_SECRET
export const Route = createFileRoute("/api/public/cron/send-comment-digests")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.CRON_SECRET;
        if (!secret) return new Response("CRON_SECRET not configured", { status: 500 });
        if (request.headers.get("x-cron-secret") !== secret) {
          return new Response("Unauthorized", { status: 401 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sendEmail } = await import("@/lib/email.server");

        const cutoffIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();

        const { data: due } = await supabaseAdmin
          .from("pending_comment_digests")
          .select("campaign_id, first_pending_at, pending_count")
          .lte("first_pending_at", cutoffIso)
          .gt("pending_count", 0);

        if (!due || due.length === 0) return Response.json({ sent: 0 });

        let sent = 0;
        let skipped = 0;

        for (const row of due) {
          const { data: campaign } = await supabaseAdmin
            .from("campaigns")
            .select("id, title, creator_id")
            .eq("id", row.campaign_id)
            .maybeSingle();
          if (!campaign?.creator_id) {
            await clear(supabaseAdmin, row.campaign_id);
            skipped += 1;
            continue;
          }

          const { data: creator } = await supabaseAdmin
            .from("profiles")
            .select("user_id, name")
            .eq("id", campaign.creator_id)
            .maybeSingle();
          if (!creator?.user_id) {
            await clear(supabaseAdmin, row.campaign_id);
            skipped += 1;
            continue;
          }

          const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(creator.user_id);
          const email = authUser?.user?.email;
          if (!email) {
            await clear(supabaseAdmin, row.campaign_id);
            skipped += 1;
            continue;
          }

          const { data: recent } = await supabaseAdmin
            .from("campaign_comments")
            .select("author_name, body, created_at")
            .eq("campaign_id", row.campaign_id)
            .eq("kind", "supporter_message")
            .eq("is_hidden", false)
            .gte("created_at", row.first_pending_at as string)
            .order("created_at", { ascending: true })
            .limit(10);

          const items = (recent ?? [])
            .map(
              (c) =>
                `<div style="border-left:3px solid #e2a72b;padding:8px 12px;margin:8px 0;background:#faf7f2;border-radius:4px;">
                  <div style="font-weight:600;">${escapeHtml(c.author_name)}</div>
                  <div style="color:#333;">${escapeHtml(c.body)}</div>
                </div>`,
            )
            .join("");

          const n = row.pending_count;
          try {
            await sendEmail({
              to: email,
              subject: `${n} new message${n === 1 ? "" : "s"} on ${campaign.title}`,
              html: `<h2>You have new messages of support</h2>
                <p>Hi ${escapeHtml(creator.name ?? "there")},</p>
                <p><strong>${n}</strong> supporter${n === 1 ? " has" : "s have"} posted on <strong>${escapeHtml(campaign.title)}</strong>.</p>
                ${items}
                <p><a href="https://thecosign.app/campaigns/${campaign.id}" style="color:#e2a72b;">View the full thread →</a></p>`,
            });
            sent += 1;
          } catch (e) {
            console.warn("[comment-digest] send failed", campaign.id, e);
          }

          await clear(supabaseAdmin, row.campaign_id);
        }

        return Response.json({ sent, skipped });
      },
    },
  },
});

async function clear(admin: any, campaignId: string) {
  await admin
    .from("pending_comment_digests")
    .update({
      first_pending_at: null,
      pending_count: 0,
      last_notified_at: new Date().toISOString(),
    })
    .eq("campaign_id", campaignId);
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
