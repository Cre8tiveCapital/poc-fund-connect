CREATE TABLE public.referral_payout_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id uuid NOT NULL,
  is_test boolean NOT NULL DEFAULT false,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 1000),
  row_count integer NOT NULL CHECK (row_count > 0),
  earning_ids uuid[] NOT NULL,
  destination text NOT NULL,
  status text NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed','paid','released','needs_review')),
  attempt integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  stripe_transfer_id text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX referral_payout_batches_status_idx ON public.referral_payout_batches (status, created_at);
CREATE INDEX referral_payout_batches_referrer_idx ON public.referral_payout_batches (referrer_user_id);
GRANT ALL ON public.referral_payout_batches TO service_role;
ALTER TABLE public.referral_payout_batches ENABLE ROW LEVEL SECURITY;
-- No policies on purpose: only the service role (which bypasses RLS) may touch payout batches.

ALTER TABLE public.referral_earnings
  ADD COLUMN is_test boolean NOT NULL DEFAULT false,
  ADD COLUMN payout_batch_id uuid REFERENCES public.referral_payout_batches(id);
CREATE INDEX referral_earnings_claimable_idx ON public.referral_earnings (referrer_user_id, is_test)
  WHERE paid_out = false AND payout_batch_id IS NULL;
CREATE INDEX referral_earnings_payout_batch_idx ON public.referral_earnings (payout_batch_id)
  WHERE payout_batch_id IS NOT NULL;

ALTER TABLE public.payout_errors
  ADD COLUMN stripe_error_code text,
  ADD COLUMN payout_batch_id uuid;
CREATE INDEX payout_errors_payout_batch_idx ON public.payout_errors (payout_batch_id) WHERE payout_batch_id IS NOT NULL;

-- Atomically claim every referrer whose unclaimed, unpaid total is at least $10.00 and who has a
-- connected Stripe account. Rows under the threshold are never touched.
CREATE FUNCTION public.claim_referral_payout_batches(_include_test boolean)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  g record;
  v_ids uuid[];
  v_cents bigint;
  v_batch uuid;
  v_updated integer;
  v_created integer := 0;
BEGIN
  FOR g IN
    SELECT e.referrer_user_id, e.is_test, p.stripe_account_id
    FROM public.referral_earnings e
    JOIN public.profiles p ON p.user_id = e.referrer_user_id
    WHERE e.paid_out = false
      AND e.payout_batch_id IS NULL
      AND (_include_test OR NOT e.is_test)
      AND p.stripe_account_id IS NOT NULL AND p.stripe_account_id <> ''
    GROUP BY e.referrer_user_id, e.is_test, p.stripe_account_id
    HAVING sum((e.earning_amount * 100)::bigint) >= 1000
  LOOP
    SELECT array_agg(s.id), coalesce(sum((s.earning_amount * 100)::bigint), 0)
      INTO v_ids, v_cents
    FROM (
      SELECT id, earning_amount
      FROM public.referral_earnings
      WHERE referrer_user_id = g.referrer_user_id
        AND is_test = g.is_test
        AND paid_out = false
        AND payout_batch_id IS NULL
      ORDER BY id
      FOR UPDATE
    ) s;

    IF v_ids IS NULL OR v_cents < 1000 THEN
      CONTINUE; -- another run claimed them first
    END IF;

    INSERT INTO public.referral_payout_batches
      (referrer_user_id, is_test, amount_cents, row_count, earning_ids, destination)
    VALUES
      (g.referrer_user_id, g.is_test, v_cents, array_length(v_ids, 1), v_ids, g.stripe_account_id)
    RETURNING id INTO v_batch;

    UPDATE public.referral_earnings
       SET payout_batch_id = v_batch
     WHERE id = ANY (v_ids) AND paid_out = false AND payout_batch_id IS NULL;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated <> array_length(v_ids, 1) THEN
      RAISE EXCEPTION 'claim mismatch for referrer %', g.referrer_user_id;
    END IF;

    v_created := v_created + 1;
  END LOOP;
  RETURN v_created;
END;
$$;

-- Referrers at or over $10.00 who cannot be paid because no Stripe account is connected.
CREATE FUNCTION public.referral_payout_skipped_no_stripe(_include_test boolean)
RETURNS TABLE (referrer_user_id uuid, is_test boolean, amount_cents bigint, row_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.referrer_user_id, e.is_test, sum((e.earning_amount * 100)::bigint)::bigint, count(*)
  FROM public.referral_earnings e
  LEFT JOIN public.profiles p ON p.user_id = e.referrer_user_id
  WHERE e.paid_out = false
    AND e.payout_batch_id IS NULL
    AND (_include_test OR NOT e.is_test)
    AND (p.stripe_account_id IS NULL OR p.stripe_account_id = '')
  GROUP BY e.referrer_user_id, e.is_test
  HAVING sum((e.earning_amount * 100)::bigint) >= 1000
  ORDER BY e.referrer_user_id, e.is_test;
$$;

-- Take a short exclusive lock on a claimed batch so two runs never work on it together.
CREATE FUNCTION public.lease_referral_payout_batch(_batch_id uuid, _seconds integer)
RETURNS SETOF public.referral_payout_batches
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.referral_payout_batches
     SET locked_until = now() + make_interval(secs => _seconds), updated_at = now()
   WHERE id = _batch_id
     AND status = 'claimed'
     AND (locked_until IS NULL OR locked_until < now())
  RETURNING *;
$$;

-- What the batch's still-unpaid rows add up to right now, in cents.
CREATE FUNCTION public.referral_payout_batch_totals(_batch_id uuid)
RETURNS TABLE (amount_cents bigint, row_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(sum((earning_amount * 100)::bigint), 0)::bigint, count(*)
  FROM public.referral_earnings
  WHERE payout_batch_id = _batch_id AND paid_out = false;
$$;

-- Mark a batch paid with the real Stripe transfer id. Fails unless the rows still add up.
CREATE FUNCTION public.finish_referral_payout_batch(_batch_id uuid, _transfer_id text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b public.referral_payout_batches;
  v_cents bigint;
  v_updated integer;
BEGIN
  SELECT * INTO b FROM public.referral_payout_batches WHERE id = _batch_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payout batch % not found', _batch_id; END IF;
  IF b.status = 'paid' THEN RETURN 0; END IF;
  IF b.status <> 'claimed' THEN RAISE EXCEPTION 'payout batch % is %', _batch_id, b.status; END IF;

  SELECT coalesce(sum((earning_amount * 100)::bigint), 0) INTO v_cents
  FROM public.referral_earnings WHERE payout_batch_id = _batch_id AND paid_out = false;
  IF v_cents <> b.amount_cents THEN
    RAISE EXCEPTION 'payout batch % rows total % cents, expected %', _batch_id, v_cents, b.amount_cents;
  END IF;

  UPDATE public.referral_earnings
     SET paid_out = true, payout_date = now(), stripe_transfer_id = _transfer_id
   WHERE payout_batch_id = _batch_id AND paid_out = false;
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  UPDATE public.referral_payout_batches
     SET status = 'paid', stripe_transfer_id = _transfer_id, completed_at = now(),
         updated_at = now(), locked_until = NULL, last_error = NULL
   WHERE id = _batch_id;

  UPDATE public.payout_errors SET resolved = true
   WHERE payout_batch_id = _batch_id AND resolved = false;

  RETURN v_updated;
END;
$$;

-- Give a batch's rows back to the unpaid pool. Call only after Stripe confirms no transfer exists.
CREATE FUNCTION public.release_referral_payout_batch(_batch_id uuid, _reason text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b public.referral_payout_batches;
  v_updated integer;
BEGIN
  SELECT * INTO b FROM public.referral_payout_batches WHERE id = _batch_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payout batch % not found', _batch_id; END IF;
  IF b.status <> 'claimed' THEN RAISE EXCEPTION 'payout batch % is %', _batch_id, b.status; END IF;

  UPDATE public.referral_earnings SET payout_batch_id = NULL
   WHERE payout_batch_id = _batch_id AND paid_out = false;
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  UPDATE public.referral_payout_batches
     SET status = 'released', attempt = attempt + 1, locked_until = NULL,
         last_error = _reason, updated_at = now()
   WHERE id = _batch_id;
  RETURN v_updated;
END;
$$;

-- Retry path: put a released batch's exact rows back under the same batch id, only if every one
-- of them is still unpaid and unclaimed.
CREATE FUNCTION public.reclaim_referral_payout_batch(_batch_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b public.referral_payout_batches;
  v_dest text;
  v_count integer;
  v_cents bigint;
BEGIN
  SELECT * INTO b FROM public.referral_payout_batches WHERE id = _batch_id FOR UPDATE;
  IF NOT FOUND OR b.status <> 'released' THEN RETURN false; END IF;

  SELECT stripe_account_id INTO v_dest FROM public.profiles WHERE user_id = b.referrer_user_id;
  IF v_dest IS NULL OR v_dest = '' THEN RETURN false; END IF;

  SELECT count(*), coalesce(sum((s.earning_amount * 100)::bigint), 0) INTO v_count, v_cents
  FROM (
    SELECT earning_amount FROM public.referral_earnings
     WHERE id = ANY (b.earning_ids) AND paid_out = false AND payout_batch_id IS NULL
     FOR UPDATE
  ) s;
  IF v_count <> b.row_count OR v_cents <> b.amount_cents THEN RETURN false; END IF;

  UPDATE public.referral_earnings SET payout_batch_id = _batch_id
   WHERE id = ANY (b.earning_ids) AND paid_out = false AND payout_batch_id IS NULL;

  UPDATE public.referral_payout_batches
     SET status = 'claimed', destination = v_dest, locked_until = NULL, updated_at = now()
   WHERE id = _batch_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_referral_payout_batches(boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.referral_payout_skipped_no_stripe(boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lease_referral_payout_batch(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.referral_payout_batch_totals(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_referral_payout_batch(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_referral_payout_batch(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reclaim_referral_payout_batch(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_referral_payout_batches(boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.referral_payout_skipped_no_stripe(boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.lease_referral_payout_batch(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.referral_payout_batch_totals(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_referral_payout_batch(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_referral_payout_batch(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.reclaim_referral_payout_batch(uuid) TO service_role;