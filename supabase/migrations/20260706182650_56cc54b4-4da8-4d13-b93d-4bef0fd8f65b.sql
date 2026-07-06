
-- ============ campaign_comments ============
CREATE TABLE public.campaign_comments (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name text NOT NULL,
  kind text NOT NULL DEFAULT 'supporter_message', -- donor_message | supporter_message | creator_update
  body text NOT NULL,
  donation_id uuid REFERENCES public.donations(id) ON DELETE SET NULL,
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_comments TO authenticated;
GRANT SELECT ON public.campaign_comments TO anon;
GRANT ALL ON public.campaign_comments TO service_role;
ALTER TABLE public.campaign_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone views visible comments" ON public.campaign_comments
  FOR SELECT USING (is_hidden = false OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Authenticated users create their own comments" ON public.campaign_comments
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = author_id);
CREATE POLICY "Authors update their own comments" ON public.campaign_comments
  FOR UPDATE TO authenticated USING (auth.uid() = author_id OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (auth.uid() = author_id OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Authors delete their own comments" ON public.campaign_comments
  FOR DELETE TO authenticated USING (auth.uid() = author_id OR public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER update_campaign_comments_updated_at
  BEFORE UPDATE ON public.campaign_comments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_campaign_comments_campaign ON public.campaign_comments(campaign_id, created_at DESC);

-- ============ campaign_updates ============
CREATE TABLE public.campaign_updates (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_updates TO authenticated;
GRANT SELECT ON public.campaign_updates TO anon;
GRANT ALL ON public.campaign_updates TO service_role;
ALTER TABLE public.campaign_updates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone views campaign updates" ON public.campaign_updates
  FOR SELECT USING (true);
CREATE POLICY "Creator posts campaign updates" ON public.campaign_updates
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = author_user_id AND (
      auth.uid() = (SELECT p.user_id FROM public.profiles p
        JOIN public.campaigns c ON c.creator_id = p.id
        WHERE c.id = campaign_id)
      OR public.has_role(auth.uid(), 'admin')
    )
  );
CREATE POLICY "Creator edits campaign updates" ON public.campaign_updates
  FOR UPDATE TO authenticated USING (auth.uid() = author_user_id OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (auth.uid() = author_user_id OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Creator deletes campaign updates" ON public.campaign_updates
  FOR DELETE TO authenticated USING (auth.uid() = author_user_id OR public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER update_campaign_updates_updated_at
  BEFORE UPDATE ON public.campaign_updates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ comment_reports ============
CREATE TABLE public.comment_reports (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  comment_id uuid NOT NULL REFERENCES public.campaign_comments(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  note text,
  status text NOT NULL DEFAULT 'pending', -- pending | reviewed | dismissed
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (comment_id, reporter_id)
);
GRANT SELECT, INSERT ON public.comment_reports TO authenticated;
GRANT ALL ON public.comment_reports TO service_role;
ALTER TABLE public.comment_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins view comment reports" ON public.comment_reports
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Users file comment reports" ON public.comment_reports
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = reporter_id);

-- Auto-hide comment after 3 reports
CREATE OR REPLACE FUNCTION public.auto_hide_reported_comment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  report_count int;
BEGIN
  SELECT COUNT(*) INTO report_count FROM public.comment_reports WHERE comment_id = NEW.comment_id;
  IF report_count >= 3 THEN
    UPDATE public.campaign_comments SET is_hidden = true WHERE id = NEW.comment_id;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_auto_hide_comment
  AFTER INSERT ON public.comment_reports
  FOR EACH ROW EXECUTE FUNCTION public.auto_hide_reported_comment();

-- ============ badge_reports ============
CREATE TABLE public.badge_reports (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  note text,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, reporter_id)
);
GRANT SELECT, INSERT ON public.badge_reports TO authenticated;
GRANT ALL ON public.badge_reports TO service_role;
ALTER TABLE public.badge_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins view badge reports" ON public.badge_reports
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Users file badge reports" ON public.badge_reports
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = reporter_id);

-- ============ audit_log ============
CREATE TABLE public.audit_log (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  event_type text NOT NULL,
  subject_type text,
  subject_id uuid,
  actor_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.audit_log TO authenticated;
GRANT ALL ON public.audit_log TO service_role;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins view audit log" ON public.audit_log
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Flag badge for review after 3 reports
CREATE OR REPLACE FUNCTION public.flag_badge_after_reports()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  report_count int;
BEGIN
  SELECT COUNT(*) INTO report_count FROM public.badge_reports WHERE campaign_id = NEW.campaign_id;
  IF report_count = 3 THEN
    INSERT INTO public.audit_log (event_type, subject_type, subject_id, details)
    VALUES ('badge_flagged_for_review', 'campaign', NEW.campaign_id,
      jsonb_build_object('report_count', report_count));
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_flag_badge
  AFTER INSERT ON public.badge_reports
  FOR EACH ROW EXECUTE FUNCTION public.flag_badge_after_reports();
