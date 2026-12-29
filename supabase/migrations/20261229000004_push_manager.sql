-- ============================================================
-- Zaggle: manage push notifications from the admin panel
-- ============================================================
-- notify reads its wording and timing from push_messages, so admins can change
-- both without a deploy. Deploy this before the notify function that uses it.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('push_enabled', true,
   'Master switch for every push notification. While off, nothing is sent and nobody is marked as told.')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.push_messages (
  kind          text PRIMARY KEY,
  flag          text NOT NULL REFERENCES public.feature_flags (key),
  label         text NOT NULL,
  title         text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  body          text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 200),
  default_title text NOT NULL,
  default_body  text NOT NULL,
  -- What {words} the text can use, each with an example for previews and tests.
  sample        jsonb NOT NULL DEFAULT '{}',
  -- Player's local time. NULL: sent when it happens, or at a time that can't be changed.
  from_hour     integer CHECK (from_hour BETWEEN 0 AND 23),
  until_hour    integer CHECK (until_hour BETWEEN 1 AND 24),
  after_days    integer CHECK (after_days BETWEEN 1 AND 60),
  sort          integer NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (until_hour IS NULL OR from_hour < until_hour)
);
ALTER TABLE public.push_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_messages FROM anon, authenticated;
GRANT SELECT, UPDATE (title, body, from_hour, until_hour, after_days) ON public.push_messages TO authenticated;
GRANT SELECT ON public.push_messages TO service_role;
CREATE POLICY "Admins can see push messages" ON public.push_messages FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));
CREATE POLICY "Admins can change push messages" ON public.push_messages FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE TRIGGER push_messages_set_updated_at BEFORE UPDATE ON public.push_messages
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.push_messages
  (sort, kind, flag, label, title, body, default_title, default_body, sample, from_hour, until_hour, after_days)
SELECT sort, kind, flag, label, title, body, title, body, sample::jsonb, from_hour, until_hour, after_days
FROM (VALUES
  (1, 'daily', 'daily_reminders', 'Daily reminder', 'Today''s Zaggle is live ⚡',
   'Same letters for everyone. One run, 60 seconds.', '{}', 9, NULL::int, NULL::int),
  (2, 'daily_friends', 'daily_reminders', 'Daily reminder, when friends have played', 'Today''s Zaggle is live ⚡',
   '{friends} already played. Can you beat them?', '{"friends": "2 friends"}', NULL, NULL, NULL),
  (3, 'streak', 'streak_reminders', 'Streak about to end', '🔥 Your {days}-day streak ends in {hours}h',
   'One 60-second run keeps it alive.', '{"days": "5", "hours": "3"}', NULL, NULL, NULL),
  (4, 'nudge', 'nudges', 'Nudge from a friend', '{name} nudged you 👀',
   'Today''s Zaggle is waiting. Can you beat their score?', '{"name": "Max"}', NULL, NULL, NULL),
  (5, 'friend_request', 'friend_request_push', 'Friend request', '👋 {name} wants to be friends',
   'Accept to compare scores and challenge each other.', '{"name": "Max"}', NULL, NULL, NULL),
  (6, 'room_invite', 'room_invites', 'Game room invitation', '💌 A letter from {name}',
   'You''re invited to a live Zaggle round. Room {code} is open!', '{"name": "Max", "code": "ABCD"}', NULL, NULL, NULL),
  (7, 'avatar_ready', 'avatar_pushes', 'Custom avatar is ready', '🎨 Your avatar is ready',
   'Meet {avatar}, made just for you. Tap to wear it.', '{"avatar": "Sir Whiskers"}', 10, 20, NULL),
  (8, 'avatar_offer', 'avatar_pushes', 'Offer a custom avatar', '🎨 Want your own avatar?',
   'Tell us your idea and we''ll draw it. Free for now.', '{}', 10, 20, 2)
) AS v(sort, kind, flag, label, title, body, sample, from_hour, until_hour, after_days)
ON CONFLICT (kind) DO NOTHING;

-- Totals only: who got what isn't kept here.
CREATE TABLE IF NOT EXISTS public.push_stats (
  day     date NOT NULL,
  kind    text NOT NULL REFERENCES public.push_messages (kind) ON DELETE CASCADE,
  sent    integer NOT NULL DEFAULT 0,
  gone    integer NOT NULL DEFAULT 0,  -- the app was deleted, or notifications turned off
  failed  integer NOT NULL DEFAULT 0,
  skipped integer NOT NULL DEFAULT 0,  -- that platform's keys aren't set
  PRIMARY KEY (day, kind)
);
ALTER TABLE public.push_stats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_stats FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.count_pushes(p_kind text, p_sent int, p_gone int, p_failed int, p_skipped int)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.push_stats AS s (day, kind, sent, gone, failed, skipped)
  VALUES ((now() AT TIME ZONE 'America/New_York')::date, p_kind, p_sent, p_gone, p_failed, p_skipped)
  ON CONFLICT (day, kind) DO UPDATE
    SET sent = s.sent + excluded.sent, gone = s.gone + excluded.gone,
        failed = s.failed + excluded.failed, skipped = s.skipped + excluded.skipped;
$$;
REVOKE ALL ON FUNCTION public.count_pushes(text, int, int, int, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.count_pushes(text, int, int, int, int) TO service_role;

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
    'reachable', (SELECT count(DISTINCT t.user_id) FROM public.push_tokens t),
    'ios', (SELECT count(*) FROM public.push_tokens t WHERE t.platform = 'ios'),
    'android', (SELECT count(*) FROM public.push_tokens t WHERE t.platform = 'android'),
    'week', coalesce((
      SELECT jsonb_object_agg(w.kind, jsonb_build_object('sent', w.sent, 'gone', w.gone, 'failed', w.failed, 'skipped', w.skipped))
      FROM (SELECT s.kind, sum(s.sent) AS sent, sum(s.gone) AS gone, sum(s.failed) AS failed, sum(s.skipped) AS skipped
            FROM public.push_stats s WHERE s.day > today - 7 GROUP BY s.kind) w), '{}'),
    'daily', (
      SELECT jsonb_agg(jsonb_build_object('day', d.day::date,
        'sent', coalesce((SELECT sum(s.sent) FROM public.push_stats s WHERE s.day = d.day::date), 0)) ORDER BY d.day)
      FROM generate_series(today - 13, today, interval '1 day') AS d(day))
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_push_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_push_overview() TO authenticated;

-- Same rules as before, with the hours and days taken from push_messages.
CREATE OR REPLACE FUNCTION public.claim_avatar_pushes()
RETURNS TABLE (user_id uuid, token text, platform text, apns_env text, kind text, avatar_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  ready_msg public.push_messages := (SELECT m FROM public.push_messages m WHERE m.kind = 'avatar_ready');
  offer_msg public.push_messages := (SELECT m FROM public.push_messages m WHERE m.kind = 'avatar_offer');
BEGIN
  IF NOT coalesce((SELECT f.enabled FROM public.feature_flags f WHERE f.key = 'avatar_pushes'), false) THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH device_hours AS (
    SELECT t.user_id, extract(hour FROM (now() AT TIME ZONE t.tz))::int AS hour
    FROM public.push_tokens t
    WHERE NOT EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = t.user_id)
  ), ready AS (
    UPDATE public.avatar_requests r SET pushed_file = r.file
    WHERE r.user_id IN (SELECT h.user_id FROM device_hours h
                        WHERE h.hour >= ready_msg.from_hour AND h.hour < ready_msg.until_hour)
      AND r.status = 'ready'
      AND r.worn_file IS DISTINCT FROM r.file
      AND r.pushed_file IS DISTINCT FROM r.file
    RETURNING r.user_id, r.avatar_name
  ), offered AS (
    INSERT INTO public.notification_log (user_id, kind, day)
    SELECT p.id, 'avatar_offer', public.challenge_day()
    FROM public.profiles p
    WHERE p.id IN (SELECT h.user_id FROM device_hours h
                   WHERE h.hour >= offer_msg.from_hour AND h.hour < offer_msg.until_hour)
      AND p.created_at <= now() - make_interval(days => offer_msg.after_days)
      AND EXISTS (SELECT 1 FROM public.feature_flags f WHERE f.key = 'avatar_requests' AND f.enabled)
      AND (SELECT count(DISTINCT (e.created_at AT TIME ZONE 'UTC')::date) FROM public.events e
           WHERE e.user_id = p.id AND e.type = 'app_open') >= 2
      -- Asking counts whatever came of it.
      AND NOT EXISTS (SELECT 1 FROM public.avatar_requests r WHERE r.user_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM public.notification_log l WHERE l.user_id = p.id AND l.kind = 'avatar_offer')
    ON CONFLICT DO NOTHING
    RETURNING notification_log.user_id
  ), due AS (
    SELECT r.user_id, 'ready'::text AS kind, r.avatar_name FROM ready r
    UNION ALL
    SELECT o.user_id, 'offer'::text, NULL::text FROM offered o
  )
  SELECT t.user_id, t.token, t.platform, t.apns_env, d.kind, d.avatar_name
  FROM due d JOIN public.push_tokens t ON t.user_id = d.user_id;
END;
$$;
