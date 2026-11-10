CREATE OR REPLACE FUNCTION public.sync_cosign_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target uuid;
  new_count integer;
  s record;
  recent integer;
  c record;
  owner_user uuid;
  marked integer;
BEGIN
  target := COALESCE(NEW.comment_id, OLD.comment_id);

  -- Serialize concurrent cosigns on the same comment, then count with a fresh snapshot.
  PERFORM 1 FROM public.campaign_comments WHERE id = target FOR UPDATE;
  SELECT count(*) INTO new_count FROM public.comment_cosigns cc WHERE cc.comment_id = target;
  UPDATE public.campaign_comments SET cosign_count = new_count WHERE id = target;

  IF TG_OP <> 'INSERT' THEN
    RETURN OLD;
  END IF;

  SELECT viral_like_threshold, viral_velocity_likes, viral_velocity_window_minutes
    INTO s FROM public.platform_settings WHERE id = 1;
  IF s IS NULL THEN RETURN NEW; END IF;

  SELECT id, campaign_id, author_id, verified_viral_at, viral_review_status
    INTO c FROM public.campaign_comments WHERE id = target;

  IF c.verified_viral_at IS NOT NULL OR c.viral_review_status = 'pending_review' THEN
    RETURN NEW;
  END IF;

  IF new_count < s.viral_like_threshold THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO recent FROM public.comment_cosigns
    WHERE comment_id = target
      AND created_at > now() - make_interval(mins => s.viral_velocity_window_minutes);

  IF recent >= s.viral_velocity_likes THEN
    UPDATE public.campaign_comments SET viral_review_status = 'pending_review'
      WHERE id = target AND viral_review_status <> 'pending_review' AND verified_viral_at IS NULL;
    GET DIAGNOSTICS marked = ROW_COUNT;
    IF marked = 1 THEN
      INSERT INTO public.audit_log (event_type, subject_type, subject_id, details)
      VALUES ('viral_comment_velocity_review', 'comment', target,
        jsonb_build_object('cosign_count', new_count, 'recent_likes', recent));
    END IF;
    RETURN NEW;
  END IF;

  -- Only the first transaction to cross the threshold marks the comment.
  UPDATE public.campaign_comments
    SET verified_viral_at = now(), viral_review_status = 'approved', is_pinned = true
    WHERE id = target AND verified_viral_at IS NULL;
  GET DIAGNOSTICS marked = ROW_COUNT;
  IF marked = 0 THEN RETURN NEW; END IF;

  -- Comment author_id is the auth user id (older rows may hold a profile id).
  SELECT user_id INTO owner_user FROM public.profiles
    WHERE user_id = c.author_id OR id = c.author_id LIMIT 1;
  IF owner_user IS NOT NULL THEN
    UPDATE public.profiles SET viral_voice_at = COALESCE(viral_voice_at, now()) WHERE user_id = owner_user;
    INSERT INTO public.user_notifications (user_id, kind, title, body, link)
    VALUES (owner_user, 'comment_viral', 'Your comment is blowing up! 🎉',
      'Your comment crossed ' || new_count || ' cosigns and is now featured in the Community Spotlight.',
      '/campaigns/' || c.campaign_id);
  END IF;

  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.sync_cosign_count() FROM PUBLIC, anon, authenticated;