-- Only one pinned comment per campaign at a time: pinning a new comment
-- automatically unpins the previously pinned one.
CREATE OR REPLACE FUNCTION public.unpin_previous_comment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_pinned THEN
    UPDATE public.campaign_comments
    SET is_pinned = false
    WHERE campaign_id = NEW.campaign_id
      AND id <> NEW.id
      AND is_pinned;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_single_pinned_comment ON public.campaign_comments;
CREATE TRIGGER enforce_single_pinned_comment
BEFORE INSERT OR UPDATE OF is_pinned ON public.campaign_comments
FOR EACH ROW EXECUTE FUNCTION public.unpin_previous_comment();