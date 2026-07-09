
-- ============ donations: restrict SELECT + remove permissive INSERT ============
DROP POLICY IF EXISTS "Anyone can view donations" ON public.donations;
DROP POLICY IF EXISTS "Authenticated users can create donations" ON public.donations;

CREATE POLICY "Donor, creator, or admin can view donation"
  ON public.donations FOR SELECT
  TO authenticated
  USING (
    auth.uid() = donor_id
    OR public.has_role(auth.uid(), 'admin'::app_role)
    OR auth.uid() = (
      SELECT p.user_id FROM public.profiles p
      JOIN public.campaigns c ON c.creator_id = p.id
      WHERE c.id = donations.campaign_id
    )
  );

REVOKE SELECT ON public.donations FROM anon;

-- ============ grants: restrict SELECT ============
DROP POLICY IF EXISTS "grants readable by anyone" ON public.grants;

CREATE POLICY "Creator, nominator, or admin can view grant"
  ON public.grants FOR SELECT
  TO authenticated
  USING (
    auth.uid() = nominator_user_id
    OR public.has_role(auth.uid(), 'admin'::app_role)
    OR auth.uid() = (
      SELECT p.user_id FROM public.profiles p
      JOIN public.campaigns c ON c.creator_id = p.id
      WHERE c.id = grants.campaign_id
    )
  );

REVOKE SELECT ON public.grants FROM anon;

-- ============ profiles: hide payout columns via column-level privileges ============
REVOKE SELECT ON public.profiles FROM anon, authenticated;

-- Re-grant SELECT on all non-sensitive columns to authenticated
GRANT SELECT (
  id, user_id, name, avatar_url, bio, role, is_poc_verified,
  founding_cosigner, founding_cosigner_rate, is_nominator,
  referral_code, created_at, updated_at
) ON public.profiles TO authenticated;

-- Anon needs to read minimal public columns (campaign creator display)
GRANT SELECT (id, user_id, name, avatar_url, bio, is_poc_verified, founding_cosigner)
  ON public.profiles TO anon;

GRANT ALL ON public.profiles TO service_role;

-- ============ referral_codes: owner-only ============
DROP POLICY IF EXISTS "referral_codes readable by anyone" ON public.referral_codes;

CREATE POLICY "Users can view their own referral code"
  ON public.referral_codes FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE SELECT ON public.referral_codes FROM anon;

-- ============ user_roles: own role + admins only ============
DROP POLICY IF EXISTS "Authenticated users can view roles" ON public.user_roles;

CREATE POLICY "Users can view their own role or admins view all"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );

-- ============ Revoke EXECUTE on trigger/internal SECURITY DEFINER functions ============
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_referral_code() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.auto_hide_reported_comment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.flag_badge_after_reports() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_referral_code() FROM PUBLIC, anon, authenticated;
