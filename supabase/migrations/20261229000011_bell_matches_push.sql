-- ============================================================
-- Zaggle: every push is also in the bell, with the same words
-- ============================================================
-- Adds the daily and streak reminders, which were only pushed. There is one
-- reminder at a time, and it's gone once the player plays or the day ends.
-- * A push adds its reminder here as it's claimed (claim_*_reminders).
-- * Everyone else, web players included, gets it when their app reads the bell:
--   my_notifications(p_tz) adds what is due by the clock of the device asking.
-- The wording comes from push_messages, so an edit in the admin panel changes both.
-- Push this before releasing the app that passes p_tz. Older apps don't pass it
-- and aren't sent reminders, which they couldn't show.

ALTER TABLE public.notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('daily', 'streak', 'nudge', 'friend_request', 'friend_accepted', 'room_invite', 'avatar_ready', 'avatar_offer'));

-- Adds today's reminder, unless it's already there (read or not) or no longer needed.
CREATE OR REPLACE FUNCTION public._remind_in_bell(p_user uuid, p_kind text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date := public.challenge_day();
BEGIN
  IF (SELECT count(*) FROM public.feature_flags f
      WHERE f.enabled AND f.key IN ('notification_center', CASE p_kind WHEN 'streak' THEN 'streak_reminders' ELSE 'daily_reminders' END)) < 2
     OR NOT EXISTS (SELECT 1 FROM public.daily_challenges c WHERE c.challenge_date = today AND c.status = 'approved')
     OR EXISTS (SELECT 1 FROM public.daily_runs r WHERE r.user_id = p_user AND r.challenge_date = today)
     OR EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = p_user)
     -- The streak warning takes the daily reminder's place, not the other way round.
     OR EXISTS (SELECT 1 FROM public.notifications n
                WHERE n.user_id = p_user AND n.ref = today::text AND n.kind IN (p_kind, 'streak')) THEN
    RETURN;
  END IF;
  DELETE FROM public.notifications n WHERE n.user_id = p_user AND n.kind IN ('daily', 'streak');
  INSERT INTO public.notifications (user_id, kind, ref) VALUES (p_user, p_kind, today::text) ON CONFLICT DO NOTHING;
  IF FOUND THEN PERFORM public._notifications_changed(p_user); END IF;
END;
$$;

-- What a player with this clock should have been reminded of by now: the same hours as the pushes.
CREATE OR REPLACE FUNCTION public._add_due_reminders(p_user uuid, p_tz text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today  date := public.challenge_day();
  zone   text := CASE WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_tz)
                      THEN p_tz ELSE 'America/New_York' END;
  starts timestamp;  -- the drop, on this clock
  daily  timestamp;
BEGIN
  SELECT (w.ends_at - interval '1 day') AT TIME ZONE zone INTO starts FROM public._streak_reminder_at(zone, now()) w;
  daily := starts::date + make_interval(hours => coalesce((SELECT m.from_hour FROM public.push_messages m WHERE m.kind = 'daily'), 9));
  IF daily < starts THEN daily := daily + interval '1 day'; END IF;

  IF now() >= (SELECT w.remind_at FROM public._streak_reminder_at(zone, now()) w)
     AND (SELECT count(*) FROM public.daily_runs r WHERE r.user_id = p_user AND r.challenge_date IN (today - 1, today - 2)) = 2 THEN
    PERFORM public._remind_in_bell(p_user, 'streak');
  END IF;
  IF now() AT TIME ZONE zone >= daily THEN
    PERFORM public._remind_in_bell(p_user, 'daily');
  END IF;
END;
$$;

-- The list and the icon's number: a reminder only counts on its day, until they play.
CREATE OR REPLACE FUNCTION public._visible_notifications(p_user uuid)
RETURNS SETOF public.notifications LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT n.* FROM public.notifications n
  WHERE n.user_id = p_user
    AND n.created_at > now() - interval '14 days'
    AND (n.from_user IS NULL OR NOT public._hidden_from(p_user, n.from_user))
    AND (n.kind NOT IN ('daily', 'streak') OR (
      n.ref = public.challenge_day()::text
      AND NOT EXISTS (SELECT 1 FROM public.daily_runs r WHERE r.user_id = p_user AND r.challenge_date = public.challenge_day())))
    AND EXISTS (SELECT 1 FROM public.feature_flags f WHERE f.key = 'notification_center' AND f.enabled)
  ORDER BY n.created_at DESC LIMIT 50;
$$;

-- title and body are the push's wording, with {words} for the app to fill in from "values".
-- They're empty for what isn't pushed (friend_accepted).
DROP FUNCTION public.my_notifications();
CREATE FUNCTION public.my_notifications(p_tz text DEFAULT NULL)
RETURNS TABLE (id uuid, kind text, display_name text, icon text, detail text, created_at timestamptz, read boolean,
               request_id uuid,   -- a friend request to answer
               room_code text,    -- an invitation that's still open
               title text, body text, "values" jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  me      uuid := auth.uid();
  today   date := public.challenge_day();
  friends integer;
BEGIN
  IF p_tz IS NOT NULL THEN
    BEGIN
      PERFORM public._add_due_reminders(me, p_tz);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'bell reminder failed: %', SQLERRM;  -- the rest of the list still shows
    END;
  END IF;
  SELECT count(*) INTO friends FROM public.friend_ids(me) AS f(id)
  JOIN public.daily_runs r ON r.user_id = f.id AND r.challenge_date = today;

  RETURN QUERY
  SELECT n.id, n.kind, p.display_name, p.icon, n.detail, n.created_at, n.read_at IS NOT NULL,
         CASE WHEN n.kind = 'friend_request' THEN
           (SELECT r.id FROM public.friend_requests r WHERE r.from_user = n.from_user AND r.to_user = n.user_id AND r.status = 'pending') END,
         CASE WHEN n.kind = 'room_invite' THEN
           (SELECT i.room_code FROM public.my_room_invites() i WHERE i.user_id = n.from_user AND i.room_code = n.ref) END,
         m.title, m.body,
         CASE n.kind
           WHEN 'daily' THEN jsonb_build_object('friends', friends || CASE WHEN friends = 1 THEN ' friend' ELSE ' friends' END)
           WHEN 'streak' THEN jsonb_build_object('days', public.daily_streak(me), 'hours',
             (SELECT greatest(1, round(extract(epoch FROM (w.ends_at - now())) / 3600))::int FROM public._streak_reminder_at('America/New_York', now()) w))
           WHEN 'room_invite' THEN jsonb_build_object('name', p.display_name, 'code', n.ref)
           WHEN 'avatar_ready' THEN jsonb_build_object('avatar', coalesce(n.detail, ''))
           ELSE jsonb_build_object('name', p.display_name)
         END
  FROM public._visible_notifications(me) n
  LEFT JOIN public.profiles p ON p.id = n.from_user
  LEFT JOIN public.push_messages m ON m.kind = CASE WHEN n.kind = 'daily' AND friends > 0 THEN 'daily_friends' ELSE n.kind END
  WHERE p_tz IS NOT NULL OR n.kind NOT IN ('daily', 'streak')
  ORDER BY n.created_at DESC;
END;
$$;

-- Both daily pushes are the same line in the bell.
CREATE OR REPLACE FUNCTION public.read_notifications(p_kind text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.notifications SET read_at = now()
  WHERE user_id = auth.uid() AND read_at IS NULL
    AND (p_kind IS NULL OR kind = CASE p_kind WHEN 'daily_friends' THEN 'daily' ELSE p_kind END);
  IF FOUND THEN PERFORM public._notifications_changed(auth.uid()); END IF;
END;
$$;

-- Playing takes the reminder away on every open device.
CREATE OR REPLACE FUNCTION public._reminder_done()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.notifications WHERE user_id = NEW.user_id AND kind IN ('daily', 'streak');
  IF FOUND THEN PERFORM public._notifications_changed(NEW.user_id); END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'clearing the reminder failed: %', SQLERRM;  -- never blocks a run
  RETURN NULL;
END;
$$;
CREATE TRIGGER daily_runs_reminder_done AFTER INSERT ON public.daily_runs
  FOR EACH ROW EXECUTE FUNCTION public._reminder_done();

-- ------------------------------------------------- pushes: as before, plus the bell
CREATE OR REPLACE FUNCTION public.claim_daily_reminders(p_hour integer DEFAULT 9)
RETURNS TABLE (user_id uuid, token text, platform text, apns_env text, friends_played integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date := public.challenge_day();
BEGIN
  IF NOT coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'daily_reminders'), false)
     OR NOT EXISTS (SELECT 1 FROM public.daily_challenges WHERE challenge_date = today AND status = 'approved') THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH due AS (
    SELECT DISTINCT t.user_id
    FROM public.push_tokens t
    WHERE extract(hour FROM (now() AT TIME ZONE t.tz)) = p_hour
      AND NOT EXISTS (SELECT 1 FROM public.daily_runs r WHERE r.user_id = t.user_id AND r.challenge_date = today)
  ), claimed AS (
    INSERT INTO public.notification_log (user_id, kind, day)
    SELECT d.user_id, 'daily_reminder', today FROM due d
    ON CONFLICT DO NOTHING
    RETURNING notification_log.user_id
  )
  SELECT t.user_id, t.token, t.platform, t.apns_env,
         (SELECT count(*)::int FROM public.friend_ids(t.user_id) AS f(id)
          JOIN public.daily_runs r ON r.user_id = f.id AND r.challenge_date = today)
  FROM claimed c
  JOIN public.push_tokens t ON t.user_id = c.user_id;

  BEGIN
    PERFORM public._remind_in_bell(l.user_id, 'daily') FROM public.notification_log l
    WHERE l.kind = 'daily_reminder' AND l.day = today;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'bell reminder failed: %', SQLERRM;  -- the push still goes out
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_streak_reminders()
RETURNS TABLE (user_id uuid, token text, platform text, apns_env text, streak integer, hours_left integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date := public.challenge_day();
BEGIN
  IF NOT coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'streak_reminders'), false)
     OR NOT EXISTS (SELECT 1 FROM public.daily_challenges WHERE challenge_date = today AND status = 'approved') THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH due AS (
    SELECT DISTINCT t.user_id
    FROM public.push_tokens t
    CROSS JOIN LATERAL public._streak_reminder_at(t.tz, now()) w
    WHERE now() >= w.remind_at AND now() < w.remind_at + interval '1 hour'
      AND NOT EXISTS (SELECT 1 FROM public.daily_runs r WHERE r.user_id = t.user_id AND r.challenge_date = today)
      -- Played yesterday and the day before: a streak of at least 2.
      AND EXISTS (SELECT 1 FROM public.daily_runs r WHERE r.user_id = t.user_id AND r.challenge_date = today - 1)
      AND EXISTS (SELECT 1 FROM public.daily_runs r WHERE r.user_id = t.user_id AND r.challenge_date = today - 2)
      AND NOT EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = t.user_id)
  ), claimed AS (
    INSERT INTO public.notification_log (user_id, kind, day)
    SELECT d.user_id, 'streak_saver', today FROM due d
    ON CONFLICT DO NOTHING
    RETURNING notification_log.user_id
  )
  SELECT t.user_id, t.token, t.platform, t.apns_env, public.daily_streak(t.user_id),
         greatest(1, round(extract(epoch FROM (w.ends_at - now())) / 3600))::int
  FROM claimed c
  JOIN public.push_tokens t ON t.user_id = c.user_id
  CROSS JOIN LATERAL public._streak_reminder_at(t.tz, now()) w;

  BEGIN
    PERFORM public._remind_in_bell(l.user_id, 'streak') FROM public.notification_log l
    WHERE l.kind = 'streak_saver' AND l.day = today;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'bell reminder failed: %', SQLERRM;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public._remind_in_bell(uuid, text), public._add_due_reminders(uuid, text), public._reminder_done()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.my_notifications(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_notifications(text) TO authenticated;

UPDATE public.feature_flags
SET description = 'The bell: everything that is pushed, plus accepted friend requests, for players with or without the app. Its unread count is the number on the iPhone app icon.'
WHERE key = 'notification_center';
