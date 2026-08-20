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

// -------- Nomination submit --------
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

// -------- Admin: approve nomination -> REAL Stripe Connect transfer --------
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

    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) throw new Error("Stripe is not configured");
    const Stripe = (await import("stripe")).default;
    const stripe = new Stripe(stripeKey);

    const { data: nom, error: nomErr } = await supabaseAdmin
      .from("nominations")
      .select("id, campaign_id, nominator_user_id, statement, status")
      .eq("id", data.nomination_id)
      .single();
    if (nomErr || !nom) throw new Error("Nomination not found");
    if (nom.status !== "pending") throw new Error("Nomination already reviewed");

    // Fund balance check (also atomic via decrement RPC below)
    const { data: settings } = await supabaseAdmin
      .from("platform_settings").select("fund_balance").eq("id", 1).single();
    if (!settings) throw new Error("Platform settings missing");
    if (Number(settings.fund_balance) < data.amount) {
      throw new Error(`Insufficient fund balance. Current balance is $${Number(settings.fund_balance).toFixed(2)}.`);
    }

    // Load campaign + creator
    const { data: campaign } = await supabaseAdmin
      .from("campaigns")
      .select("id, title, amount_raised, donor_count, creator_id")
      .eq("id", nom.campaign_id)
      .single();
    if (!campaign) throw new Error("Campaign not found");

    const { data: creator } = await supabaseAdmin
      .from("profiles")
      .select("id, user_id, name, stripe_account_id")
      .eq("id", campaign.creator_id)
      .maybeSingle();

    if (!creator?.stripe_account_id) {
      throw new Error("This creator has not connected a Stripe account. Notify them to connect before approving this grant.");
    }

    // Real transfer BEFORE any DB mutation
    let transferId: string;
    try {
      const transfer = await stripe.transfers.create({
        amount: Math.round(data.amount * 100),
        currency: "usd",
        destination: creator.stripe_account_id,
        description: `Cosign Put It On Me grant: ${campaign.title}`,
        metadata: {
          kind: "grant_transfer",
          nomination_id: nom.id,
          campaign_id: campaign.id,
          creator_user_id: creator.user_id,
          nominator_user_id: nom.nominator_user_id,
        },
      });
      transferId = transfer.id;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await supabaseAdmin.from("payout_errors").insert({
        user_id: creator.user_id,
        kind: "grant_transfer",
        amount: data.amount,
        error_message: msg,
        context: { nomination_id: nom.id, campaign_id: campaign.id },
      });
      try {
        await sendEmail({
          to: "hello@thecosign.app",
          subject: `[Cosign] Grant transfer failed for ${campaign.title}`,
          html: `<p>Grant of <strong>$${data.amount.toFixed(2)}</strong> to <strong>${campaign.title}</strong> failed.</p>
            <p>Creator: ${creator.name ?? creator.user_id}</p><p>Nomination: ${nom.id}</p><p>Error: <code>${msg}</code></p>`,
        });
      } catch (_) { /* no-op */ }
      throw new Error(`Stripe transfer failed: ${msg}`);
    }

    // Atomic fund deduction
    const { data: ok, error: decErr } = await supabaseAdmin.rpc("decrement_fund_balance", { _amount: data.amount });
    if (decErr || ok !== true) {
      console.error("[grant] decrement failed AFTER transfer - manual reconcile needed", transferId, decErr);
      // Still record grant so we have a paper trail
    }

    // Record grant
    const { data: grant } = await supabaseAdmin.from("grants").insert({
      campaign_id: nom.campaign_id,
      nomination_id: nom.id,
      nominator_user_id: nom.nominator_user_id,
      amount: data.amount,
      statement: nom.statement,
      stripe_transfer_id: transferId,
    }).select("id").single();

    await supabaseAdmin.from("nominations").update({
      status: "approved",
      reviewed_at: new Date().toISOString(),
    }).eq("id", nom.id);

    // Auto thread post
    await supabaseAdmin.from("campaign_comments").insert({
      campaign_id: nom.campaign_id,
      author_name: "Cosign Grant — Put It On Me",
      body: `This campaign received a Cosign community grant of $${data.amount.toLocaleString()}. Nominated by a Founding Cosigner.\n\n"${nom.statement}"`,
      kind: "creator_update",
    });

    // Credit campaign totals
    await supabaseAdmin.from("campaigns").update({
      amount_raised: Number(campaign.amount_raised) + data.amount,
      donor_count: (campaign.donor_count ?? 0) + 1,
    }).eq("id", nom.campaign_id);

    // Emails
    try {
      const { data: creatorAuth } = await supabaseAdmin.auth.admin.getUserById(creator.user_id);
      if (creatorAuth?.user?.email) {
        await sendEmail({
          to: creatorAuth.user.email,
          subject: `You received a Cosign community grant`,
          html: `<h2>Your campaign was granted 🎉</h2>
            <p>Hi ${creator.name ?? "there"},</p>
            <p>The Cosign community just funded a <strong>$${data.amount.toLocaleString()}</strong> grant for <strong>${campaign.title}</strong>.</p>
            <blockquote style="border-left:3px solid #e2a72b;padding-left:12px;">"${nom.statement}"</blockquote>
            <p>The funds are on their way to your connected Stripe account. From the Cosign team — keep going.</p>
            <p><a href="https://thecosign.app/campaigns/${campaign.id}" style="color:#e2a72b;">View your campaign →</a></p>`,
        });
      }
      const { data: nomAuth } = await supabaseAdmin.auth.admin.getUserById(nom.nominator_user_id);
      if (nomAuth?.user?.email) {
        await sendEmail({
          to: nomAuth.user.email,
          subject: "Your Cosign nomination was funded",
          html: `<h2>Your nomination was funded 💛</h2>
            <p>Your Put It On Me nomination for <strong>${campaign.title}</strong> was approved for a <strong>$${data.amount.toLocaleString()}</strong> grant.</p>
            <p>Your statement:</p><blockquote style="border-left:3px solid #e2a72b;padding-left:12px;">"${nom.statement}"</blockquote>`,
        });
      }
    } catch (e) { console.warn("grant email send failed", e); }

    return { grant_id: grant?.id, transfer_id: transferId };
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

// -------- Public grants --------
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

export const getTopNominators = createServerFn({ method: "GET" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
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
