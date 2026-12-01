CREATE UNIQUE INDEX IF NOT EXISTS referral_earnings_donation_tier_key
  ON public.referral_earnings (donation_id, tier)
  WHERE donation_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.user_id_by_email(_email text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT id FROM auth.users
  WHERE lower(email) = lower(btrim(_email))
  ORDER BY created_at
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.user_id_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_id_by_email(text) TO service_role;