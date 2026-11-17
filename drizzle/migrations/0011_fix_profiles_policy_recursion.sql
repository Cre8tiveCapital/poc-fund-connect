CREATE OR REPLACE FUNCTION private.is_campaign_creator(_profile_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.campaigns WHERE creator_id = _profile_id)
$$;
REVOKE ALL ON FUNCTION private.is_campaign_creator(uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_campaign_creator(uuid) TO authenticated;
DROP POLICY IF EXISTS "Users view own, campaign creator, or admin profiles" ON public.profiles;
CREATE POLICY "Users view own, campaign creator, or admin profiles" ON public.profiles
FOR SELECT TO authenticated
USING (
  auth.uid() = user_id
  OR private.is_campaign_creator(id)
  OR public.has_role(auth.uid(), 'admin')
);