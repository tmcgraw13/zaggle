-- ============================================================
-- Zaggle: how many room battles each player has played
-- ============================================================
-- A battle is one finished round in a game room with somebody to play against,
-- where anyone scored: the same rounds duel_stats() counts as "played", so a
-- player's number here matches their duel stats page.

CREATE OR REPLACE FUNCTION public._room_battles(p_user uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT count(*)::int
  FROM public.duel_players m
  JOIN public.duels d ON d.id = m.duel_id
  WHERE m.user_id = p_user
    -- Over, including the few seconds a last word may take to arrive.
    AND d.deadline < now() - interval '3 seconds'
    AND EXISTS (SELECT 1 FROM public.duel_players x WHERE x.duel_id = m.duel_id AND x.user_id <> p_user)
    AND EXISTS (SELECT 1 FROM public.duel_players x WHERE x.duel_id = m.duel_id AND x.score > 0);
$$;
REVOKE ALL ON FUNCTION public._room_battles(uuid) FROM PUBLIC, anon, authenticated;

-- Same as before, plus each player's room battles.
DROP FUNCTION IF EXISTS public.leaderboard(text);
CREATE FUNCTION public.leaderboard(p_scope text)
RETURNS TABLE (rank integer, user_id uuid, display_name text, username text, icon text,
               score integer, today_score integer, played_today boolean, is_me boolean, badges text[],
               diamonds integer, room_battles integer)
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
      SELECT x.rk, x.user_id, p.display_name, p.username, p.icon, x.score, x.today_score, true, x.user_id = me, public._badges(x.user_id),
             public._diamonds(x.user_id), public._room_battles(x.user_id)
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
      SELECT x.rk, x.user_id, p.display_name, p.username, p.icon, x.score, x.today_score, x.played_today, x.user_id = me, public._badges(x.user_id),
             public._diamonds(x.user_id), public._room_battles(x.user_id)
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
             x.today_score, x.played_today, x.user_id = me, public._badges(x.user_id),
             public._diamonds(x.user_id), public._room_battles(x.user_id)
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

-- Same as before, plus room battles.
DROP FUNCTION IF EXISTS public.my_friends();
CREATE FUNCTION public.my_friends()
RETURNS TABLE (user_id uuid, display_name text, username text, icon text,
               today_score integer, played_today boolean, week_score integer, streak integer,
               nudged_today boolean, daily_wins integer, weekly_wins integer, best_streak integer,
               badges text[], diamonds integer, room_battles integer)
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
         public._badges(p.id),
         public._diamonds(p.id),
         public._room_battles(p.id)
  FROM d
  CROSS JOIN public.friend_ids(auth.uid()) AS f(id)
  JOIN public.profiles p ON p.id = f.id
  LEFT JOIN public.daily_runs t ON t.user_id = p.id AND t.challenge_date = d.today
  ORDER BY 7 DESC, p.display_name;
$$;
REVOKE ALL ON FUNCTION public.my_friends() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_friends() TO authenticated;
