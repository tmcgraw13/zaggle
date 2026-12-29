-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
UPDATE public.feature_flags SET enabled = true WHERE key IN ('notification_center', 'daily_reminders', 'streak_reminders');
DO $$
DECLARE
  web uuid := gen_random_uuid(); phone uuid := gen_random_uuid(); pal uuid := gen_random_uuid(); banned uuid := gen_random_uuid();
  today date := public.challenge_day();
  n record; k text; h int;
BEGIN
  FOR k IN SELECT d::date::text FROM generate_series(today - 2, today, interval '1 day') d LOOP
    INSERT INTO public.daily_challenges
    SELECT x.* FROM (SELECT * FROM public.daily_challenges ORDER BY challenge_date DESC LIMIT 1) c
    CROSS JOIN LATERAL jsonb_populate_record(NULL::public.daily_challenges, to_jsonb(c) || jsonb_build_object('challenge_date', k)) x
    ON CONFLICT DO NOTHING;
  END LOOP;
  UPDATE public.daily_challenges SET status = 'approved' WHERE challenge_date = today;
  INSERT INTO auth.users (id) SELECT unnest(ARRAY[web, phone, pal, banned]);
  INSERT INTO public.profiles (id, display_name, username)
  SELECT u, 'P' || x, 'test_bp_' || x FROM unnest(ARRAY[web, phone, pal, banned]) WITH ORDINALITY AS t(u, x);
  INSERT INTO public.friendships (user_a, user_b) VALUES (least(web, pal), greatest(web, pal));
  INSERT INTO public.banned_players (user_id) VALUES (banned);

  -- Everything that can be pushed has a place in the bell.
  FOR k IN SELECT DISTINCT CASE kind WHEN 'daily_friends' THEN 'daily' ELSE kind END FROM public.push_messages LOOP
    INSERT INTO public.notifications (user_id, kind, ref) VALUES (pal, k, 'x');
  END LOOP;

  -- Before the hour set in the admin panel there's nothing; from then on there is.
  h := extract(hour FROM now() AT TIME ZONE 'America/New_York');
  IF h BETWEEN 5 AND 22 THEN
    UPDATE public.push_messages SET from_hour = h + 1 WHERE kind = 'daily';
    PERFORM public._add_due_reminders(web, 'America/New_York');
    ASSERT NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = web), 'too early';
  END IF;
  IF h >= 4 THEN
    UPDATE public.push_messages SET from_hour = h WHERE kind = 'daily';
  ELSE
    UPDATE public.push_messages SET from_hour = 9 WHERE kind = 'daily';
  END IF;
  UPDATE public.push_messages SET title = 'Edited title' WHERE kind = 'daily';
  UPDATE public.push_messages SET body = 'Edited {friends}' WHERE kind = 'daily_friends';

  PERFORM set_config('request.jwt.claim.sub', web::text, true);
  ASSERT (SELECT count(*) FROM public.my_notifications()) = 0, 'an old app got a reminder';
  SELECT * INTO n FROM public.my_notifications('America/New_York');
  ASSERT n.kind = 'daily' AND NOT n.read AND n.title = 'Edited title', 'web player has no reminder';
  -- Read stays read, and it isn't added twice.
  PERFORM public.read_notifications('daily_friends');
  ASSERT (SELECT count(*) = 1 AND bool_and(read) FROM public.my_notifications('America/New_York')), 'unread again';
  ASSERT (SELECT count(*) FROM public.my_notifications()) = 0, 'an old app got a reminder';
  ASSERT (SELECT count(*) FROM public.my_notifications('Not/AZone')) = 1;

  -- A friend plays: same words as the push for that.
  INSERT INTO public.daily_runs (user_id, challenge_date, deadline, hand, seq_index) VALUES (pal, today, now(), '{}', 0);
  SELECT * INTO n FROM public.my_notifications('America/New_York');
  ASSERT n.body = 'Edited {friends}' AND n."values"->>'friends' = '1 friend', n::text;

  -- A streak warning replaces it; the daily one doesn't come back.
  INSERT INTO public.daily_runs (user_id, challenge_date, deadline, hand, seq_index)
  SELECT web, d, now(), '{}', 0 FROM unnest(ARRAY[today - 1, today - 2]) d;
  PERFORM public._remind_in_bell(web, 'daily');
  PERFORM public._remind_in_bell(web, 'streak');
  PERFORM public._remind_in_bell(web, 'daily');
  SELECT * INTO n FROM public.my_notifications('America/New_York');
  ASSERT n.kind = 'streak' AND (n."values"->>'days')::int = 2 AND (n."values"->>'hours')::int BETWEEN 1 AND 24, n::text;
  ASSERT (SELECT count(*) FROM public.my_notifications('America/New_York')) = 1, 'more than one reminder';

  -- Playing clears it, and it stays away.
  INSERT INTO public.daily_runs (user_id, challenge_date, deadline, hand, seq_index) VALUES (web, today, now(), '{}', 0);
  ASSERT (SELECT count(*) FROM public.my_notifications('America/New_York')) = 0, 'reminded after playing';

  -- A push puts the same thing in the bell, and on the icon, before it's sent.
  INSERT INTO public.push_tokens (user_id, token, platform, tz, shows_count) VALUES (phone, 'bp-1', 'ios', 'America/New_York', true);
  ASSERT (SELECT count(*) FROM public.claim_daily_reminders(extract(hour FROM now() AT TIME ZONE 'America/New_York')::int) WHERE token = 'bp-1') = 1;
  ASSERT (SELECT unread FROM public.push_badges(ARRAY['bp-1'])) = 1, 'push without a bell';
  INSERT INTO public.daily_runs (user_id, challenge_date, deadline, hand, seq_index)
  SELECT phone, d, now(), '{}', 0 FROM unnest(ARRAY[today - 1, today - 2]) d;
  DELETE FROM public.notifications WHERE user_id = phone;
  -- The warning's hour starts now, whatever time this runs (rolled back).
  EXECUTE $f$CREATE OR REPLACE FUNCTION public._streak_reminder_at(p_tz text, p_now timestamptz)
    RETURNS TABLE (remind_at timestamptz, ends_at timestamptz) LANGUAGE sql STABLE SET search_path = ''
    AS 'SELECT p_now - interval ''1 minute'', p_now + interval ''3 hours'''$f$;
  ASSERT (SELECT count(*) FROM public.claim_streak_reminders() WHERE token = 'bp-1' AND streak = 2 AND hours_left = 3) = 1;
  ASSERT (SELECT kind FROM public._visible_notifications(phone)) = 'streak', 'streak push without a bell';
  -- And without a push, from the app asking.
  DELETE FROM public.notifications WHERE user_id = phone;
  PERFORM set_config('request.jwt.claim.sub', phone::text, true);
  SELECT * INTO n FROM public.my_notifications('America/New_York');
  ASSERT n.kind = 'streak' AND n."values" = '{"days": 2, "hours": 3}', n::text;

  -- Yesterday's is gone.
  DELETE FROM public.notifications WHERE user_id = phone;
  INSERT INTO public.notifications (user_id, kind, ref) VALUES (phone, 'daily', (today - 1)::text);
  ASSERT (SELECT count(*) FROM public._visible_notifications(phone)) = 0, 'old reminder';

  PERFORM public._remind_in_bell(banned, 'daily');
  UPDATE public.feature_flags SET enabled = false WHERE key = 'daily_reminders';
  PERFORM public._remind_in_bell(phone, 'daily');
  ASSERT NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = banned OR (user_id = phone AND ref = today::text));

  ASSERT NOT has_function_privilege('authenticated', 'public._remind_in_bell(uuid, text)', 'EXECUTE');
  ASSERT NOT has_function_privilege('anon', 'public.my_notifications(text)', 'EXECUTE');
  ASSERT has_function_privilege('authenticated', 'public.my_notifications(text)', 'EXECUTE');
  RAISE NOTICE 'bell_matches_push: ok';
END $$;
ROLLBACK;
