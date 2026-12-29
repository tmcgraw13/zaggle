-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
UPDATE public.feature_flags SET enabled = true WHERE key IN ('notification_center', 'avatar_requests', 'avatar_pushes');
DO $$
DECLARE
  due uuid := gen_random_uuid(); fresh uuid := gen_random_uuid(); asked uuid := gen_random_uuid();
  once uuid := gen_random_uuid(); banned uuid := gen_random_uuid();
  got uuid[];
BEGIN
  INSERT INTO auth.users (id) SELECT unnest(ARRAY[due, fresh, asked, once, banned]);
  INSERT INTO public.profiles (id, display_name, username, created_at)
  SELECT u, 'P', 'test_ob_' || n, now() - CASE WHEN u = fresh THEN interval '1 day' ELSE interval '3 days' END
  FROM unnest(ARRAY[due, fresh, asked, once, banned]) WITH ORDINALITY AS x(u, n);
  INSERT INTO public.events (user_id, type, created_at)
  SELECT u, 'app_open', now() - d * interval '1 day' FROM unnest(ARRAY[due, fresh, asked, banned]) u, unnest(ARRAY[0, 1]) d;
  INSERT INTO public.events (user_id, type) VALUES (once, 'app_open'), (once, 'app_open');
  INSERT INTO public.avatar_requests (user_id, description, status) VALUES (asked, 'a dog', 'declined');
  INSERT INTO public.banned_players (user_id) VALUES (banned);

  UPDATE public.feature_flags SET enabled = false WHERE key = 'avatar_pushes';
  ASSERT public.offer_avatars_in_bell() = 0, 'sent while switched off';
  UPDATE public.feature_flags SET enabled = true WHERE key = 'avatar_pushes';
  PERFORM public.offer_avatars_in_bell();
  SELECT array_agg(user_id) INTO got FROM public.notifications
  WHERE kind = 'avatar_offer' AND user_id IN (due, fresh, asked, once, banned);
  ASSERT got = ARRAY[due], 'wrong players';

  DELETE FROM public.notifications WHERE user_id = due;
  ASSERT public.offer_avatars_in_bell() = 0, 'offered twice';
  PERFORM public._add_notification(due, 'avatar_offer', NULL, '');
  INSERT INTO public.avatar_requests (user_id, description) VALUES (due, 'a fox');
  ASSERT NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = due AND kind = 'avatar_offer'), 'still offered after asking';
  ASSERT NOT has_function_privilege('authenticated', 'public.offer_avatars_in_bell()', 'EXECUTE');
  RAISE NOTICE 'avatar_offer_bell: ok';
END $$;
ROLLBACK;
