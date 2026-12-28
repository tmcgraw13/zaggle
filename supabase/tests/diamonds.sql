-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  cheat uuid := gen_random_uuid();
  -- Long ago, so real local runs never mix in. A Monday.
  wk date := date '2020-01-06';
BEGIN
  INSERT INTO auth.users (id) VALUES (a), (b), (cheat);
  INSERT INTO public.profiles(id, display_name, username) VALUES
    (a,'Ada','test_dia_a'), (b,'Bea','test_dia_b'), (cheat,'Chet','test_dia_c');
  INSERT INTO public.banned_players(user_id) VALUES (cheat);
  INSERT INTO public.friendships(user_a,user_b) VALUES (least(a,b), greatest(a,b));
  INSERT INTO public.daily_challenges(challenge_date, letters)
    SELECT wk + i, 'AELPRSTONID' FROM generate_series(0,13) i;
  INSERT INTO public.daily_runs(user_id, challenge_date, started_at, deadline, score, hand, seq_index)
    SELECT x.u, wk + x.i, (wk + x.i) + x.at, (wk + x.i) + x.at, x.score, ARRAY['A'], 7
    FROM (VALUES
      (a, 0, time '10:00', 50), (b, 0, time '11:00', 40),     -- Ada wins
      (a, 1, time '11:00', 30), (b, 1, time '10:00', 30),     -- tie: Bea started first
      (a, 2, time '10:00', 90),                               -- alone: no diamond
      (a, 3, time '10:00', 0),  (b, 3, time '11:00', 0),      -- all on 0: no diamond
      (a, 4, time '10:00', 20), (b, 4, time '11:00', 10), (cheat, 4, time '09:00', 999), -- banned
      (a, 5, time '10:00', 20), (b, 5, time '11:00', 10),     -- still scoring, see below
      (b, 7, time '10:00', 70)                                -- next week: Bea alone
    ) x(u, i, at, score);
  UPDATE public.daily_runs SET deadline = now() + interval '10 seconds' WHERE user_id = b AND challenge_date = wk + 5;

  PERFORM public.record_winners();
  ASSERT NOT EXISTS (SELECT FROM public.daily_winners WHERE challenge_date = wk + 5), 'day waits for the last run';
  ASSERT NOT EXISTS (SELECT FROM public.weekly_winners WHERE week_start = wk), 'week waits for the last run';
  ASSERT (SELECT user_id FROM public.daily_winners WHERE challenge_date = wk + 4) = a, 'banned players never win';

  UPDATE public.daily_runs SET deadline = started_at WHERE user_id = b AND challenge_date = wk + 5;
  PERFORM public.record_winners();
  PERFORM public.record_winners(); -- again changes nothing

  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  ASSERT public.my_diamonds() = '{"daily": 3, "weekly": 1, "diamonds": 6}', public.my_diamonds()::text;
  ASSERT (SELECT f.diamonds FROM public.my_friends() f WHERE f.user_id = b) = 1, 'friends list';
  ASSERT (SELECT l.diamonds FROM public.leaderboard('friends') l WHERE l.is_me) = 6, 'leaderboard';
  PERFORM * FROM public.leaderboard('today');
  PERFORM * FROM public.leaderboard('week');

  -- A beaten player deleting their account doesn't take the diamonds away.
  DELETE FROM auth.users WHERE id = b;
  PERFORM public.record_winners();
  ASSERT public.my_diamonds()->>'diamonds' = '6', 'kept after a deletion';

  PERFORM set_config('request.jwt.claim.sub', '', true);
  BEGIN
    PERFORM public.my_diamonds();
    RAISE EXCEPTION 'Signed-out caller had access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
ROLLBACK;
