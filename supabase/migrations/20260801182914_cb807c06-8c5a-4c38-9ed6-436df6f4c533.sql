-- Campaign columns
ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS donation_labels jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'approved';

-- Thread upgrades
ALTER TABLE public.campaign_comments
  ADD COLUMN IF NOT EXISTS parent_comment_id uuid REFERENCES public.campaign_comments(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS is_visible boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_comments_parent ON public.campaign_comments(parent_comment_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_moderation ON public.campaigns(moderation_status);

-- Cosign upvotes
CREATE TABLE IF NOT EXISTS public.comment_cosigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL REFERENCES public.campaign_comments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (comment_id, user_id)
);
GRANT SELECT ON public.comment_cosigns TO authenticated;
GRANT ALL ON public.comment_cosigns TO service_role;
ALTER TABLE public.comment_cosigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cosigns_select_own" ON public.comment_cosigns
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "cosigns_admin_all" ON public.comment_cosigns
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE INDEX IF NOT EXISTS idx_cosigns_comment ON public.comment_cosigns(comment_id);

-- Moderation log
CREATE TABLE IF NOT EXISTS public.moderation_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_type text NOT NULL,
  content_id uuid,
  content_text text,
  ai_decision text NOT NULL,
  ai_confidence numeric NOT NULL DEFAULT 0,
  ai_reason text,
  admin_decision text,
  admin_user_id uuid,
  author_user_id uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.moderation_log TO authenticated;
GRANT ALL ON public.moderation_log TO service_role;
ALTER TABLE public.moderation_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "modlog_admin_select" ON public.moderation_log
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE INDEX IF NOT EXISTS idx_modlog_created ON public.moderation_log(created_at);
CREATE INDEX IF NOT EXISTS idx_modlog_pending ON public.moderation_log(ai_decision, admin_decision);

-- Appeals
CREATE TABLE IF NOT EXISTS public.content_appeals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content_type text NOT NULL,
  content_description text NOT NULL,
  appeal_reason text NOT NULL,
  admin_decision text,
  admin_user_id uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.content_appeals TO authenticated;
GRANT ALL ON public.content_appeals TO service_role;
ALTER TABLE public.content_appeals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "appeals_select_own" ON public.content_appeals
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "appeals_insert_own" ON public.content_appeals
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "appeals_admin_all" ON public.content_appeals
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE INDEX IF NOT EXISTS idx_appeals_created ON public.content_appeals(created_at);