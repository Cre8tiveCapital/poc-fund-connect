CREATE OR REPLACE FUNCTION private.guard_campaign_label_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  caller_is_client boolean :=
    current_user IN ('authenticated', 'anon')
    OR coalesce(auth.role(), '') IN ('authenticated', 'anon');
BEGIN
  IF NOT caller_is_client THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.pending_labels IS NOT NULL
       OR (NEW.donation_labels IS NOT NULL AND NEW.donation_labels <> '[]'::jsonb) THEN
      RAISE EXCEPTION 'donation labels can only be written by the server'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.donation_labels IS DISTINCT FROM OLD.donation_labels
     OR NEW.pending_labels IS DISTINCT FROM OLD.pending_labels THEN
    RAISE EXCEPTION 'donation labels can only be written by the server'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_campaign_label_columns
BEFORE INSERT OR UPDATE ON public.campaigns
FOR EACH ROW EXECUTE FUNCTION private.guard_campaign_label_columns();