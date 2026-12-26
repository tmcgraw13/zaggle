-- ============================================================
-- Zaggle: "challenger" badge, and badges on the leaderboards
-- ============================================================
-- * challenger: you created a room and somebody else played in it.
-- * game_room (existing): you played in a room, whoever created it.

-- The host role moves on when a host leaves, so remember who set the room up.
-- create_room() runs as the caller, so the default fills it in.
ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL;
UPDATE public.rooms SET created_by = host WHERE created_by IS NULL;
ALTER TABLE public.rooms ALTER COLUMN created_by SET DEFAULT auth.uid();

-- Runs on a player's first word of a round (see room_players_badge).
CREATE OR REPLACE FUNCTION public._award_game_room_badge()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.player_badges (user_id, badge) VALUES (NEW.user_id, 'game_room') ON CONFLICT DO NOTHING;
  INSERT INTO public.player_badges (user_id, badge)
  SELECT r.created_by, 'challenger' FROM public.rooms r
  WHERE r.code = NEW.room_code AND r.created_by IS NOT NULL AND r.created_by <> NEW.user_id
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._award_game_room_badge() FROM PUBLIC, anon, authenticated;

-- Rooms that are still around.
INSERT INTO public.player_badges (user_id, badge)
SELECT DISTINCT r.created_by, 'challenger'
FROM public.rooms r JOIN public.room_players rp ON rp.room_code = r.code
WHERE r.created_by IS NOT NULL AND rp.user_id <> r.created_by AND rp.words <> '[]'::jsonb
ON CONFLICT DO NOTHING;

-- Same as before, plus each player's badges.
DROP FUNCTION IF EXISTS public.leaderboard(text);
CREATE FUNCTION public.leaderboard(p_scope text)
RETURNS TABLE (rank integer, user_id uuid, display_name text, username text, icon text,
               score integer, today_score integer, played_today boolean, is_me boolean, badges text[])
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  today date := public.challenge_day();
  wk date := public.challenge_week_start(public.challenge_day());
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;

  IF p_scope = 'today' THEN
    RETURN QUERY
      WITH ranked AS (
        SELECT r.user_id, r.score, r.score AS today_score,
               (row_number() OVER (ORDER BY r.score DESC, r.started_at))::int AS rk
        FROM public.daily_runs r WHERE r.challenge_date = today
          AND NOT public._hidden_from(me, r.user_id)
      )
      SELECT x.rk, x.user_id, p.display_name, p.username, p.icon, x.score, x.today_score, true, x.user_id = me, public._badges(x.user_id)
      FROM ranked x JOIN public.profiles p ON p.id = x.user_id
      WHERE NOT public._hidden_from(me, x.user_id)
        AND (x.rk <= 50 OR x.user_id = me)
      ORDER BY x.rk;

  ELSIF p_scope = 'week' THEN
    RETURN QUERY
      WITH totals AS (
        SELECT r.user_id, sum(r.score)::int AS score, min(r.started_at) AS first_at,
               coalesce(max(r.score) FILTER (WHERE r.challenge_date = today), 0)::int AS today_score,
               bool_or(r.challenge_date = today) AS played_today
        FROM public.daily_runs r WHERE r.challenge_date BETWEEN wk AND today
          AND NOT public._hidden_from(me, r.user_id)
        GROUP BY r.user_id
      ), ranked AS (
        SELECT t.*, (row_number() OVER (ORDER BY t.score DESC, t.first_at))::int AS rk FROM totals t
      )
      SELECT x.rk, x.user_id, p.display_name, p.username, p.icon, x.score, x.today_score, x.played_today, x.user_id = me, public._badges(x.user_id)
      FROM ranked x JOIN public.profiles p ON p.id = x.user_id
      WHERE NOT public._hidden_from(me, x.user_id)
        AND (x.rk <= 50 OR x.user_id = me)
      ORDER BY x.rk;

  ELSIF p_scope IN ('friends', 'friends_today') THEN
    RETURN QUERY
      WITH circle AS (
        SELECT me AS id UNION SELECT f FROM public.friend_ids(me) AS f
      ), totals AS (
        SELECT c.id AS user_id,
               coalesce(sum(r.score) FILTER (WHERE r.challenge_date BETWEEN wk AND today), 0)::int AS week_score,
               coalesce(max(r.score) FILTER (WHERE r.challenge_date = today), 0)::int AS today_score,
               coalesce(bool_or(r.challenge_date = today), false) AS played_today,
               min(r.started_at) FILTER (WHERE r.challenge_date = today) AS today_at,
               min(r.started_at) FILTER (WHERE r.challenge_date BETWEEN wk AND today) AS week_at
        FROM circle c
        LEFT JOIN public.daily_runs r ON r.user_id = c.id AND r.challenge_date BETWEEN wk AND today
        GROUP BY c.id
      ), ranked AS (
        SELECT t.*,
               (CASE WHEN p_scope = 'friends'
                     THEN row_number() OVER (ORDER BY t.week_score DESC, t.week_at NULLS LAST)
                     ELSE row_number() OVER (ORDER BY t.played_today DESC, t.today_score DESC, t.today_at NULLS LAST)
                END)::int AS rk
        FROM totals t
      )
      SELECT x.rk, x.user_id, p.display_name, p.username, p.icon,
             CASE WHEN p_scope = 'friends' THEN x.week_score ELSE x.today_score END,
             x.today_score, x.played_today, x.user_id = me, public._badges(x.user_id)
      FROM ranked x JOIN public.profiles p ON p.id = x.user_id
      WHERE NOT public._hidden_from(me, x.user_id)
      ORDER BY x.rk;
  ELSE
    RAISE EXCEPTION 'unknown scope %', p_scope;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.leaderboard(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leaderboard(text) TO authenticated;
