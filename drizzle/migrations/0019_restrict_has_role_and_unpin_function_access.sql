-- has_role: answer only about the caller's own account (server code using the service role may ask about any account).
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT (_user_id = (SELECT auth.uid()) OR (SELECT auth.role()) = 'service_role')
     AND private.has_role(_user_id, _role)
$function$;

-- Comments: signed-out visitors no longer need has_role to read visible comments.
ALTER POLICY "Anyone views visible comments" ON public.campaign_comments TO authenticated;
ALTER POLICY "Anyone views visible comments" ON public.campaign_comments
  RENAME TO "Signed-in users view visible comments, admins view all";

CREATE POLICY "Visitors view visible comments" ON public.campaign_comments
  FOR SELECT TO anon
  USING (is_hidden = false);

-- has_role: signed-out visitors cannot call it; signed-in users and the server can.
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

-- unpin_previous_comment: trigger-only helper, not callable through the API.
REVOKE EXECUTE ON FUNCTION public.unpin_previous_comment() FROM PUBLIC, anon, authenticated;