-- CASH REWARDS ARE DISABLED PENDING LEGAL REVIEW OF CHARITABLE SOLICITATION AND CONTEST LAW COMPLIANCE.
-- DO NOT ENABLE cash_rewards_enabled WITHOUT SIGN-OFF.

ALTER TABLE public.campaign_comments
  ADD COLUMN IF NOT EXISTS cosign_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS verified_viral_at timestamptz,
  ADD COLUMN IF NOT EXISTS viral_review_status text NOT NULL DEFAULT 'none';

UPDATE public.campaign_comments c
SET cosign_count = (SELECT count(*) FROM public.comment_cosigns cc WHERE cc.comment_id = c.id);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS viral_voice_at timestamptz;

ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS viral_like_threshold integer NOT NULL DEFAULT 2000,
  ADD COLUMN IF NOT EXISTS viral_velocity_likes integer NOT NULL DEFAULT 500,
  ADD COLUMN IF NOT EXISTS viral_velocity_window_minutes integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS like_rate_limit_per_minute integer NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS cash_rewards_enabled boolean NOT NULL DEFAULT false;

-- Like activity log (fraud review)
CREATE TABLE IF NOT EXISTS public.cosign_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL REFERENCES public.campaign_comments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cosign_events_user_time_idx ON public.cosign_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cosign_events_comment_time_idx ON public.cosign_events (comment_id, created_at DESC);
GRANT ALL ON public.cosign_events TO service_role;
ALTER TABLE public.cosign_events ENABLE ROW LEVEL SECURITY;

-- Notifications
CREATE TABLE IF NOT EXISTS public.user_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_notifications_user_idx ON public.user_notifications (user_id, created_at DESC);
GRANT SELECT, UPDATE ON public.user_notifications TO authenticated;
GRANT ALL ON public.user_notifications TO service_role;
ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read their own notifications" ON public.user_notifications
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users mark their own notifications read" ON public.user_notifications
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Reward scaffolding (disabled)
CREATE TABLE IF NOT EXISTS public.reward_pools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('platform_fee','sponsor','tip')),
  balance numeric NOT NULL DEFAULT 0,
  period_start timestamptz,
  period_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.reward_pools TO service_role;
ALTER TABLE public.reward_pools ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.reward_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid REFERENCES public.campaign_comments(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  pool_id uuid REFERENCES public.reward_pools(id) ON DELETE SET NULL,
  amount numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','approved','paid')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.reward_payouts TO service_role;
ALTER TABLE public.reward_payouts ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.sponsor_contests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sponsor_name text NOT NULL,
  budget numeric NOT NULL DEFAULT 0,
  period_start timestamptz,
  period_end timestamptz,
  official_rules_url text,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.sponsor_contests TO service_role;
ALTER TABLE public.sponsor_contests ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER reward_pools_updated_at BEFORE UPDATE ON public.reward_pools
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER reward_payouts_updated_at BEFORE UPDATE ON public.reward_payouts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER sponsor_contests_updated_at BEFORE UPDATE ON public.sponsor_contests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Hard block: no payout row may be written while cash rewards are disabled.
CREATE OR REPLACE FUNCTION public.guard_reward_payouts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT COALESCE((SELECT cash_rewards_enabled FROM public.platform_settings WHERE id = 1), false) THEN
    RAISE EXCEPTION 'Cash rewards are disabled pending legal review; payouts cannot be written.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER reward_payouts_guard BEFORE INSERT OR UPDATE ON public.reward_payouts
  FOR EACH ROW EXECUTE FUNCTION public.guard_reward_payouts();

-- Denormalised like counter + viral evaluation
CREATE OR REPLACE FUNCTION public.sync_cosign_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target uuid;
  new_count integer;
  s record;
  recent integer;
  c record;
  owner_user uuid;
BEGIN
  target := COALESCE(NEW.comment_id, OLD.comment_id);

  UPDATE public.campaign_comments
    SET cosign_count = (SELECT count(*) FROM public.comment_cosigns cc WHERE cc.comment_id = target)
    WHERE id = target
    RETURNING cosign_count INTO new_count;

  IF TG_OP <> 'INSERT' THEN
    RETURN OLD;
  END IF;

  SELECT viral_like_threshold, viral_velocity_likes, viral_velocity_window_minutes
    INTO s FROM public.platform_settings WHERE id = 1;
  IF s IS NULL THEN RETURN NEW; END IF;

  SELECT id, campaign_id, author_id, verified_viral_at, viral_review_status
    INTO c FROM public.campaign_comments WHERE id = target;

  IF c.verified_viral_at IS NOT NULL OR c.viral_review_status = 'pending_review' THEN
    RETURN NEW;
  END IF;

  IF new_count < s.viral_like_threshold THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO recent FROM public.comment_cosigns
    WHERE comment_id = target
      AND created_at > now() - make_interval(mins => s.viral_velocity_window_minutes);

  IF recent >= s.viral_velocity_likes THEN
    UPDATE public.campaign_comments SET viral_review_status = 'pending_review' WHERE id = target;
    INSERT INTO public.audit_log (event_type, subject_type, subject_id, details)
    VALUES ('viral_comment_velocity_review', 'comment', target,
      jsonb_build_object('cosign_count', new_count, 'recent_likes', recent));
    RETURN NEW;
  END IF;

  UPDATE public.campaign_comments
    SET verified_viral_at = now(), viral_review_status = 'approved', is_pinned = true
    WHERE id = target;

  SELECT user_id INTO owner_user FROM public.profiles WHERE id = c.author_id;
  IF owner_user IS NOT NULL THEN
    UPDATE public.profiles SET viral_voice_at = COALESCE(viral_voice_at, now()) WHERE id = c.author_id;
    INSERT INTO public.user_notifications (user_id, kind, title, body, link)
    VALUES (owner_user, 'comment_viral', 'Your comment is blowing up! 🎉',
      'Your comment crossed ' || new_count || ' cosigns and is now featured in the Community Spotlight.',
      '/campaigns/' || c.campaign_id);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS comment_cosigns_count ON public.comment_cosigns;
CREATE TRIGGER comment_cosigns_count
  AFTER INSERT OR DELETE ON public.comment_cosigns
  FOR EACH ROW EXECUTE FUNCTION public.sync_cosign_count();