-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
UPDATE public.feature_flags SET enabled = true WHERE key IN ('notification_center', 'nudges', 'live_games', 'room_invites', 'avatar_requests');
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  code text;
  n record;
BEGIN
  INSERT INTO auth.users (id) VALUES (a), (b), (c);
  INSERT INTO public.profiles (id, display_name, username) VALUES (a, 'Ada', 'test_nc_a'), (b, 'Bea', 'test_nc_b'), (c, 'Cy', 'test_nc_c');
  INSERT INTO public.friendships (user_a, user_b) VALUES (least(a,b), greatest(a,b));
  INSERT INTO public.push_tokens (user_id, token, platform, shows_count) VALUES (b, 'nc-new', 'ios', true), (b, 'nc-old', 'ios', false);

  -- A nudge reaches someone whether or not they have a phone; taking it back removes it.
  PERFORM public.claim_nudge(a, b);
  PERFORM set_config('request.jwt.claim.sub', b::text, true);
  SELECT * INTO n FROM public.my_notifications();
  ASSERT n.kind = 'nudge' AND n.display_name = 'Ada' AND NOT n.read;
  DELETE FROM public.nudges WHERE from_user = a AND to_user = b;
  ASSERT (SELECT count(*) FROM public.my_notifications()) = 0;
  PERFORM public.claim_nudge(a, b);

  -- A friend request can be answered from the list, and then it's gone and the sender hears.
  PERFORM set_config('request.jwt.claim.sub', c::text, true);
  PERFORM public.friend_request_by_username('test_nc_b');
  PERFORM set_config('request.jwt.claim.sub', b::text, true);
  ASSERT (SELECT request_id IS NOT NULL FROM public.my_notifications() WHERE kind = 'friend_request');
  -- The app icon gets the same number, on apps that can show one.
  ASSERT (SELECT array_agg(token || unread) FROM public.push_badges(ARRAY['nc-new', 'nc-old'])) = ARRAY['nc-new2'];
  PERFORM public.respond_friend_request((SELECT request_id FROM public.my_notifications() WHERE kind = 'friend_request'), true);
  ASSERT (SELECT count(*) FROM public.my_notifications() WHERE kind = 'friend_request') = 0;
  PERFORM set_config('request.jwt.claim.sub', c::text, true);
  ASSERT (SELECT kind = 'friend_accepted' AND display_name = 'Bea' FROM public.my_notifications());

  -- An invitation can be joined while the room is open, and counts as missed after.
  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  code := public.create_room();
  PERFORM public.claim_room_invites(a, code, b);
  PERFORM set_config('request.jwt.claim.sub', b::text, true);
  ASSERT (SELECT room_code = code FROM public.my_notifications() WHERE kind = 'room_invite');
  PERFORM public.join_room(code);
  ASSERT (SELECT read AND room_code IS NULL FROM public.my_notifications() WHERE kind = 'room_invite');

  -- An avatar shows up when it's ready and is done once it's worn.
  INSERT INTO public.avatar_requests (user_id, description) VALUES (b, 'a dog');
  UPDATE public.avatar_requests SET status = 'ready', avatar_name = 'Rex', file = b || '.gif' WHERE user_id = b;
  ASSERT (SELECT detail = 'Rex' AND NOT read FROM public.my_notifications() WHERE kind = 'avatar_ready');
  UPDATE public.profiles SET icon = 'custom/' || b || '.gif' WHERE id = b;
  ASSERT (SELECT read FROM public.my_notifications() WHERE kind = 'avatar_ready');

  -- Reading one kind leaves the rest; reading is only for yourself.
  PERFORM public.read_notifications('friend_request');
  ASSERT (SELECT unread FROM public.push_badges(ARRAY['nc-new'])) = 1;
  PERFORM set_config('request.jwt.claim.sub', c::text, true);
  PERFORM public.read_notifications();
  ASSERT (SELECT unread FROM public.push_badges(ARRAY['nc-new'])) = 1;
  PERFORM set_config('request.jwt.claim.sub', b::text, true);

  -- Blocked players disappear from the list and the count together.
  INSERT INTO public.player_blocks (blocker, blocked) VALUES (b, a);
  ASSERT (SELECT count(*) FROM public.my_notifications() WHERE display_name = 'Ada') = 0;
  ASSERT (SELECT unread FROM public.push_badges(ARRAY['nc-new'])) = 0;
  DELETE FROM public.player_blocks WHERE blocker = b;
  PERFORM public.read_notifications();
  ASSERT (SELECT bool_and(read) FROM public.my_notifications());

  UPDATE public.notifications SET created_at = now() - interval '15 days' WHERE user_id = b;
  ASSERT (SELECT count(*) FROM public.my_notifications()) = 0, 'kept too long';
  UPDATE public.feature_flags SET enabled = false WHERE key = 'notification_center';
  ASSERT (SELECT count(*) FROM public.push_badges(ARRAY['nc-new'])) = 0;

  ASSERT NOT has_table_privilege('authenticated', 'public.notifications', 'SELECT');
  ASSERT NOT has_function_privilege('authenticated', 'public._visible_notifications(uuid)', 'EXECUTE');
  RAISE NOTICE 'notification_center: ok';
END $$;
ROLLBACK;
