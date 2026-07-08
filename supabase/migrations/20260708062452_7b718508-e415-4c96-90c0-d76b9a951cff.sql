
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS founding_cosigner boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS founding_cosigner_rate numeric(4,3) NOT NULL DEFAULT 0.100,
  ADD COLUMN IF NOT EXISTS is_nominator boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payout_method text,
  ADD COLUMN IF NOT EXISTS payout_email text,
  ADD COLUMN IF NOT EXISTS referral_code text UNIQUE;

CREATE TABLE IF NOT EXISTS public.referral_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.referral_codes TO anon;
GRANT SELECT, INSERT ON public.referral_codes TO authenticated;
GRANT ALL ON public.referral_codes TO service_role;
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "referral_codes readable by anyone"
  ON public.referral_codes FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referred_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referral_code text NOT NULL,
  tier smallint NOT NULL DEFAULT 1 CHECK (tier IN (1,2)),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (referred_user_id, tier)
);
GRANT SELECT, INSERT ON public.referrals TO authenticated;
GRANT ALL ON public.referrals TO service_role;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users read own referrals"
  ON public.referrals FOR SELECT TO authenticated
  USING (auth.uid() = referrer_user_id OR auth.uid() = referred_user_id);

CREATE TABLE IF NOT EXISTS public.referral_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  donation_id uuid REFERENCES public.donations(id) ON DELETE SET NULL,
  tip_amount numeric(12,2) NOT NULL DEFAULT 0,
  donation_amount numeric(12,2) NOT NULL DEFAULT 0,
  earning_percentage numeric(4,3) NOT NULL,
  earning_amount numeric(12,2) NOT NULL,
  tier smallint NOT NULL CHECK (tier IN (1,2)),
  paid_out boolean NOT NULL DEFAULT false,
  payout_date timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ref_earnings_referrer ON public.referral_earnings(referrer_user_id);
CREATE INDEX IF NOT EXISTS idx_ref_earnings_paid ON public.referral_earnings(paid_out);
GRANT SELECT ON public.referral_earnings TO authenticated;
GRANT ALL ON public.referral_earnings TO service_role;
ALTER TABLE public.referral_earnings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users read own earnings"
  ON public.referral_earnings FOR SELECT TO authenticated
  USING (auth.uid() = referrer_user_id);

CREATE TABLE IF NOT EXISTS public.platform_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  fund_balance numeric(12,2) NOT NULL DEFAULT 0,
  fund_total_contributed numeric(12,2) NOT NULL DEFAULT 0,
  fund_total_granted numeric(12,2) NOT NULL DEFAULT 0,
  nominations_enabled boolean NOT NULL DEFAULT false,
  put_it_on_me_page_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.platform_settings TO anon, authenticated;
GRANT ALL ON public.platform_settings TO service_role;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "settings readable by anyone"
  ON public.platform_settings FOR SELECT TO anon, authenticated USING (true);
INSERT INTO public.platform_settings (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.nominations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  nominator_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  statement text NOT NULL CHECK (char_length(statement) <= 280),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_nominations_status ON public.nominations(status);
GRANT SELECT, INSERT ON public.nominations TO authenticated;
GRANT ALL ON public.nominations TO service_role;
ALTER TABLE public.nominations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "nominators read own or admin"
  ON public.nominations FOR SELECT TO authenticated
  USING (auth.uid() = nominator_user_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "nominators insert own"
  ON public.nominations FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = nominator_user_id);
CREATE POLICY "admins update nominations"
  ON public.nominations FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

CREATE TABLE IF NOT EXISTS public.grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  nomination_id uuid REFERENCES public.nominations(id) ON DELETE SET NULL,
  nominator_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  statement text,
  paid_out boolean NOT NULL DEFAULT false,
  approved_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.grants TO anon, authenticated;
GRANT ALL ON public.grants TO service_role;
ALTER TABLE public.grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY "grants readable by anyone"
  ON public.grants FOR SELECT TO anon, authenticated USING (true);

CREATE OR REPLACE FUNCTION public.generate_referral_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  candidate text;
  i int := 0;
BEGIN
  LOOP
    candidate := lower(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
    IF NOT EXISTS (SELECT 1 FROM public.referral_codes WHERE code = candidate) THEN
      RETURN candidate;
    END IF;
    i := i + 1;
    IF i > 20 THEN RAISE EXCEPTION 'could not generate referral code'; END IF;
  END LOOP;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.generate_referral_code() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.assign_referral_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE new_code text;
BEGIN
  IF NEW.user_id IS NULL THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.referral_codes WHERE user_id = NEW.user_id) THEN RETURN NEW; END IF;
  new_code := public.generate_referral_code();
  INSERT INTO public.referral_codes (user_id, code) VALUES (NEW.user_id, new_code);
  UPDATE public.profiles SET referral_code = new_code WHERE id = NEW.id;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.assign_referral_code() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_assign_referral_code ON public.profiles;
CREATE TRIGGER trg_assign_referral_code
AFTER INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.assign_referral_code();

DO $$
DECLARE r RECORD; new_code text;
BEGIN
  FOR r IN SELECT p.id, p.user_id FROM public.profiles p
    LEFT JOIN public.referral_codes rc ON rc.user_id = p.user_id
    WHERE rc.id IS NULL AND p.user_id IS NOT NULL
  LOOP
    new_code := public.generate_referral_code();
    INSERT INTO public.referral_codes (user_id, code) VALUES (r.user_id, new_code);
    UPDATE public.profiles SET referral_code = new_code WHERE id = r.id;
  END LOOP;
END $$;
