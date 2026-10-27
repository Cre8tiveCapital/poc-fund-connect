CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _name text;
BEGIN
  _name := left(btrim(COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data->>'display_name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data->>'name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data->>'full_name'), ''),
    'Supporter')), 60);
  IF position('@' in _name) > 0 THEN _name := 'Supporter'; END IF;
  INSERT INTO public.profiles (user_id, name, role) VALUES (NEW.id, _name, 'donor');
  RETURN NEW;
END;
$function$;