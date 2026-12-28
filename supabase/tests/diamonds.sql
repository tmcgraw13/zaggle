-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  cheat uuid := gen_random_uuid();
  -- Long ago, so real local runs never mix in. A Monday.
  wk date := date '2020-01-06';
  p uuid[] := '{}';
BEGIN
  INSERT INTO auth.users (id) VALUES (a), (b), (cheat);
  INSERT INTO public.profiles(id, display_name, username) VALUES
    (a,'Ada','test_dia_a'), (b,'Bea','test_dia_b'), (cheat,'Chet','test_dia_c');
  INSERT INTO public.banned_players(user_id) VALUES (cheat);
  INSERT INTO public.friendships(user_a,user_b) VALUES (least(a,b), greatest(a,b));
  INSERT INTO public.daily_challenges(challenge_date, letters)
    SELECT wk + i, 'AELPRSTONID' FROM generate_series(0,20) i;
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

  -- Ada: 3 days + 1st of the week (5). Bea: 1 day, and 2nd of only two pays nothing.
  ASSERT public._diamonds(a) = 8, public._diamonds(a)::text;
  ASSERT public._diamonds(b) = 1, public._diamonds(b)::text;

  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  ASSERT public.my_stats()->>'diamonds' = '8', 'own row';
  ASSERT (SELECT f.diamonds FROM public.my_friends() f WHERE f.user_id = b) = 1, 'friends list';
  INSERT INTO public.friend_wins(user_id, period, period_start, score) VALUES (a,'week',wk,70), (a,'day',wk,50);
  ASSERT (SELECT l.weekly_wins = 1 AND l.diamonds IS NULL FROM public.leaderboard('friends') l WHERE l.is_me), 'friends board';
  INSERT INTO public.daily_challenges(challenge_date, letters) VALUES (public.challenge_day(), 'AELPRSTONID') ON CONFLICT DO NOTHING;
  INSERT INTO public.daily_runs(user_id, challenge_date, deadline, score, hand, seq_index)
    VALUES (a, public.challenge_day(), now(), 1, ARRAY['A'], 7);
  ASSERT (SELECT l.diamonds = 8 AND l.weekly_wins IS NULL FROM public.leaderboard('today') l WHERE l.is_me), 'today board';
  ASSERT (SELECT l.diamonds = 8 AND l.weekly_wins IS NULL FROM public.leaderboard('week') l WHERE l.is_me), 'week board';

  -- A beaten player deleting their account doesn't take the diamonds away.
  DELETE FROM auth.users WHERE id = b;
  PERFORM public.record_winners();
  ASSERT public._diamonds(a) = 8, 'kept after a deletion';

  -- A week of five: 5, 3 and 1 for the top three, and nothing below.
  FOR i IN 1..5 LOOP
    p[i] := gen_random_uuid();
    INSERT INTO auth.users (id) VALUES (p[i]);
    INSERT INTO public.daily_runs(user_id, challenge_date, started_at, deadline, score, hand, seq_index)
      VALUES (p[i], wk + 14, (wk + 14) + time '10:00', (wk + 14) + time '10:01', 60 - i * 10, ARRAY['A'], 7);
  END LOOP;
  PERFORM public.record_winners();
  -- The first also won the day.
  ASSERT (SELECT array_agg(public._diamonds(u) ORDER BY n) FROM unnest(p) WITH ORDINALITY x(u, n)) = ARRAY[6,3,1,0,0], 'podium';
  ASSERT (SELECT user_id FROM public.weekly_winners WHERE week_start = wk + 14) = p[1], 'winner still recorded';
END;
$$;
ROLLBACK;
