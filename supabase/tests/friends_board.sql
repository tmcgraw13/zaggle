-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  wk date := public.challenge_week_start(public.challenge_day());
BEGIN
  INSERT INTO auth.users (id) VALUES (a), (b), (c);
  INSERT INTO public.profiles(id, display_name, username) VALUES
    (a,'Ada','test_fb_a'), (b,'Bea','test_fb_b'), (c,'Cat','test_fb_c');
  INSERT INTO public.friendships(user_a,user_b) SELECT least(a,f), greatest(a,f) FROM unnest(ARRAY[b,c]) f;
  INSERT INTO public.daily_challenges(challenge_date, letters)
    VALUES (wk, 'AELPRSTONID'), (wk - 1, 'AELPRSTONID') ON CONFLICT DO NOTHING;
  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  ASSERT NOT EXISTS (SELECT FROM public.leaderboard('friends')), 'nobody has played';

  INSERT INTO public.daily_runs(user_id, challenge_date, deadline, score, hand, seq_index) VALUES
    (b, wk, now(), 0, ARRAY['A'], 7),       -- started, scored nothing: listed
    (c, wk - 1, now(), 90, ARRAY['A'], 7);  -- last week only: not listed
  ASSERT (SELECT array_agg(l.display_name) FROM public.leaderboard('friends') l) = ARRAY['Bea'], 'only who started this week';

  INSERT INTO public.daily_runs(user_id, challenge_date, deadline, score, hand, seq_index)
    VALUES (a, wk, now(), 5, ARRAY['A'], 7);
  ASSERT (SELECT array_agg(l.display_name || l.rank ORDER BY l.rank) FROM public.leaderboard('friends') l) = ARRAY['Ada1','Bea2'], 'ranked';
  ASSERT (SELECT count(*) FROM public.leaderboard('friends_today')) = 3, 'daily results still list everyone';
END;
$$;
ROLLBACK;
