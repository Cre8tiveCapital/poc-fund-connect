ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS community_campaign boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS badge_report_count integer NOT NULL DEFAULT 0;

ALTER TABLE public.campaigns DROP CONSTRAINT IF EXISTS campaigns_badge_exclusive;
ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_badge_exclusive
  CHECK (NOT (is_poc_verified AND community_campaign));

-- keep badge_report_count in sync with badge_reports
CREATE OR REPLACE FUNCTION public.sync_badge_report_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.campaigns c
  SET badge_report_count = (
    SELECT count(*) FROM public.badge_reports br
    WHERE br.campaign_id = c.id AND br.status <> 'dismissed'
  )
  WHERE c.id = COALESCE(NEW.campaign_id, OLD.campaign_id);
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_badge_report_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sync_badge_report_count ON public.badge_reports;
CREATE TRIGGER trg_sync_badge_report_count
AFTER INSERT OR UPDATE OR DELETE ON public.badge_reports
FOR EACH ROW EXECUTE FUNCTION public.sync_badge_report_count();

UPDATE public.campaigns c
SET badge_report_count = (
  SELECT count(*) FROM public.badge_reports br
  WHERE br.campaign_id = c.id AND br.status <> 'dismissed'
);

-- badge_reports RLS hardening
ALTER TABLE public.badge_reports ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.badge_reports TO authenticated;
GRANT ALL ON public.badge_reports TO service_role;

DROP POLICY IF EXISTS "badge_reports_insert_own" ON public.badge_reports;
CREATE POLICY "badge_reports_insert_own" ON public.badge_reports
FOR INSERT TO authenticated
WITH CHECK (
  reporter_id = auth.uid()
  AND NOT EXISTS (
    SELECT 1 FROM public.campaigns c
    WHERE c.id = campaign_id AND c.creator_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "badge_reports_select_own" ON public.badge_reports;
CREATE POLICY "badge_reports_select_own" ON public.badge_reports
FOR SELECT TO authenticated
USING (reporter_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
