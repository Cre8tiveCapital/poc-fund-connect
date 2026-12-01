import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/use-auth";
import { attachReferrer } from "@/lib/referrals.functions";

/**
 * Once per account per browser, asks the server whether this newly created
 * account arrived through someone's referral link. The server decides; the
 * browser sends nothing but its (signed, http-only) cookie.
 */
export function useReferralAttach() {
  const { user } = useAuth();
  const attach = useServerFn(attachReferrer);
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    const key = `cosign_ref_checked_${userId}`;
    try {
      if (window.localStorage.getItem(key)) return;
      window.localStorage.setItem(key, "1");
    } catch { /* storage unavailable: still try once this page load */ }
    attach().catch(() => {
      try { window.localStorage.removeItem(key); } catch { /* ignore */ }
    });
  }, [userId, attach]);
}
