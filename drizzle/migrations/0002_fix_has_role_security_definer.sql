ALTER FUNCTION public.has_role(uuid, public.app_role) SECURITY DEFINER SET search_path = public;
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;