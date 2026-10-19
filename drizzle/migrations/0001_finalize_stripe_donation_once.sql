CREATE OR REPLACE FUNCTION public.finalize_stripe_donation(_donation_id uuid, _session_id text, _name text, _email text) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE d public.donations;
BEGIN
 SELECT * INTO d FROM public.donations WHERE id = _donation_id AND stripe_session_id = _session_id FOR UPDATE;
 IF NOT FOUND OR d.status = 'paid' THEN RETURN false; END IF;
 UPDATE public.donations SET status = 'paid', donor_name = COALESCE(_name, donor_name), donor_email = COALESCE(_email, donor_email) WHERE id = d.id;
 UPDATE public.campaigns SET amount_raised = COALESCE(amount_raised,0) + d.amount, donor_count = COALESCE(donor_count,0) + 1 WHERE id = d.campaign_id;
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.finalize_stripe_donation(uuid,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_stripe_donation(uuid,text,text,text) TO service_role;