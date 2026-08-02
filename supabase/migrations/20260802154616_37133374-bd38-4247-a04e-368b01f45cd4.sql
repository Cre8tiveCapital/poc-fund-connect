ALTER TABLE public.campaign_updates ADD COLUMN IF NOT EXISTS cosign_count integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.update_cosigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  update_id uuid NOT NULL REFERENCES public.campaign_updates(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (update_id, user_id)
);
GRANT SELECT ON public.update_cosigns TO authenticated;
GRANT ALL ON public.update_cosigns TO service_role;
ALTER TABLE public.update_cosigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read their own update likes" ON public.update_cosigns
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.sync_update_cosign_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE target uuid;
BEGIN
  target := COALESCE(NEW.update_id, OLD.update_id);
  UPDATE public.campaign_updates
    SET cosign_count = (SELECT count(*) FROM public.update_cosigns uc WHERE uc.update_id = target)
    WHERE id = target;
  RETURN COALESCE(NEW, OLD);
END;
$$;
REVOKE ALL ON FUNCTION public.sync_update_cosign_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS update_cosigns_count ON public.update_cosigns;
CREATE TRIGGER update_cosigns_count
  AFTER INSERT OR DELETE ON public.update_cosigns
  FOR EACH ROW EXECUTE FUNCTION public.sync_update_cosign_count();