ALTER TABLE public.donations
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS tip_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS stripe_session_id text UNIQUE;

ALTER TABLE public.donations ALTER COLUMN donor_email DROP NOT NULL;
ALTER TABLE public.donations ALTER COLUMN donor_name DROP NOT NULL;

CREATE INDEX IF NOT EXISTS donations_stripe_session_id_idx ON public.donations(stripe_session_id);
CREATE INDEX IF NOT EXISTS donations_campaign_status_idx ON public.donations(campaign_id, status);