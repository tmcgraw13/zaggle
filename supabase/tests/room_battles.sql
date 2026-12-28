-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  d uuid;
  r record;
BEGIN
  INSERT INTO auth.users (id) VALUES (a), (b);
  INSERT INTO public.profiles(id, display_name, username) VALUES (a,'Ada','test_bat_a'), (b,'Bea','test_bat_b');
  INSERT INTO public.friendships(user_a,user_b) VALUES (least(a,b), greatest(a,b));
  FOR r IN SELECT * FROM (VALUES
    (interval '-1 hour',  10,   20),  -- counts
    (interval '-1 hour',  0,    20),  -- counts: Ada was there, just didn't score
    (interval '-1 hour',  0,    0),   -- nobody scored
    (interval '-1 hour',  10,   NULL),-- alone in the room
    (interval '1 minute', 10,   20)   -- still being played
  ) x(ends, mine, theirs) LOOP
    INSERT INTO public.duels (started_at, deadline) VALUES (now() - interval '2 hours', now() + r.ends) RETURNING id INTO d;
    INSERT INTO public.duel_players (duel_id, user_id, score) VALUES (d, a, r.mine);
    IF r.theirs IS NOT NULL THEN
      INSERT INTO public.duel_players (duel_id, user_id, score) VALUES (d, b, r.theirs);
    END IF;
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  ASSERT public._room_battles(a) = 2, public._room_battles(a)::text;
  ASSERT public.duel_stats()#>>'{totals,played}' = '2', 'matches the duel stats page';
  ASSERT (SELECT f.room_battles FROM public.my_friends() f WHERE f.user_id = b) = 2, 'friends list';
  ASSERT (SELECT l.room_battles FROM public.leaderboard('friends') l WHERE l.is_me) = 2, 'leaderboard';
  PERFORM * FROM public.leaderboard('today');
  PERFORM * FROM public.leaderboard('week');
END;
$$;
ROLLBACK;
