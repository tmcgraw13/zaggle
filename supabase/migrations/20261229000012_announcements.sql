-- ============================================================
-- Zaggle: announcements, and moving web players to the apps
-- ============================================================
-- An admin writes one message and sends it to the bell, as a push, or both
-- (notify, action "announce"). Web players only have the bell: a push needs the app.
-- Push this before deploying notify and the web app.

CREATE TABLE IF NOT EXISTS public.announcements (
  id         uuid PRIMARY KEY,  -- chosen by the dashboard, so sending again after a lost answer does nothing
  title      text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  body       text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 200),
  page       text NOT NULL DEFAULT '' CHECK (page IN ('', '/', '/daily', '/leaderboard', '/friends', '/get-app')),
  -- no_app: has never opened the iPhone or Android app. me: the admin, to try it out.
  audience   text NOT NULL CHECK (audience IN ('everyone', 'no_app', 'me')),
  bell       boolean NOT NULL,
  push       boolean NOT NULL,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  players    integer NOT NULL DEFAULT 0,  -- who got it in the bell
  -- Phones, counted like push_stats.
  sent       integer NOT NULL DEFAULT 0,
  gone       integer NOT NULL DEFAULT 0,
  failed     integer NOT NULL DEFAULT 0,
  skipped    integer NOT NULL DEFAULT 0,
  CHECK (bell OR push),
  CHECK (NOT (push AND audience = 'no_app'))
);
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.announcements FROM anon, authenticated;
GRANT SELECT ON public.announcements TO authenticated;
GRANT SELECT, UPDATE ON public.announcements TO service_role;
CREATE POLICY "Admins can see announcements" ON public.announcements FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));

ALTER TABLE public.notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('daily', 'streak', 'nudge', 'friend_request', 'friend_accepted', 'room_invite', 'avatar_ready', 'avatar_offer', 'announcement'));

CREATE OR REPLACE FUNCTION public._announcement_players(p_audience text, p_admin uuid)
RETURNS TABLE (user_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id FROM public.profiles p
  WHERE NOT EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = p.id)
    AND CASE p_audience
      WHEN 'everyone' THEN true
      WHEN 'me' THEN p.id = p_admin
      WHEN 'no_app' THEN
        NOT EXISTS (SELECT 1 FROM public.push_tokens t WHERE t.user_id = p.id)
        AND NOT EXISTS (SELECT 1 FROM public.events e WHERE e.user_id = p.id AND e.type = 'app_open'
                          AND e.meta ->> 'platform' IN ('ios', 'android'))
      ELSE false END;
$$;

-- Saves it, puts it in the bells and returns the phones to push to. NULL if it was already sent.
-- One jsonb value, because the API cuts a list of rows off at 1000.
CREATE OR REPLACE FUNCTION public.claim_announcement(p_id uuid, p_admin uuid, p_title text, p_body text,
                                                     p_page text, p_audience text, p_bell boolean, p_push boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  reached integer := 0;
BEGIN
  INSERT INTO public.announcements (id, title, body, page, audience, bell, push, created_by)
  VALUES (p_id, btrim(p_title), btrim(p_body), p_page, p_audience, p_bell, p_push, p_admin)
  ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF p_bell THEN
    INSERT INTO public.notifications (user_id, kind, ref)
    SELECT a.user_id, 'announcement', p_id::text FROM public._announcement_players(p_audience, p_admin) a;
    GET DIAGNOSTICS reached = ROW_COUNT;
    UPDATE public.announcements SET players = reached WHERE id = p_id;
    PERFORM public._notifications_changed(n.user_id) FROM public.notifications n
    WHERE n.kind = 'announcement' AND n.ref = p_id::text;
  END IF;

  RETURN jsonb_build_object('players', reached, 'tokens', CASE WHEN p_push THEN coalesce((
    SELECT jsonb_agg(jsonb_build_object('token', t.token, 'platform', t.platform, 'apns_env', t.apns_env))
    FROM public._announcement_players(p_audience, p_admin) a JOIN public.push_tokens t ON t.user_id = a.user_id), '[]') ELSE '[]' END);
END;
$$;
REVOKE ALL ON FUNCTION public._announcement_players(text, uuid),
  public.claim_announcement(uuid, uuid, text, text, text, text, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_announcement(uuid, uuid, text, text, text, text, boolean, boolean) TO service_role;

-- As before, plus announcements. Older apps (no p_tz) can't show those: some of them stop working on a kind they don't know.
DROP FUNCTION public.my_notifications(text);
CREATE FUNCTION public.my_notifications(p_tz text DEFAULT NULL)
RETURNS TABLE (id uuid, kind text, display_name text, icon text, detail text, created_at timestamptz, read boolean,
               request_id uuid,   -- a friend request to answer
               room_code text,    -- an invitation that's still open
               title text, body text, "values" jsonb,
               page text)         -- where an announcement goes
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
         coalesce(a.title, m.title), coalesce(a.body, m.body),
         CASE n.kind
           WHEN 'daily' THEN jsonb_build_object('friends', friends || CASE WHEN friends = 1 THEN ' friend' ELSE ' friends' END)
           WHEN 'streak' THEN jsonb_build_object('days', public.daily_streak(me), 'hours',
             (SELECT greatest(1, round(extract(epoch FROM (w.ends_at - now())) / 3600))::int FROM public._streak_reminder_at('America/New_York', now()) w))
           WHEN 'room_invite' THEN jsonb_build_object('name', p.display_name, 'code', n.ref)
           WHEN 'avatar_ready' THEN jsonb_build_object('avatar', coalesce(n.detail, ''))
           WHEN 'announcement' THEN '{}'::jsonb  -- shown exactly as written
           ELSE jsonb_build_object('name', p.display_name)
         END,
         a.page
  FROM public._visible_notifications(me) n
  LEFT JOIN public.profiles p ON p.id = n.from_user
  LEFT JOIN public.push_messages m ON m.kind = CASE WHEN n.kind = 'daily' AND friends > 0 THEN 'daily_friends' ELSE n.kind END
  LEFT JOIN public.announcements a ON n.kind = 'announcement' AND a.id::text = n.ref
  WHERE p_tz IS NOT NULL OR n.kind NOT IN ('daily', 'streak', 'announcement')
  ORDER BY n.created_at DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.my_notifications(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_notifications(text) TO authenticated;

-- As before, plus who an announcement would reach, with their pushes in the daily total.
CREATE OR REPLACE FUNCTION public.admin_push_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  today date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'players', (SELECT count(*) FROM public.profiles),
    'announce_everyone', (SELECT count(*) FROM public._announcement_players('everyone', NULL)),
    'announce_no_app', (SELECT count(*) FROM public._announcement_players('no_app', NULL)),
    'reachable', (SELECT count(DISTINCT t.user_id) FROM public.push_tokens t),
    'ios', (SELECT count(*) FROM public.push_tokens t WHERE t.platform = 'ios'),
    'android', (SELECT count(*) FROM public.push_tokens t WHERE t.platform = 'android'),
    'week', coalesce((
      SELECT jsonb_object_agg(w.kind, jsonb_build_object('sent', w.sent, 'gone', w.gone, 'failed', w.failed, 'skipped', w.skipped))
      FROM (SELECT s.kind, sum(s.sent) AS sent, sum(s.gone) AS gone, sum(s.failed) AS failed, sum(s.skipped) AS skipped
            FROM public.push_stats s WHERE s.day > today - 7 GROUP BY s.kind) w), '{}'),
    'daily', (
      SELECT jsonb_agg(jsonb_build_object('day', d.day::date,
        'sent',
          coalesce((SELECT sum(s.sent) FROM public.push_stats s WHERE s.day = d.day::date), 0)
          + coalesce((SELECT sum(a.sent) FROM public.announcements a
                      WHERE (a.created_at AT TIME ZONE 'America/New_York')::date = d.day::date), 0)) ORDER BY d.day)
      FROM generate_series(today - 13, today, interval '1 day') AS d(day))
  );
END;
$$;

-- ------------------------------------------------- the "get the app" popup
INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('app_popup', false,
   'The "get the app" popup on the website, for visitors and players without the app. Closing it hides it for a week.')
ON CONFLICT (key) DO NOTHING;

-- Visitors see it too.
CREATE OR REPLACE FUNCTION public.title_screen_modes()
RETURNS TABLE (key text, enabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT f.key, f.enabled FROM public.feature_flags f
  WHERE f.key IN ('practice_round', 'live_games', 'app_popup');
$$;
