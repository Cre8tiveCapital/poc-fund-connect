
-- Profile: connected Stripe account for payouts
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS stripe_account_id text;

-- Only the owner (and service_role/admins) may read/write stripe_account_id
GRANT SELECT (stripe_account_id), UPDATE (stripe_account_id) ON public.profiles TO authenticated;
-- (anon should NOT see stripe_account_id — already excluded from anon column grant)

-- Referral earnings: track the actual Stripe transfer id
ALTER TABLE public.referral_earnings
  ADD COLUMN IF NOT EXISTS stripe_transfer_id text;

-- Grants: track the actual Stripe transfer id
ALTER TABLE public.grants
  ADD COLUMN IF NOT EXISTS stripe_transfer_id text;

-- Fund contributions: 10% of every tip
CREATE TABLE IF NOT EXISTS public.fund_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  donation_id uuid REFERENCES public.donations(id) ON DELETE SET NULL,
  tip_amount numeric NOT NULL,
  contribution_amount numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.fund_contributions TO authenticated;
GRANT ALL ON public.fund_contributions TO service_role;
ALTER TABLE public.fund_contributions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view fund contributions"
  ON public.fund_contributions FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Payout errors: failed Stripe transfers
CREATE TABLE IF NOT EXISTS public.payout_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  kind text NOT NULL,           -- 'referral_payout' | 'grant_transfer'
  amount numeric NOT NULL,
  error_message text NOT NULL,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.payout_errors TO authenticated;
GRANT ALL ON public.payout_errors TO service_role;
ALTER TABLE public.payout_errors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own payout errors"
  ON public.payout_errors FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::app_role));

-- Atomic fund balance increment (prevents race conditions)
CREATE OR REPLACE FUNCTION public.increment_fund_balance(_amount numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.platform_settings
    SET fund_balance = fund_balance + _amount,
        fund_total_contributed = fund_total_contributed + _amount,
        updated_at = now()
    WHERE id = 1;
END;
$$;

-- Restrict RPC to service_role only (called from webhook/backend)
REVOKE ALL ON FUNCTION public.increment_fund_balance(numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_fund_balance(numeric) TO service_role;

-- Atomic fund balance decrement (grants)
CREATE OR REPLACE FUNCTION public.decrement_fund_balance(_amount numeric)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_balance numeric;
BEGIN
  SELECT fund_balance INTO current_balance FROM public.platform_settings WHERE id = 1 FOR UPDATE;
  IF current_balance < _amount THEN RETURN false; END IF;
  UPDATE public.platform_settings
    SET fund_balance = fund_balance - _amount,
        fund_total_granted = fund_total_granted + _amount,
        updated_at = now()
    WHERE id = 1;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.decrement_fund_balance(numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_fund_balance(numeric) TO service_role;
