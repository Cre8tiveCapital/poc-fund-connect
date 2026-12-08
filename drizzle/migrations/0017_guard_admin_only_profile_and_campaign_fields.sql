CREATE OR REPLACE FUNCTION private.guard_profile_admin_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  -- Only direct browser/API callers are restricted; the service role and
  -- the app's own definer functions run under other roles.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.is_poc_verified := false;
    NEW.founding_cosigner := false;
    NEW.founding_cosigner_rate := 0.100;
    NEW.is_nominator := false;
    NEW.stripe_account_id := NULL;
    NEW.viral_voice_at := NULL;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.is_poc_verified IS DISTINCT FROM OLD.is_poc_verified
     OR NEW.founding_cosigner IS DISTINCT FROM OLD.founding_cosigner
     OR NEW.founding_cosigner_rate IS DISTINCT FROM OLD.founding_cosigner_rate
     OR NEW.is_nominator IS DISTINCT FROM OLD.is_nominator
     OR NEW.stripe_account_id IS DISTINCT FROM OLD.stripe_account_id
     OR NEW.viral_voice_at IS DISTINCT FROM OLD.viral_voice_at
     OR NEW.referral_code IS DISTINCT FROM OLD.referral_code THEN
    RAISE EXCEPTION 'this profile field can only be changed by an admin or the server'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS guard_profile_admin_columns ON public.profiles;
CREATE TRIGGER guard_profile_admin_columns
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.guard_profile_admin_columns();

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
     OR NEW.milestone_reached IS DISTINCT FROM OLD.milestone_reached THEN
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

DROP TRIGGER IF EXISTS guard_campaign_admin_columns ON public.campaigns;
CREATE TRIGGER guard_campaign_admin_columns
  BEFORE INSERT OR UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION private.guard_campaign_admin_columns();