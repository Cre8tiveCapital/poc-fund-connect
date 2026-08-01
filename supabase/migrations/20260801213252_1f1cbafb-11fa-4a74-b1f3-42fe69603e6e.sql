REVOKE ALL ON public.pending_comment_digests FROM anon, authenticated;
GRANT ALL ON public.pending_comment_digests TO service_role;

REVOKE SELECT, INSERT, UPDATE, DELETE ON
  public.audit_log,
  public.moderation_log,
  public.payout_errors,
  public.referral_earnings,
  public.referrals,
  public.user_roles,
  public.fund_contributions,
  public.badge_reports,
  public.comment_reports,
  public.content_appeals,
  public.nominations,
  public.campaign_referrals,
  public.comment_cosigns
FROM anon;

REVOKE SELECT ON public.profiles FROM authenticated;
GRANT SELECT (
  id, user_id, name, avatar_url, bio, role, is_poc_verified,
  created_at, updated_at, founding_cosigner, is_nominator
) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;