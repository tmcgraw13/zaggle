-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
UPDATE public.feature_flags SET enabled = true WHERE key = 'daily_friends';
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t date := public.challenge_day();
  code uuid;
  result jsonb;
  before_stats jsonb;
  stats jsonb;
BEGIN
  INSERT INTO auth.users (id) VALUES (a), (b);
  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  BEGIN
    PERFORM public.admin_daily_retention();
    RAISE EXCEPTION 'Non-admin had access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  INSERT INTO public.admins(user_id) VALUES (a);
  before_stats := public.admin_daily_retention();
  INSERT INTO public.profiles(id, display_name, username)
    VALUES (a,'Ada','test_split_a'), (b,'Bea','test_split_b');
  INSERT INTO public.daily_challenges(challenge_date, letters)
    SELECT t - i, 'AELPRSTONID' FROM generate_series(0,8) i ON CONFLICT DO NOTHING;
  INSERT INTO public.daily_runs(user_id, challenge_date, deadline, score, hand, seq_index)
    SELECT u, t - i, now() - make_interval(days => i, secs => 10),
      CASE WHEN i = 0 AND u = a THEN 12 ELSE 10 END, ARRAY['A','E','L','P','R','S','T'], 7
    FROM unnest(ARRAY[a,b]) u CROSS JOIN unnest(ARRAY[0,1,2,4,7,8]) i;
  INSERT INTO public.events(user_id,type,meta,created_at)
    VALUES (a,'game_finished','{"mode":"daily"}',now() - interval '8 days');
  stats := public.admin_daily_retention();
  ASSERT (stats->>'returned7')::int = (before_stats->>'returned7')::int + 2;
  ASSERT (stats->>'finished')::int = (before_stats->>'finished')::int + 1;
  ASSERT (stats->>'returned1')::int = (before_stats->>'returned1')::int + 2;

  UPDATE public.daily_runs SET words = '[{"word":"sTAR"}]', hand = ARRAY['E','L','P','O','N','I','D']
    WHERE user_id = b AND challenge_date = t RETURNING invite_code INTO code;
  UPDATE public.daily_runs SET words = '[{"word":"sTAR"},{"word":"OPINE"}]', hand = ARRAY['L','D','Z']
    WHERE user_id = b AND challenge_date = t;
  result := public.daily_friends(code);
  ASSERT result#>>'{invitation,username}' = 'test_split_b';
  ASSERT result->'rivals' = '[]'::jsonb;
  INSERT INTO public.friendships(user_a,user_b) VALUES (least(a,b), greatest(a,b));
  UPDATE public.daily_runs SET deadline = now() - interval '1 second' WHERE user_id = a AND challenge_date = t;
  result := public.daily_friends(code);
  ASSERT result#>'{rivals,0,split}' = 'null'::jsonb;
  ASSERT result#>>'{rivals,0,streak}' = '2';
  UPDATE public.daily_runs SET deadline = now() - interval '10 seconds' WHERE user_id = a AND challenge_date = t;
  result := public.daily_friends(code);
  ASSERT result#>>'{rivals,0,split,words,0}' = 'STAR';
  ASSERT result#>>'{rivals,0,split,first,0}' = 'A';
  ASSERT result#>>'{rivals,0,split,next,0}' = 'E';
  ASSERT result#>>'{rivals,0,streak}' = '3';
  ASSERT result#>>'{rivals,0,wins}' = '1';
  ASSERT (result#>>'{rivals,0,ties}')::int = (SELECT count(*) FROM unnest(ARRAY[1,2,4]) i WHERE t - i >= public.challenge_week_start(t));
  SELECT invite_code INTO code FROM public.daily_runs WHERE user_id = b AND challenge_date = t-1;
  ASSERT public.daily_friends(code)#>>'{invitation,expired}' = 'true';
  UPDATE public.daily_runs SET deadline = now() + interval '1 second' WHERE user_id = b AND challenge_date = t;
  ASSERT public.daily_friends(code)#>'{rivals,0,split}' = 'null'::jsonb;
  INSERT INTO public.player_blocks(blocker,blocked) VALUES (b,a);
  ASSERT public.daily_friends(code)->'rivals' = '[]'::jsonb;
  ASSERT public.daily_friends(code)->'invitation' = 'null'::jsonb;
  UPDATE public.feature_flags SET enabled = false WHERE key = 'daily_friends';
  ASSERT public.daily_friends(code) IS NULL;
END;
$$;
ROLLBACK;
