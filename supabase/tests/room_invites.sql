-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
UPDATE public.feature_flags SET enabled = true WHERE key IN ('live_games', 'room_invites');
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  code text;
  code2 text;
  told int;
BEGIN
  INSERT INTO auth.users (id) VALUES (a), (b), (c), (stranger);
  INSERT INTO public.profiles (id, display_name, username) VALUES
    (a, 'Ada', 'test_inv_a'), (b, 'Bea', 'test_inv_b'), (c, 'Cy', 'test_inv_c'), (stranger, 'Sam', 'test_inv_s');
  INSERT INTO public.friendships (user_a, user_b) VALUES (least(a,b), greatest(a,b)), (least(a,c), greatest(a,c));
  INSERT INTO public.push_tokens (user_id, token, platform) VALUES (b, 'test-token-b', 'android');

  ASSERT (SELECT result FROM public.claim_room_invites(a, 'ZZZZ', b)) = 'not_in_room';
  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  code := public.create_room();
  ASSERT (SELECT result FROM public.claim_room_invites(a, code, stranger)) = 'not_friends';
  ASSERT (SELECT result FROM public.claim_room_invites(stranger, code, a)) = 'not_in_room';

  -- One friend, then everyone: the first isn't bothered twice.
  ASSERT (SELECT result = 'ok' AND from_name = 'Ada' AND tokens->0->>'token' = 'test-token-b'
          FROM public.claim_room_invites(a, code, b));
  ASSERT (SELECT array_agg(result ORDER BY result) FROM public.claim_room_invites(a, code)) = ARRAY['already_invited', 'ok'];

  PERFORM set_config('request.jwt.claim.sub', stranger::text, true);
  ASSERT (SELECT count(*) FROM public.my_room_invites()) = 0;
  PERFORM set_config('request.jwt.claim.sub', b::text, true);
  ASSERT (SELECT room_code = code AND display_name = 'Ada' FROM public.my_room_invites());

  -- Declining is final for that room.
  PERFORM public.dismiss_room_invite(a);
  ASSERT (SELECT count(*) FROM public.my_room_invites()) = 0;
  UPDATE public.room_invites SET created_at = now() - interval '5 minutes' WHERE from_user = a AND to_user = b;
  ASSERT (SELECT result FROM public.claim_room_invites(a, code, b)) = 'already_invited';

  -- Accepting clears it.
  PERFORM set_config('request.jwt.claim.sub', c::text, true);
  ASSERT (SELECT count(*) FROM public.my_room_invites()) = 1;
  ASSERT public.join_room(code) = 'ok';
  ASSERT (SELECT count(*) FROM public.my_room_invites()) = 0;
  ASSERT (SELECT result FROM public.claim_room_invites(a, code, c)) = 'already_in';

  -- A new room is a new invitation, but not straight away.
  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  code2 := public.create_room();
  ASSERT (SELECT result FROM public.claim_room_invites(a, code2, c)) = 'wait';
  ASSERT (SELECT result FROM public.claim_room_invites(a, code2, b)) = 'ok';

  -- A block withdraws it.
  PERFORM set_config('request.jwt.claim.sub', b::text, true);
  ASSERT (SELECT count(*) FROM public.my_room_invites()) = 1;
  PERFORM public.block_player(a);
  ASSERT (SELECT count(*) FROM public.my_room_invites()) = 0;
  ASSERT (SELECT result FROM public.claim_room_invites(a, code2, b)) = 'not_friends';

  -- So does the room closing, and the friend's open app is told.
  UPDATE public.room_invites SET created_at = now() - interval '5 minutes' WHERE from_user = a AND to_user = c;
  ASSERT (SELECT result FROM public.claim_room_invites(a, code2, c)) = 'ok';
  PERFORM set_config('request.jwt.claim.sub', c::text, true);
  ASSERT (SELECT count(*) FROM public.my_room_invites()) = 1;
  told := (SELECT count(*) FROM realtime.messages WHERE topic = 'invites:' || c::text);
  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  PERFORM public.leave_room(code2);
  ASSERT NOT EXISTS (SELECT 1 FROM public.rooms r WHERE r.code = code2);
  ASSERT (SELECT count(*) FROM realtime.messages WHERE topic = 'invites:' || c::text) = told + 1;
  PERFORM set_config('request.jwt.claim.sub', c::text, true);
  ASSERT (SELECT count(*) FROM public.my_room_invites()) = 0;

  UPDATE public.feature_flags SET enabled = false WHERE key = 'room_invites';
  ASSERT (SELECT result FROM public.claim_room_invites(a, code2, c)) = 'disabled';

  -- Players can't reach the table or claim invitations themselves.
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.claim_room_invites(a, code2, c);
    RAISE EXCEPTION 'player could claim';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM 1 FROM public.room_invites;
    RAISE EXCEPTION 'player could read invites';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
ROLLBACK;
