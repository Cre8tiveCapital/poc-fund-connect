import { createFileRoute } from "@tanstack/react-router";

// Trigger monthly. Called via pg_cron POST with x-cron-secret header.
export const Route = createFileRoute("/api/public/cron/process-payouts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.CRON_SECRET;
        if (secret && request.headers.get("x-cron-secret") !== secret) {
          return new Response("Unauthorized", { status: 401 });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sendEmail } = await import("@/lib/email.server");

        const { data: rows } = await supabaseAdmin
          .from("referral_earnings")
          .select("id, referrer_user_id, earning_amount")
          .eq("paid_out", false);

        if (!rows || rows.length === 0) return Response.json({ processed: 0 });

        const byUser = new Map<string, { total: number; ids: string[] }>();
        rows.forEach((r: any) => {
          const cur = byUser.get(r.referrer_user_id) ?? { total: 0, ids: [] };
          cur.total += Number(r.earning_amount);
          cur.ids.push(r.id);
          byUser.set(r.referrer_user_id, cur);
        });

        let processed = 0;
        for (const [uid, v] of byUser) {
          if (v.total < 10) continue;
          await supabaseAdmin.from("referral_earnings")
            .update({ paid_out: true, payout_date: new Date().toISOString() })
            .in("id", v.ids);
          processed += 1;
          try {
            const { data: profile } = await supabaseAdmin
              .from("profiles").select("payout_email, name").eq("user_id", uid).maybeSingle();
            if (profile?.payout_email) {
              await sendEmail({
                to: profile.payout_email,
                subject: `Your Cosign payout: $${v.total.toFixed(2)}`,
                html: `<p>Your monthly Ripple Earnings payout of <strong>$${v.total.toFixed(2)}</strong> has been processed (${v.ids.length} events).</p>`,
              });
            }
          } catch (e) { console.warn("payout email failed", e); }
        }
        return Response.json({ processed });
      },
    },
  },
});
