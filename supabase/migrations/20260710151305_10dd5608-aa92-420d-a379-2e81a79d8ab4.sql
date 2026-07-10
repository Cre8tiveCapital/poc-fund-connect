
CREATE TABLE IF NOT EXISTS public.pending_comment_digests (
  campaign_id uuid PRIMARY KEY REFERENCES public.campaigns(id) ON DELETE CASCADE,
  first_pending_at timestamptz,
  pending_count int NOT NULL DEFAULT 0,
  last_notified_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.pending_comment_digests TO service_role;

ALTER TABLE public.pending_comment_digests ENABLE ROW LEVEL SECURITY;

-- No client policies = no client access. Service role bypasses RLS.

CREATE OR REPLACE FUNCTION public.queue_comment_digest()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only supporter messages trigger the creator notification digest.
  IF NEW.kind <> 'supporter_message' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.pending_comment_digests (campaign_id, first_pending_at, pending_count, updated_at)
  VALUES (NEW.campaign_id, now(), 1, now())
  ON CONFLICT (campaign_id) DO UPDATE
  SET first_pending_at = COALESCE(public.pending_comment_digests.first_pending_at, EXCLUDED.first_pending_at),
      pending_count = public.pending_comment_digests.pending_count + 1,
      updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_queue_comment_digest ON public.campaign_comments;
CREATE TRIGGER trg_queue_comment_digest
AFTER INSERT ON public.campaign_comments
FOR EACH ROW EXECUTE FUNCTION public.queue_comment_digest();
