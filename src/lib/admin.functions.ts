import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const isAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .rpc("has_role", { _user_id: context.userId, _role: "admin" });
    return { isAdmin: !!data };
  });

async function requireAdmin(context: { userId: string; supabase: any }) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId, _role: "admin",
  });
  if (!data) throw new Error("Forbidden");
}

export const adminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [{ data: earn }, { data: settings }, { count: codeCount }, { data: profiles }, { data: grants }] = await Promise.all([
      supabaseAdmin.from("referral_earnings").select("referrer_user_id, tier, earning_amount, donation_amount, paid_out, created_at"),
      supabaseAdmin.from("platform_settings").select("*").eq("id", 1).maybeSingle(),
      supabaseAdmin.from("referral_codes").select("id", { count: "exact", head: true }),
      supabaseAdmin.from("profiles").select("id, user_id, name, founding_cosigner, founding_cosigner_rate, is_nominator, avatar_url"),
      supabaseAdmin.from("grants").select("id, amount, approved_at, campaigns:campaign_id(title)").order("approved_at", { ascending: false }).limit(20),
    ]);

    const list: any[] = earn ?? [];
    const paidOut = list.filter((r) => r.paid_out).reduce((s, r) => s + Number(r.earning_amount), 0);
    const pending = list.filter((r) => !r.paid_out).reduce((s, r) => s + Number(r.earning_amount), 0);

    // Aggregate by referrer
    const byReferrer = new Map<string, { earnings: number; volume: number }>();
    list.forEach((r) => {
      const cur = byReferrer.get(r.referrer_user_id) ?? { earnings: 0, volume: 0 };
      cur.earnings += Number(r.earning_amount);
      cur.volume += Number(r.donation_amount);
      byReferrer.set(r.referrer_user_id, cur);
    });
    const profileMap = new Map((profiles ?? []).map((p: any) => [p.user_id, p]));
    const topByEarnings = [...byReferrer.entries()]
      .sort((a, b) => b[1].earnings - a[1].earnings).slice(0, 10)
      .map(([uid, v]) => ({ user_id: uid, name: profileMap.get(uid)?.name ?? "Anonymous", amount: v.earnings }));
    const topByVolume = [...byReferrer.entries()]
      .sort((a, b) => b[1].volume - a[1].volume).slice(0, 10)
      .map(([uid, v]) => ({ user_id: uid, name: profileMap.get(uid)?.name ?? "Anonymous", amount: v.volume }));

    // Events per month by tier
    const monthly = new Map<string, { tier1: number; tier2: number }>();
    list.forEach((r) => {
      const key = new Date(r.created_at).toISOString().slice(0, 7);
      const cur = monthly.get(key) ?? { tier1: 0, tier2: 0 };
      if (r.tier === 1) cur.tier1 += 1; else cur.tier2 += 1;
      monthly.set(key, cur);
    });
    const monthlyEvents = [...monthly.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, v]) => ({ month, ...v }));

    const foundingCount = (profiles ?? []).filter((p: any) => p.founding_cosigner).length;

    return {
      paidOut,
      pending,
      activeCodes: codeCount ?? 0,
      topByEarnings,
      topByVolume,
      monthlyEvents,
      settings,
      grants: grants ?? [],
      profiles: profiles ?? [],
      foundingCount,
    };
  });

export const adminProcessPayouts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendEmail } = await import("@/lib/email.server");

    const { data: rows } = await supabaseAdmin
      .from("referral_earnings")
      .select("id, referrer_user_id, earning_amount")
      .eq("paid_out", false);

    if (!rows || rows.length === 0) return { processed: 0 };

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
        const email = profile?.payout_email;
        if (email) {
          await sendEmail({
            to: email,
            subject: `Your Cosign payout: $${v.total.toFixed(2)}`,
            html: `<p>Hi ${profile?.name ?? ""},</p><p>Your monthly Ripple Earnings payout of <strong>$${v.total.toFixed(2)}</strong> has been processed across ${v.ids.length} referral event(s).</p>`,
          });
        }
      } catch (e) { console.warn("payout email failed", e); }
    }
    return { processed };
  });
