-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
UPDATE public.feature_flags SET enabled = true WHERE key = 'notification_center';
DO $$
DECLARE
  boss uuid := gen_random_uuid();
  web uuid := gen_random_uuid();
  phone uuid := gen_random_uuid();   -- gets pushes
  quiet uuid := gen_random_uuid();   -- has the app, with pushes off
  banned uuid := gen_random_uuid();
  first uuid := gen_random_uuid();
  second uuid := gen_random_uuid();
  r jsonb;
  n record;
BEGIN
  INSERT INTO auth.users (id) VALUES (boss), (web), (phone), (quiet), (banned);
  INSERT INTO public.profiles (id, display_name, username) VALUES
    (boss, 'Boss', 'test_an_b'), (web, 'Wes', 'test_an_w'), (phone, 'Pho', 'test_an_p'), (quiet, 'Quinn', 'test_an_q'), (banned, 'Bo', 'test_an_x');
  INSERT INTO public.admins (user_id) VALUES (boss);
  INSERT INTO public.banned_players (user_id) VALUES (banned);
  INSERT INTO public.push_tokens (user_id, token, platform, shows_count) VALUES (phone, 'an-ios', 'ios', true), (banned, 'an-banned', 'ios', true);
  INSERT INTO public.events (user_id, type, meta) VALUES
    (web, 'app_open', '{"platform": "web"}'), (quiet, 'app_open', '{"platform": "web"}'), (quiet, 'app_open', '{"platform": "android"}');

  -- Players without the app hear in the bell only.
  r := public.claim_announcement(first, boss, ' Get the app {name} ', 'It is here.', '/get-app', 'no_app', true, false);
  ASSERT r -> 'tokens' = '[]';
  ASSERT EXISTS (SELECT 1 FROM public.notifications WHERE ref = first::text AND user_id = web);
  ASSERT NOT EXISTS (SELECT 1 FROM public.notifications WHERE ref = first::text AND user_id IN (phone, quiet, banned));
  ASSERT (r ->> 'players')::int = (SELECT count(*) FROM public.notifications WHERE ref = first::text);
  ASSERT public.claim_announcement(first, boss, 'Again', 'Again', '', 'everyone', true, true) IS NULL, 'sent twice';

  -- They see it as written; apps that can't show it aren't given it.
  PERFORM set_config('request.jwt.claim.sub', web::text, true);
  SELECT * INTO n FROM public.my_notifications('UTC') WHERE kind = 'announcement';
  ASSERT n.title = 'Get the app {name}' AND n.body = 'It is here.' AND n.page = '/get-app' AND NOT n.read;
  ASSERT NOT EXISTS (SELECT 1 FROM public.my_notifications() WHERE kind = 'announcement');
  PERFORM public.read_notifications('announcement');
  ASSERT (SELECT read FROM public.my_notifications('UTC') WHERE kind = 'announcement');

  -- Everyone, both ways: not banned players, and the icon's number includes it.
  r := public.claim_announcement(second, boss, 'News', 'Hello.', '', 'everyone', true, true);
  ASSERT r -> 'tokens' @> '[{"token": "an-ios"}]' AND NOT r -> 'tokens' @> '[{"token": "an-banned"}]';
  ASSERT (SELECT count(*) FROM public.notifications WHERE ref = second::text AND user_id IN (boss, web, phone, quiet, banned)) = 4;
  ASSERT (SELECT unread FROM public.push_badges(ARRAY['an-ios'])) = 1;

  -- Only a push: nothing in the bell. Only me: nobody else.
  r := public.claim_announcement(gen_random_uuid(), phone, 'Psst', 'Hello.', '', 'me', false, true);
  ASSERT jsonb_array_length(r -> 'tokens') = 1 AND (r ->> 'players')::int = 0;
  r := public.claim_announcement(gen_random_uuid(), boss, 'Test', 'Hello.', '', 'me', true, true);
  ASSERT (r ->> 'players')::int = 1 AND r -> 'tokens' = '[]';

  BEGIN
    PERFORM public.claim_announcement(gen_random_uuid(), boss, 'Nowhere', 'Hello.', '', 'everyone', false, false);
    ASSERT false, 'sent nowhere';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    PERFORM public.claim_announcement(gen_random_uuid(), boss, 'Bad link', 'Hello.', 'https://example.com', 'everyone', true, false);
    ASSERT false, 'linked outside the app';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Only admins see what was sent and who it would reach.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', web, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', web::text, true);
  SET LOCAL ROLE authenticated;
  ASSERT (SELECT count(*) FROM public.announcements) = 0;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', boss, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', boss::text, true);
  ASSERT (SELECT count(*) FROM public.announcements WHERE id IN (first, second)) = 2;
  r := public.admin_push_overview();
  ASSERT (r ->> 'announce_everyone')::int >= 4 AND (r ->> 'announce_no_app')::int BETWEEN 2 AND (r ->> 'announce_everyone')::int - 2;
  RESET ROLE;
  ASSERT NOT has_function_privilege('authenticated', 'public.claim_announcement(uuid,uuid,text,text,text,text,boolean,boolean)', 'EXECUTE');
  ASSERT NOT has_table_privilege('authenticated', 'public.announcements', 'INSERT');
  RAISE NOTICE 'announcements: ok';
END $$;
ROLLBACK;
