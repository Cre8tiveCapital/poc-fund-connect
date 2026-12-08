ALTER TABLE public.campaigns DROP CONSTRAINT campaigns_status_check;
ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_status_check
  CHECK (status = ANY (ARRAY['active'::text, 'completed'::text, 'cancelled'::text, 'suspended'::text, 'removed'::text]));

CREATE OR REPLACE FUNCTION private.guard_campaign_admin_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('suspended', 'removed') THEN
      RAISE EXCEPTION 'this campaign field can only be changed by an admin or the server'
        USING ERRCODE = '42501';
    END IF;
    NEW.moderation_status := 'pending';
    NEW.amount_raised := 0;
    NEW.donor_count := 0;
    NEW.badge_report_count := 0;
    NEW.milestone_reached := 0;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.creator_id IS DISTINCT FROM OLD.creator_id
     OR NEW.moderation_status IS DISTINCT FROM OLD.moderation_status
     OR NEW.amount_raised IS DISTINCT FROM OLD.amount_raised
     OR NEW.donor_count IS DISTINCT FROM OLD.donor_count
     OR NEW.badge_report_count IS DISTINCT FROM OLD.badge_report_count
     OR NEW.milestone_reached IS DISTINCT FROM OLD.milestone_reached
     OR (NEW.status IS DISTINCT FROM OLD.status
         AND (OLD.status IN ('suspended', 'removed') OR NEW.status IN ('suspended', 'removed'))) THEN
    RAISE EXCEPTION 'this campaign field can only be changed by an admin or the server'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.moderation_status = 'badge_removed'
     AND ((NEW.is_poc_verified AND NOT OLD.is_poc_verified)
       OR (NEW.community_campaign AND NOT OLD.community_campaign)) THEN
    RAISE EXCEPTION 'a badge removed by the safety team cannot be restored by the creator'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;