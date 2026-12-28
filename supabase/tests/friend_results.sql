-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
UPDATE public.feature_flags SET enabled = true WHERE key = 'weekly_medals';
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  t date := public.challenge_day();
  wk date := public.challenge_week_start(public.challenge_day());
  result jsonb;
BEGIN
  INSERT INTO auth.users (id) VALUES (a), (b), (c), (d), (stranger);
  INSERT INTO public.profiles(id, display_name, username) VALUES
    (a,'Ada','test_res_a'), (b,'Bea','test_res_b'), (c,'Cat','test_res_c'),
    (d,'Dee','test_res_d'), (stranger,'Stranger','test_res_s');
  INSERT INTO public.daily_challenges(challenge_date, letters)
    SELECT wk - 8 + i, 'AELPRSTONID' FROM generate_series(0,15) i WHERE wk - 8 + i <= t ON CONFLICT DO NOTHING;
  PERFORM set_config('request.jwt.claim.sub', a::text, true);

  -- Nobody to beat: playing alone wins nothing.
  INSERT INTO public.daily_runs(user_id, challenge_date, started_at, deadline, score, hand, seq_index)
    VALUES (a, wk - 7, now() - interval '9 days', now() - interval '9 days', 50, ARRAY['A'], 7);
  result := public.friend_results();
  ASSERT result->'week' = '[]'::jsonb, 'alone';
  ASSERT result->'yesterday' = 'null'::jsonb, 'alone yesterday';

  INSERT INTO public.friendships(user_a,user_b)
    SELECT least(a,f), greatest(a,f) FROM unnest(ARRAY[b,c,d]) f;
  INSERT INTO public.daily_runs(user_id, challenge_date, started_at, deadline, score, hand, seq_index) VALUES
    -- Ties with Ada on 50 but started first; two days add up.
    (b, wk - 7, now() - interval '10 days', now() - interval '9 days', 20, ARRAY['A'], 7),
    (b, wk - 6, now() - interval '8 days', now() - interval '8 days', 30, ARRAY['A'], 7),
    (c, wk - 7, now() - interval '9 days', now() - interval '9 days', 0, ARRAY['A'], 7),
    -- The Sunday before last week and strangers never count.
    (d, wk - 8, now() - interval '11 days', now() - interval '11 days', 900, ARRAY['A'], 7),
    (stranger, wk - 7, now() - interval '9 days', now() - interval '9 days', 999, ARRAY['A'], 7);
  result := public.friend_results();
  ASSERT jsonb_array_length(result->'week') = 2, 'a score of 0 gets no medal';
  ASSERT result#>>'{week,0,display_name}' = 'Bea' AND result#>>'{week,0,score}' = '50', 'tie goes to the first to start';
  ASSERT result#>>'{week,1,display_name}' = 'Ada' AND result#>>'{week,1,is_me}' = 'true', 'silver is me';

  -- This week's scores don't move last week's medals.
  INSERT INTO public.daily_runs(user_id, challenge_date, started_at, deadline, score, hand, seq_index)
    VALUES (d, wk, now() - interval '1 hour', now() - interval '1 hour', 800, ARRAY['A'], 7);
  ASSERT public.friend_results()->'week' = result->'week', 'Monday starts a new week';

  -- Yesterday has a single winner.
  DELETE FROM public.daily_runs WHERE challenge_date = t - 1 AND user_id IN (a,b,c,d);
  INSERT INTO public.daily_runs(user_id, challenge_date, started_at, deadline, score, hand, seq_index) VALUES
    (a, t - 1, now() - interval '1 day', now() - interval '1 day', 5, ARRAY['A'], 7),
    (c, t - 1, now() - interval '1 day', now() - interval '1 day', 9, ARRAY['A'], 7);
  result := public.friend_results();
  ASSERT result#>>'{yesterday,display_name}' = 'Cat' AND result#>>'{yesterday,score}' = '9', 'yesterday';

  -- Nothing is announced while a run may still be scoring.
  UPDATE public.daily_runs SET deadline = now() + interval '5 seconds' WHERE user_id = c AND challenge_date = t - 1;
  ASSERT public.friend_results()->'yesterday' = 'null'::jsonb, 'still scoring';
  UPDATE public.daily_runs SET deadline = now() - interval '1 day' WHERE user_id = c AND challenge_date = t - 1;

  -- Blocked either way, or banned: gone from the results.
  INSERT INTO public.player_blocks(blocker,blocked) VALUES (b,a);
  ASSERT NOT public.friend_results()::text LIKE '%Bea%', 'blocked';
  INSERT INTO public.banned_players(user_id) VALUES (c);
  ASSERT NOT public.friend_results()::text LIKE '%Cat%', 'banned';

  UPDATE public.feature_flags SET enabled = false WHERE key = 'weekly_medals';
  ASSERT public.friend_results() IS NULL, 'flag off';

  PERFORM set_config('request.jwt.claim.sub', '', true);
  BEGIN
    PERFORM public.friend_results();
    RAISE EXCEPTION 'Signed-out caller had access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
ROLLBACK;
