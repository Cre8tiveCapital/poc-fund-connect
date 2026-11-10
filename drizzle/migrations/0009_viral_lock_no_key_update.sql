DO $do$
DECLARE src text;
BEGIN
  SELECT pg_get_functiondef('public.sync_cosign_count()'::regprocedure) INTO src;
  src := replace(src, 'WHERE id = target FOR UPDATE;', 'WHERE id = target FOR NO KEY UPDATE;');
  EXECUTE src;
END
$do$;
REVOKE EXECUTE ON FUNCTION public.sync_cosign_count() FROM PUBLIC, anon, authenticated;