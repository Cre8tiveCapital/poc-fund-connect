import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { sendEmail } from "@/lib/email.server";

// Publicly readable
export const getPlatformSettings = createServerFn({ method: "GET" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("platform_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    return { settings: data };
  });

async function requireAdmin(context: { userId: string; supabase: any }) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!data) throw new Error("Forbidden");
}

// -------- Nomination submit (nominator gated) --------
export const submitNomination = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaign_id: string; statement: string }) =>
    z.object({
      campaign_id: z.string().uuid(),
      statement: z.string().min(5).max(280),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: settings } = await supabaseAdmin
      .from("platform_settings").select("nominations_enabled").eq("id", 1).maybeSingle();
    if (!settings?.nominations_enabled) throw new Error("Nominations are not currently open.");

    const { data: profile } = await supabaseAdmin
      .from("profiles").select("is_nominator").eq("user_id", context.userId).maybeSingle();
    if (!profile?.is_nominator) throw new Error("You are not a designated nominator.");

    const { error } = await supabaseAdmin.from("nominations").insert({
      campaign_id: data.campaign_id,
      nominator_user_id: context.userId,
      statement: data.statement,
    });
    if (error) throw error;
    return { success: true };
  });

export const getMyNominations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("nominations")
      .select("id, campaign_id, statement, status, created_at")
      .eq("nominator_user_id", context.userId)
      .order("created_at", { ascending: false });
    return { nominations: data ?? [] };
  });

// -------- Admin: nominations & grants --------
export const adminListNominations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("nominations")
      .select("id, campaign_id, nominator_user_id, statement, status, created_at, campaigns:campaign_id(title), profiles:nominator_user_id(name)")
      .order("created_at", { ascending: false });
    return { nominations: data ?? [] };
  });

export const adminApproveGrant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { nomination_id: string; amount: number }) =>
    z.object({
      nomination_id: z.string().uuid(),
      amount: z.number().min(1).max(1000000),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: nom, error: nomErr } = await supabaseAdmin
      .from("nominations")
      .select("id, campaign_id, nominator_user_id, statement, status")
      .eq("id", data.nomination_id)
      .single();
    if (nomErr || !nom) throw new Error("Nomination not found");
    if (nom.status !== "pending") throw new Error("Nomination already reviewed");

    const { data: settings } = await supabaseAdmin
      .from("platform_settings").select("fund_balance, fund_total_granted").eq("id", 1).single();
    if (!settings) throw new Error("Platform settings missing");
    if (Number(settings.fund_balance) < data.amount) throw new Error("Grant exceeds fund balance");

    // Deduct fund + record cumulative
    await supabaseAdmin.from("platform_settings").update({
      fund_balance: Number(settings.fund_balance) - data.amount,
      fund_total_granted: Number(settings.fund_total_granted) + data.amount,
      updated_at: new Date().toISOString(),
    }).eq("id", 1);

    // Record grant
    const { data: grant } = await supabaseAdmin.from("grants").insert({
      campaign_id: nom.campaign_id,
      nomination_id: nom.id,
      nominator_user_id: nom.nominator_user_id,
      amount: data.amount,
      statement: nom.statement,
    }).select("id").single();

    await supabaseAdmin.from("nominations").update({
      status: "approved",
      reviewed_at: new Date().toISOString(),
    }).eq("id", nom.id);

    // Post automatic thread update
    await supabaseAdmin.from("campaign_comments").insert({
      campaign_id: nom.campaign_id,
      author_name: "Cosign Grant — Put It On Me",
      body: `$${data.amount.toLocaleString()} awarded from the Put It On Me community fund.\n\n"${nom.statement}"`,
      kind: "creator_update",
    });

    // Credit campaign amount_raised
    const { data: campaign } = await supabaseAdmin
      .from("campaigns")
      .select("amount_raised, donor_count, creator_id, title")
      .eq("id", nom.campaign_id)
      .single();
    if (campaign) {
      await supabaseAdmin.from("campaigns").update({
        amount_raised: Number(campaign.amount_raised) + data.amount,
        donor_count: (campaign.donor_count ?? 0) + 1,
      }).eq("id", nom.campaign_id);
    }

    // Emails (no-op if RESEND_API_KEY missing)
    try {
      const { data: creatorProfile } = await supabaseAdmin
        .from("profiles").select("user_id, name").eq("id", campaign?.creator_id ?? "").maybeSingle();
      if (creatorProfile?.user_id) {
        const { data: creatorAuth } = await supabaseAdmin.auth.admin.getUserById(creatorProfile.user_id);
        if (creatorAuth?.user?.email) {
          await sendEmail({
            to: creatorAuth.user.email,
            subject: `You received a Cosign grant for "${campaign?.title}"`,
            html: `<p>Congratulations! Your campaign <strong>${campaign?.title}</strong> just received a $${data.amount.toLocaleString()} grant from the Put It On Me fund.</p><p><em>"${nom.statement}"</em></p>`,
          });
        }
      }
      const { data: nomAuth } = await supabaseAdmin.auth.admin.getUserById(nom.nominator_user_id);
      if (nomAuth?.user?.email) {
        await sendEmail({
          to: nomAuth.user.email,
          subject: "Your nomination was approved",
          html: `<p>Your Put It On Me nomination was approved for a $${data.amount.toLocaleString()} grant. Thank you for championing this campaign.</p>`,
        });
      }
    } catch (e) { console.warn("email send failed", e); }

    return { grant_id: grant?.id };
  });

export const adminRejectNomination = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { nomination_id: string }) =>
    z.object({ nomination_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("nominations").update({
      status: "rejected", reviewed_at: new Date().toISOString(),
    }).eq("id", data.nomination_id);
    return { success: true };
  });

// -------- Admin: settings toggles --------
export const adminUpdateSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { nominations_enabled?: boolean; put_it_on_me_page_enabled?: boolean }) =>
    z.object({
      nominations_enabled: z.boolean().optional(),
      put_it_on_me_page_enabled: z.boolean().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("platform_settings").update({
      ...data, updated_at: new Date().toISOString(),
    }).eq("id", 1);
    return { success: true };
  });

// -------- Admin: Founding Cosigner + nominator toggles --------
export const adminSetProfileFlags = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    user_id: string;
    founding_cosigner?: boolean;
    founding_cosigner_rate?: number;
    is_nominator?: boolean;
  }) =>
    z.object({
      user_id: z.string().uuid(),
      founding_cosigner: z.boolean().optional(),
      founding_cosigner_rate: z.number().min(0).max(1).optional(),
      is_nominator: z.boolean().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { user_id, ...updates } = data;
    if (updates.founding_cosigner === true && updates.founding_cosigner_rate === undefined) {
      updates.founding_cosigner_rate = 0.20;
    } else if (updates.founding_cosigner === false && updates.founding_cosigner_rate === undefined) {
      updates.founding_cosigner_rate = 0.10;
    }
    const { error } = await supabaseAdmin
      .from("profiles").update(updates).eq("user_id", user_id);
    if (error) throw error;
    return { success: true };
  });

// -------- Public grants for /put-it-on-me page --------
export const getPublicGrants = createServerFn({ method: "GET" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: grants } = await supabaseAdmin
      .from("grants")
      .select("id, amount, statement, approved_at, campaigns:campaign_id(id, title, photo)")
      .order("approved_at", { ascending: false })
      .limit(25);
    return { grants: grants ?? [] };
  });

// Top nominators by donation volume driven
export const getTopNominators = createServerFn({ method: "GET" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.rpc("has_role", { _user_id: "00000000-0000-0000-0000-000000000000", _role: "admin" });
    // Simple approximation: top 5 by referral_earnings donation_amount sum
    const { data: earn } = await supabaseAdmin
      .from("referral_earnings")
      .select("referrer_user_id, donation_amount");
    const totals = new Map<string, number>();
    (earn ?? []).forEach((r: any) => {
      totals.set(r.referrer_user_id, (totals.get(r.referrer_user_id) ?? 0) + Number(r.donation_amount));
    });
    const top = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (top.length === 0) return { top: [] };
    const { data: profs } = await supabaseAdmin
      .from("profiles").select("user_id, name").in("user_id", top.map((t) => t[0]));
    return {
      top: top.map(([uid, vol]) => ({
        user_id: uid,
        name: profs?.find((p: any) => p.user_id === uid)?.name ?? "Anonymous",
        volume: vol,
      })),
    };
  });
