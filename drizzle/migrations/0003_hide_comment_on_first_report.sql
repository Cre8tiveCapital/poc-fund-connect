CREATE OR REPLACE FUNCTION public.auto_hide_reported_comment()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  -- A single report hides the comment from public view until an admin reviews it.
  UPDATE public.campaign_comments SET is_hidden = true WHERE id = NEW.comment_id;
  RETURN NEW;
END;
$function$;