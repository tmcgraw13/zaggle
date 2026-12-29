-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
DO $$
DECLARE
  boss uuid := gen_random_uuid();
  player uuid := gen_random_uuid();
  n int;
  before int;
BEGIN
  INSERT INTO auth.users (id) VALUES (boss), (player);
  INSERT INTO public.profiles (id, display_name, username) VALUES (boss, 'Boss', 'test_pm_b'), (player, 'Pat', 'test_pm_p');
  INSERT INTO public.admins (user_id) VALUES (boss);
  ASSERT (SELECT count(*) FROM public.push_messages) = 8;
  before := coalesce((SELECT sent FROM public.push_stats WHERE kind = 'nudge' AND day = (now() AT TIME ZONE 'America/New_York')::date), 0);
  PERFORM public.count_pushes('nudge', 2, 1, 0, 0), public.count_pushes('nudge', 3, 0, 1, 0);

  -- A player sees and changes nothing.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', player, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  ASSERT (SELECT count(*) FROM public.push_messages) = 0;
  UPDATE public.push_messages SET title = 'hacked' WHERE kind = 'nudge';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0;
  BEGIN
    PERFORM public.admin_push_overview();
    ASSERT false, 'a player read the overview';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- An admin edits wording and timing, but not what a message is.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', boss, 'role', 'authenticated')::text, true);
  UPDATE public.push_messages SET title = '{name} says hi' WHERE kind = 'nudge';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 1;
  ASSERT (public.admin_push_overview() -> 'week' -> 'nudge' ->> 'sent')::int >= before + 5;
  ASSERT jsonb_array_length(public.admin_push_overview() -> 'daily') = 14;
  BEGIN
    UPDATE public.push_messages SET flag = 'nudges' WHERE kind = 'daily';
    ASSERT false, 'an admin changed the flag';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.push_messages SET title = ' ' WHERE kind = 'nudge';
    ASSERT false, 'an empty title was saved';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.push_messages SET from_hour = 21 WHERE kind = 'avatar_offer';
    ASSERT false, 'hours that end before they start were saved';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  RESET ROLE;
  ASSERT NOT has_function_privilege('authenticated', 'public.count_pushes(text,int,int,int,int)', 'EXECUTE');
  RAISE NOTICE 'push_manager: ok';
END $$;
ROLLBACK;
