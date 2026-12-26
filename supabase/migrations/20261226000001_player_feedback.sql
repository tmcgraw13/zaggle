-- ============================================================
-- Zaggle: player feedback, December 2026
-- ============================================================
-- * The daily letters job runs every hour instead of twice a day, so a missed
--   4am run is made up within the hour. Once today's letters exist it does nothing.
-- * Badges on player profiles. The first: "game_room", for playing in a game room.
-- * room_state() sends the next few tiles, so new letters appear instantly.
-- * Flags for the practice round, badges and the New Year's Eve theme.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('practice_round', true,
   'Untimed practice round that teaches the game, offered before a player''s first run.'),
  ('badges', true,
   'Badges on player profiles, the friends list and game room lobbies.'),
  ('new_years_theme', false,
   'New Year''s Eve look: midnight-and-gold colors, fireworks and a countdown on the home page.')
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------
-- Daily letters: every hour, until today's exist
-- ------------------------------------------------------------
-- The day rolls over at 4am Eastern, so the first run after that creates the
-- letters. Same call and Vault secrets as ..._drop_at_4am.sql.
SELECT cron.unschedule('daily-challenge-drop')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-challenge-drop');

SELECT cron.schedule(
  'daily-challenge-drop',
  '0 * * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'zaggle_functions_url') || '/daily-challenge',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'zaggle_cron_secret')
    ),
    body := '{"action":"drop"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

UPDATE public.ai_features
SET description = 'At 4am the AI checks 3 letter sets (letters only, nothing about players) and picks the most fun clean one. If none is good enough it gets 3 new sets, up to 3 calls a day.'
WHERE feature = 'daily_challenge_review';

-- ------------------------------------------------------------
-- Badges
-- ------------------------------------------------------------
-- Names and artwork live in the app (frontend/src/lib/badges.ts).
CREATE TABLE IF NOT EXISTS public.player_badges (
  user_id   uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  badge     text NOT NULL,
  earned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, badge)
);
ALTER TABLE public.player_badges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.player_badges FROM anon, authenticated;
GRANT SELECT ON public.player_badges TO authenticated;

-- Players read their own; friends' and room players' badges come with
-- my_friends() and room_state(). Nobody can give themselves one.
DROP POLICY IF EXISTS "Players see their own badges" ON public.player_badges;
CREATE POLICY "Players see their own badges"
  ON public.player_badges FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public._badges(p_user uuid)
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(array_agg(b.badge ORDER BY b.earned_at), '{}') FROM public.player_badges b WHERE b.user_id = p_user;
$$;
REVOKE ALL ON FUNCTION public._badges(uuid) FROM PUBLIC, anon, authenticated;

-- Earned with the first word played in a game room.
CREATE OR REPLACE FUNCTION public._award_game_room_badge()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.player_badges (user_id, badge) VALUES (NEW.user_id, 'game_room') ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._award_game_room_badge() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS room_players_badge ON public.room_players;
CREATE TRIGGER room_players_badge AFTER UPDATE OF words ON public.room_players
  FOR EACH ROW WHEN (OLD.words = '[]'::jsonb AND NEW.words <> '[]'::jsonb)
  EXECUTE FUNCTION public._award_game_room_badge();

-- Players who already used game rooms: anyone seated in one with words, and
-- anyone whose app logged a finished room game (daily runs log mode = daily).
INSERT INTO public.player_badges (user_id, badge)
SELECT user_id, 'game_room' FROM public.room_players WHERE words <> '[]'::jsonb
UNION
SELECT user_id, 'game_room' FROM public.events
WHERE type = 'game_finished' AND meta ? 'players' AND user_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------
-- Same as before, plus each player's badges and the caller's next tiles
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.room_state(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  r public.rooms;
  mine public.room_players;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.rooms WHERE code = p_code;
  IF r.code IS NULL OR NOT public._in_room(p_code, me) THEN RETURN NULL; END IF;
  SELECT * INTO mine FROM public.room_players WHERE room_code = p_code AND user_id = me;

  RETURN jsonb_build_object(
    'code', r.code,
    'status', CASE WHEN r.status = 'playing' AND now() > r.deadline THEN 'finished' ELSE r.status END,
    'round', r.round,
    'host', r.host,
    'started_at', r.started_at,
    'deadline', r.deadline,
    'server_now', now(),
    'players', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'user_id', p.id,
               'display_name', p.display_name,
               'icon', p.icon,
               'is_host', p.id = r.host,
               'is_me', p.id = me,
               'in_round', rp.round = r.round AND r.round > 0,
               'score', CASE WHEN rp.round = r.round THEN rp.score ELSE 0 END,
               'words', CASE WHEN rp.round = r.round THEN (SELECT coalesce(jsonb_agg(w -> 'word'), '[]') FROM jsonb_array_elements(rp.words) w) ELSE '[]' END,
               'badges', public._badges(p.id),
               'max_combo', CASE WHEN rp.round = r.round THEN rp.max_combo ELSE 0 END
             ) ORDER BY rp.joined_at)
      FROM public.room_players rp JOIN public.profiles p ON p.id = rp.user_id
      WHERE rp.room_code = r.code
    ), '[]'),
    'me', jsonb_build_object(
      'in_round', mine.round = r.round AND r.round > 0,
      'hand', CASE WHEN mine.round = r.round THEN to_jsonb(mine.hand) ELSE '[]' END,
      -- The next few tiles, so the app can deal them without waiting (21 at most).
      'next', CASE WHEN mine.round = r.round AND r.status = 'playing'
                   THEN to_jsonb(string_to_array(substr(coalesce(r.letters, ''), mine.seq_index + 1, 21), NULL))
                   ELSE '[]' END,
      'combo', mine.combo
    )
  );
END;
$$;

-- Same as before, plus badges.
DROP FUNCTION IF EXISTS public.my_friends();
CREATE FUNCTION public.my_friends()
RETURNS TABLE (user_id uuid, display_name text, username text, icon text,
               today_score integer, played_today boolean, week_score integer, streak integer,
               nudged_today boolean, daily_wins integer, weekly_wins integer, best_streak integer,
               badges text[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH d AS (SELECT public.challenge_day() AS today)
  SELECT p.id, p.display_name, p.username, p.icon,
         coalesce(t.score, 0), t.id IS NOT NULL,
         coalesce((SELECT sum(w.score)::int FROM public.daily_runs w
                   WHERE w.user_id = p.id
                     AND w.challenge_date BETWEEN public.challenge_week_start(d.today) AND d.today), 0),
         public.daily_streak(p.id),
         EXISTS (SELECT 1 FROM public.nudges n WHERE n.from_user = auth.uid() AND n.to_user = p.id AND n.day = d.today),
         (SELECT count(*)::int FROM public.friend_wins w WHERE w.user_id = p.id AND w.period = 'day'),
         (SELECT count(*)::int FROM public.friend_wins w WHERE w.user_id = p.id AND w.period = 'week'),
         public.best_daily_streak(p.id),
         public._badges(p.id)
  FROM d
  CROSS JOIN public.friend_ids(auth.uid()) AS f(id)
  JOIN public.profiles p ON p.id = f.id
  LEFT JOIN public.daily_runs t ON t.user_id = p.id AND t.challenge_date = d.today
  ORDER BY 7 DESC, p.display_name;
$$;
REVOKE ALL ON FUNCTION public.my_friends() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_friends() TO authenticated;
