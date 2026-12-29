-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
UPDATE public.feature_flags SET enabled = true WHERE key = 'weekly_medals';
DO $$
DECLARE
  p uuid[] := '{}';
  names text[] := ARRAY['Ada','Bea','Cat','Dee'];
  t date := public.challenge_day();
  wk date := public.challenge_week_start(public.challenge_day());
  result jsonb;
BEGIN
  -- Only these fixtures count, whatever was played locally.
  DELETE FROM public.daily_winners WHERE challenge_date = t - 1;
  DELETE FROM public.weekly_podium WHERE week_start = wk - 7;
  FOR i IN 1..4 LOOP
    p[i] := gen_random_uuid();
    INSERT INTO auth.users (id) VALUES (p[i]);
    INSERT INTO public.profiles(id, display_name, username) VALUES (p[i], names[i], 'test_lw_' || i);
  END LOOP;
  PERFORM set_config('request.jwt.claim.sub', p[4]::text, true);

  ASSERT public.leaderboard_winners() = '{"yesterday": [], "week": []}'::jsonb, 'nothing recorded';

  INSERT INTO public.daily_winners(challenge_date, user_id, score, players) VALUES (t - 1, p[1], 40, 1);
  ASSERT public.leaderboard_winners()->'yesterday' = '[]'::jsonb, 'alone';
  UPDATE public.daily_winners SET players = 2 WHERE challenge_date = t - 1;

  INSERT INTO public.weekly_podium(week_start, place, user_id, score, players) VALUES
    (wk - 7, 1, p[1], 90, 4), (wk - 7, 2, p[2], 80, 4), (wk - 7, 3, p[4], 70, 4);
  result := public.leaderboard_winners();
  ASSERT result#>>'{yesterday,0,display_name}' = 'Ada' AND result#>>'{yesterday,0,diamonds}' = '1', 'yesterday';
  ASSERT (SELECT array_agg(x->>'display_name' || (x->>'diamonds') ORDER BY n)
          FROM jsonb_array_elements(result->'week') WITH ORDINALITY e(x, n)) = ARRAY['Ada5','Bea3','Dee1'], 'podium';
  ASSERT result#>>'{week,2,is_me}' = 'true', 'me';
  ASSERT public._diamonds(p[1]) = 6 AND public._diamonds(p[2]) = 3 AND public._diamonds(p[4]) = 1, 'shown is what is paid';

  -- Last of three keeps the medal but beat nobody.
  UPDATE public.weekly_podium SET players = 3 WHERE week_start = wk - 7;
  ASSERT public.leaderboard_winners()#>>'{week,2,diamonds}' = '0', 'last place pays nothing';

  -- Blocked or banned: gone, and nobody moves up.
  INSERT INTO public.player_blocks(blocker, blocked) VALUES (p[4], p[1]);
  result := public.leaderboard_winners();
  ASSERT result->'yesterday' = '[]'::jsonb AND result#>>'{week,0,place}' = '2', 'blocked';
  INSERT INTO public.banned_players(user_id) VALUES (p[2]);
  ASSERT NOT public.leaderboard_winners()::text LIKE '%Bea%', 'banned';

  UPDATE public.feature_flags SET enabled = false WHERE key = 'weekly_medals';
  ASSERT public.leaderboard_winners() IS NULL, 'flag off';

  PERFORM set_config('request.jwt.claim.sub', '', true);
  BEGIN
    PERFORM public.leaderboard_winners();
    RAISE EXCEPTION 'Signed-out caller had access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
ROLLBACK;
