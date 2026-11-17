-- profiles: limit rows and hide contact/payout columns from other users
DROP POLICY IF EXISTS "Users can view all profiles" ON public.profiles;
CREATE POLICY "Users view own, campaign creator, or admin profiles" ON public.profiles
FOR SELECT TO authenticated
USING (
  auth.uid() = user_id
  OR EXISTS (SELECT 1 FROM public.campaigns c WHERE c.creator_id = profiles.id)
  OR public.has_role(auth.uid(), 'admin')
);
REVOKE SELECT ON public.profiles FROM authenticated;
GRANT SELECT (id, user_id, name, avatar_url, bio, role, is_poc_verified, created_at, updated_at,
  founding_cosigner, founding_cosigner_rate, is_nominator, referral_code, viral_voice_at)
  ON public.profiles TO authenticated;

-- team_members: only for active campaigns or your own row
DROP POLICY IF EXISTS "Team members are publicly viewable" ON public.team_members;
CREATE POLICY "Team members of active campaigns are viewable" ON public.team_members
FOR SELECT TO anon, authenticated
USING (
  (auth.uid() IS NOT NULL AND auth.uid() = user_id)
  OR EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = team_members.campaign_id AND c.status = 'active')
);

-- campaign_updates: only for active campaigns or your own posts
DROP POLICY IF EXISTS "Anyone views campaign updates" ON public.campaign_updates;
CREATE POLICY "Updates on active campaigns are viewable" ON public.campaign_updates
FOR SELECT TO anon, authenticated
USING (
  (auth.uid() IS NOT NULL AND auth.uid() = author_user_id)
  OR EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = campaign_updates.campaign_id AND c.status = 'active')
);

-- platform_settings: only the single configuration row
DROP POLICY IF EXISTS "settings readable by anyone" ON public.platform_settings;
CREATE POLICY "Platform config row readable" ON public.platform_settings
FOR SELECT TO anon, authenticated
USING (id = 1);

-- campaign photos: served via signed URLs; direct reads limited to the owner's folder
DROP POLICY IF EXISTS "Anyone can view campaign photos" ON storage.objects;
CREATE POLICY "Owners can view their campaign photos" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'campaign-photos' AND (storage.foldername(name))[1] = (select auth.uid()::text));