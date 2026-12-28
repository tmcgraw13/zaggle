-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
UPDATE public.feature_flags SET enabled = true WHERE key IN ('live_games', 'room_invites');
DO $$
DECLARE
  host uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  other uuid;
  code text;
  told int;
BEGIN
  INSERT INTO auth.users (id) VALUES (host), (guest);
  INSERT INTO public.profiles (id, display_name, username) VALUES
    (host, 'Ada', 'test_big_host'), (guest, 'Bea', 'test_big_guest');
  INSERT INTO public.friendships (user_a, user_b) VALUES (least(host, guest), greatest(host, guest));
  PERFORM set_config('request.jwt.claim.sub', host::text, true);
  code := public.create_room();

  FOR n IN 1..40 LOOP
    other := gen_random_uuid();
    INSERT INTO auth.users (id) VALUES (other);
    INSERT INTO public.profiles (id, display_name, username) VALUES (other, 'Player', 'test_big_' || n);
    PERFORM set_config('request.jwt.claim.sub', other::text, true);
    ASSERT public.join_room(code) = 'ok';
  END LOOP;

  -- Past the old limit, a friend can still be invited, see it and join.
  ASSERT (SELECT result FROM public.claim_room_invites(host, code, guest)) = 'ok';
  PERFORM set_config('request.jwt.claim.sub', guest::text, true);
  ASSERT (SELECT count(*) FROM public.my_room_invites()) = 1;
  told := (SELECT count(*) FROM realtime.messages WHERE topic = 'room:' || code);
  ASSERT public.join_room(code) = 'ok';
  ASSERT (SELECT count(*) FROM realtime.messages WHERE topic = 'room:' || code) > told;
  ASSERT jsonb_array_length(public.room_state(code) -> 'players') = 42;

  -- Dealing to everyone is one message, and so is one player's word.
  told := (SELECT count(*) FROM realtime.messages WHERE topic = 'room:' || code);
  UPDATE public.room_players SET round = 1 WHERE room_code = code;
  ASSERT (SELECT count(*) FROM realtime.messages WHERE topic = 'room:' || code) = told + 1;
  UPDATE public.room_players SET score = 5 WHERE room_code = code AND user_id = guest;
  ASSERT (SELECT count(*) FROM realtime.messages WHERE topic = 'room:' || code) = told + 2;
  DELETE FROM public.room_players WHERE room_code = code AND user_id = guest;
  ASSERT (SELECT count(*) FROM realtime.messages WHERE topic = 'room:' || code) = told + 3;
END $$;
ROLLBACK;
