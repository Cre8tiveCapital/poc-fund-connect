-- 1. Campaign referrals
CREATE TABLE public.campaign_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  click_count integer NOT NULL DEFAULT 0,
  donation_count integer NOT NULL DEFAULT 0,
  amount_raised numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, user_id)
);

GRANT SELECT, INSERT ON public.campaign_referrals TO authenticated;
GRANT ALL ON public.campaign_referrals TO service_role;
ALTER TABLE public.campaign_referrals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own campaign share links"
ON public.campaign_referrals FOR SELECT TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own campaign share links"
ON public.campaign_referrals FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER update_campaign_referrals_updated_at
BEFORE UPDATE ON public.campaign_referrals
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2. Team members
CREATE TABLE public.team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  avatar_url text,
  personal_goal numeric,
  personal_raised numeric NOT NULL DEFAULT 0,
  personal_message text,
  invite_code text NOT NULL UNIQUE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, user_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_members TO authenticated;
GRANT SELECT ON public.team_members TO anon;
GRANT ALL ON public.team_members TO service_role;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Team members are publicly viewable"
ON public.team_members FOR SELECT TO anon, authenticated
USING (true);

CREATE POLICY "Users can join a team as themselves"
ON public.team_members FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own team page"
ON public.team_members FOR UPDATE TO authenticated
USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can leave a team"
ON public.team_members FOR DELETE TO authenticated
USING (auth.uid() = user_id);

CREATE TRIGGER update_team_members_updated_at
BEFORE UPDATE ON public.team_members
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Campaign columns
ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS allow_team boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS team_invite_code text UNIQUE,
  ADD COLUMN IF NOT EXISTS milestone_reached integer NOT NULL DEFAULT 0;

-- 4. Donation columns
ALTER TABLE public.donations
  ADD COLUMN IF NOT EXISTS team_member_id uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS campaign_referral_id uuid REFERENCES public.campaign_referrals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS show_amount boolean NOT NULL DEFAULT true;

-- 5. Campaign updates image
ALTER TABLE public.campaign_updates
  ADD COLUMN IF NOT EXISTS image_url text;

CREATE INDEX IF NOT EXISTS idx_campaign_referrals_campaign ON public.campaign_referrals(campaign_id);
CREATE INDEX IF NOT EXISTS idx_team_members_campaign ON public.team_members(campaign_id);
CREATE INDEX IF NOT EXISTS idx_donations_team_member ON public.donations(team_member_id);