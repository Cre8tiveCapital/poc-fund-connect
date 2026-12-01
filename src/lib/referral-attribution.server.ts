import { getRequestHeader } from "@tanstack/react-start/server";
import { referralCookieFromHeader, verifyReferralCookie, type ReferralCookie } from "@/lib/referral-cookie";

export function referralCookieSecret(): string {
  return process.env["REFERRAL_COOKIE_SECRET"] ?? "";
}

/** Reads the signed referral cookie from the current request; null when missing, forged or older than 30 days. */
export async function readRequestReferral(): Promise<ReferralCookie | null> {
  const secret = referralCookieSecret();
  if (!secret) {
    console.error("[referral] REFERRAL_COOKIE_SECRET is not set; referral links are ignored");
    return null;
  }
  return verifyReferralCookie(referralCookieFromHeader(getRequestHeader("cookie")), secret, Date.now());
}

/**
 * Links a brand-new account to the person whose link they arrived through.
 * - only for accounts created after the link was clicked (never existing users)
 * - first touch wins: an existing referrer is never replaced
 * - no self-referral and no circular chains
 * - the code must exist
 */
export async function attachReferrerForNewAccount(
  userId: string, referral: ReferralCookie,
): Promise<{ attached: boolean; reason?: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
  const createdAt = authUser?.user?.created_at ? Date.parse(authUser.user.created_at) : NaN;
  if (!Number.isFinite(createdAt) || createdAt < referral.capturedAt) {
    return { attached: false, reason: "existing_account" };
  }

  const { data: rc } = await supabaseAdmin
    .from("referral_codes").select("user_id").eq("code", referral.code).maybeSingle();
  if (!rc) return { attached: false, reason: "unknown_code" };
  if (rc.user_id === userId) return { attached: false, reason: "self" };

  const { data: existing } = await supabaseAdmin
    .from("referrals").select("id").eq("referred_user_id", userId).eq("tier", 1).maybeSingle();
  if (existing) return { attached: false, reason: "already_referred" };

  // Circular chain: the would-be referrer already sits below this user.
  const { data: loop } = await supabaseAdmin
    .from("referrals").select("id")
    .eq("referrer_user_id", userId).eq("referred_user_id", rc.user_id).limit(1);
  if (loop && loop.length > 0) return { attached: false, reason: "circular" };

  const { error: e1 } = await supabaseAdmin.from("referrals").insert({
    referrer_user_id: rc.user_id, referred_user_id: userId, referral_code: referral.code, tier: 1,
  });
  if (e1) {
    if (e1.code === "23505") return { attached: false, reason: "already_referred" };
    console.error("[referral] attach failed", e1);
    return { attached: false, reason: "error" };
  }

  // Record the second level (the referrer's own referrer), if any.
  const { data: parent } = await supabaseAdmin
    .from("referrals").select("referrer_user_id, referral_code")
    .eq("referred_user_id", rc.user_id).eq("tier", 1).maybeSingle();
  if (parent && parent.referrer_user_id !== userId) {
    const { error: e2 } = await supabaseAdmin.from("referrals").insert({
      referrer_user_id: parent.referrer_user_id, referred_user_id: userId,
      referral_code: parent.referral_code, tier: 2,
    });
    if (e2 && e2.code !== "23505") console.error("[referral] tier 2 attach failed", e2);
  }
  return { attached: true };
}
