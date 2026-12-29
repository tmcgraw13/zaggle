-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
UPDATE public.feature_flags SET enabled = true WHERE key IN ('avatar_pushes', 'avatar_requests');
DO $$
DECLARE
  ids uuid[] := ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 10));
  noon text := (SELECT name FROM pg_timezone_names WHERE extract(hour FROM now() AT TIME ZONE name) = 12 LIMIT 1);
  night text := (SELECT name FROM pg_timezone_names WHERE extract(hour FROM now() AT TIME ZONE name) = 3 LIMIT 1);
  due text[];
BEGIN
  -- 1 due an offer, 2 too new, 3 opened on one day only, 4 waiting for theirs, 5 declined,
  -- 6 ready, 7 ready and worn, 8 ready but it's night, 9 offer but it's night, 10 worn, then switched away
  FOR n IN 1..10 LOOP
    INSERT INTO auth.users (id) VALUES (ids[n]);
    INSERT INTO public.profiles (id, display_name, username, created_at)
    VALUES (ids[n], 'P' || n, 'test_av_' || n, now() - CASE WHEN n = 2 THEN interval '1 day' ELSE interval '3 days' END);
    INSERT INTO public.push_tokens (user_id, token, platform, tz)
    VALUES (ids[n], 'av-' || n, 'ios', CASE WHEN n IN (8, 9) THEN night ELSE noon END);
    INSERT INTO public.events (user_id, type, created_at) VALUES (ids[n], 'app_open', now());
    IF n <> 3 THEN INSERT INTO public.events (user_id, type, created_at) VALUES (ids[n], 'app_open', now() - interval '1 day'); END IF;
  END LOOP;
  INSERT INTO public.avatar_requests (user_id, description, status) VALUES (ids[4], 'a dog', 'open'), (ids[5], 'a dog', 'declined');
  INSERT INTO public.avatar_requests (user_id, description, status, avatar_name, file)
  SELECT ids[x], 'a dog', 'ready', 'Rex', ids[x] || '.gif' FROM unnest(ARRAY[6, 7, 8, 10]) x;
  UPDATE public.profiles p SET icon = 'custom/' || p.id || '.gif' WHERE p.id IN (ids[7], ids[10]);
  UPDATE public.profiles p SET icon = 'dog' WHERE p.id = ids[10];

  due := ARRAY(SELECT token || ' ' || kind || coalesce(' ' || avatar_name, '') FROM public.claim_avatar_pushes() WHERE token LIKE 'av-%' ORDER BY token);
  ASSERT due = ARRAY['av-1 offer', 'av-6 ready Rex'], due::text;
  ASSERT (SELECT count(*) FROM public.claim_avatar_pushes() WHERE token LIKE 'av-%') = 0, 'told twice';

  -- Redrawn: it's a new avatar, so tell them again.
  UPDATE public.avatar_requests SET file = ids[1] || '.gif' WHERE user_id = ids[7];
  ASSERT (SELECT array_agg(token) FROM public.claim_avatar_pushes() WHERE token LIKE 'av-%') = ARRAY['av-7'];

  -- Offers stop when requests close; both stop with the flag.
  UPDATE public.push_tokens SET tz = noon WHERE token IN ('av-8', 'av-9');
  UPDATE public.feature_flags SET enabled = false WHERE key = 'avatar_pushes';
  ASSERT (SELECT count(*) FROM public.claim_avatar_pushes()) = 0;
  UPDATE public.feature_flags SET enabled = (key = 'avatar_pushes') WHERE key IN ('avatar_pushes', 'avatar_requests');
  ASSERT (SELECT array_agg(token) FROM public.claim_avatar_pushes() WHERE token LIKE 'av-%') = ARRAY['av-8'];

  ASSERT NOT has_function_privilege('authenticated', 'public.claim_avatar_pushes()', 'EXECUTE');
  RAISE NOTICE 'avatar_pushes: ok';
END $$;
ROLLBACK;
