-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t date := public.challenge_day();
  mine jsonb;
  theirs jsonb;
BEGIN
  INSERT INTO auth.users (id) VALUES (a), (b);
  INSERT INTO public.profiles(id, display_name, username) VALUES (a,'Ada','test_my_a'), (b,'Bea','test_my_b');
  INSERT INTO public.friendships(user_a,user_b) VALUES (least(a,b), greatest(a,b));
  INSERT INTO public.daily_challenges(challenge_date, letters)
    SELECT t - i, 'AELPRSTONID' FROM generate_series(0,20) i ON CONFLICT DO NOTHING;
  -- Six days up to today, and eight in a row before that.
  INSERT INTO public.daily_runs(user_id, challenge_date, started_at, deadline, score, hand, seq_index)
    SELECT a, t - i, now() - make_interval(days => i, mins => 5), now() - make_interval(days => i, mins => 4), 10, ARRAY['A'], 7
    FROM generate_series(0,14) i WHERE i <> 6;
  INSERT INTO public.friend_wins(user_id, period, period_start, score) VALUES (a,'day',t-1,10), (a,'week',t-20,70);
  INSERT INTO public.daily_winners(challenge_date, user_id, score, players) VALUES (date '2020-01-06', a, 10, 2);

  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  mine := public.my_stats();
  ASSERT mine->>'streak' = '6' AND mine->>'best_streak' = '8', mine::text;
  ASSERT mine->>'diamonds' = '1' AND mine->>'today_score' = '10', mine::text;

  -- A friend sees exactly the same numbers.
  PERFORM set_config('request.jwt.claim.sub', b::text, true);
  SELECT to_jsonb(f) - 'nudged_today' - 'badges' INTO theirs FROM public.my_friends() f WHERE f.user_id = a;
  ASSERT mine = theirs, format('%s / %s', mine, theirs);

  PERFORM set_config('request.jwt.claim.sub', '', true);
  BEGIN
    PERFORM public.my_stats();
    RAISE EXCEPTION 'Signed-out caller had access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
ROLLBACK;
