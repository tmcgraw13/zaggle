-- ============================================================
-- Zaggle: diamonds for finishing #1 of everyone
-- ============================================================
-- * 1 diamond for the best daily challenge score of the day, 3 for the best
--   total of the week. Winning all seven days and the week is worth 10.
-- * Counted from daily_winners / weekly_winners, so past wins count too and
--   nothing can drift. (friend_wins counts wins among friends instead.)
-- * A win needs somebody to beat (2+ players) and a score above 0.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('diamonds', true,
   'Diamonds for finishing #1 of everyone: 1 for a day, 3 for a week. Shown on friends and leaderboards.')
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------
-- How many played, kept with the winner so a diamond isn't lost when another
-- player deletes their account (and their runs) later.
-- ------------------------------------------------------------
ALTER TABLE public.daily_winners  ADD COLUMN IF NOT EXISTS players integer;
ALTER TABLE public.weekly_winners ADD COLUMN IF NOT EXISTS players integer;

UPDATE public.daily_winners w
SET players = (SELECT count(*) FROM public.daily_runs r WHERE r.challenge_date = w.challenge_date)
WHERE w.players IS NULL;
UPDATE public.weekly_winners w
SET players = (SELECT count(DISTINCT r.user_id) FROM public.daily_runs r
               WHERE r.challenge_date BETWEEN w.week_start AND w.week_start + 6)
WHERE w.players IS NULL;

CREATE INDEX IF NOT EXISTS daily_winners_user  ON public.daily_winners (user_id);
CREATE INDEX IF NOT EXISTS weekly_winners_user ON public.weekly_winners (user_id);

-- Same as before, plus: counts the players, skips banned ones, and waits while
-- a run started just before 4am may still be scoring. The drop calls this every
-- hour, so a day that had to wait is recorded an hour later.
CREATE OR REPLACE FUNCTION public.record_winners()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  today date := public.challenge_day();
  -- Allow the daily-play Edge Function's 2500ms last-word grace period.
  cutoff timestamptz := now() - interval '3 seconds';
  days integer;
  weeks integer;
BEGIN
  INSERT INTO public.daily_winners (challenge_date, user_id, score, players)
  SELECT DISTINCT ON (r.challenge_date) r.challenge_date, r.user_id, r.score,
         (count(*) OVER (PARTITION BY r.challenge_date))::int
  FROM public.daily_runs r
  WHERE r.challenge_date < today
    AND NOT EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = r.user_id)
    AND NOT EXISTS (SELECT 1 FROM public.daily_winners w WHERE w.challenge_date = r.challenge_date)
    AND NOT EXISTS (SELECT 1 FROM public.daily_runs l
                    WHERE l.challenge_date = r.challenge_date AND l.deadline > cutoff)
  ORDER BY r.challenge_date, r.score DESC, r.started_at
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS days = ROW_COUNT;

  INSERT INTO public.weekly_winners (week_start, user_id, score, players)
  SELECT DISTINCT ON (t.wk) t.wk, t.user_id, t.score, (count(*) OVER (PARTITION BY t.wk))::int
  FROM (
    SELECT public.challenge_week_start(r.challenge_date) AS wk, r.user_id,
           sum(r.score)::int AS score, min(r.started_at) AS first_at
    FROM public.daily_runs r
    WHERE public.challenge_week_start(r.challenge_date) < public.challenge_week_start(today)
      AND NOT EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = r.user_id)
    GROUP BY 1, 2
  ) t
  WHERE NOT EXISTS (SELECT 1 FROM public.weekly_winners w WHERE w.week_start = t.wk)
    AND NOT EXISTS (SELECT 1 FROM public.daily_runs l
                    WHERE l.challenge_date BETWEEN t.wk AND t.wk + 6 AND l.deadline > cutoff)
  ORDER BY t.wk, t.score DESC, t.first_at
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS weeks = ROW_COUNT;

  RETURN jsonb_build_object('daily', days, 'weekly', weeks);
END;
$$;
REVOKE ALL ON FUNCTION public.record_winners() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_winners() TO service_role;

-- ------------------------------------------------------------
-- Diamonds
-- ------------------------------------------------------------
-- A player's global wins and what they're worth. The one place that knows.
CREATE OR REPLACE FUNCTION public._diamond_wins(p_user uuid)
RETURNS TABLE (daily integer, weekly integer, diamonds integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT d.n, w.n, d.n * 1 + w.n * 3
  FROM (SELECT count(*)::int AS n FROM public.daily_winners x
        WHERE x.user_id = p_user AND x.score > 0 AND x.players >= 2) d,
       (SELECT count(*)::int AS n FROM public.weekly_winners x
        WHERE x.user_id = p_user AND x.score > 0 AND x.players >= 2) w;
$$;
REVOKE ALL ON FUNCTION public._diamond_wins(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._diamonds(p_user uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$ SELECT w.diamonds FROM public._diamond_wins(p_user) w $$;
REVOKE ALL ON FUNCTION public._diamonds(uuid) FROM PUBLIC, anon, authenticated;

-- The caller's own diamonds and where they came from.
CREATE OR REPLACE FUNCTION public.my_diamonds()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT to_jsonb(w) FROM public._diamond_wins(auth.uid()) w);
END;
$$;
REVOKE ALL ON FUNCTION public.my_diamonds() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_diamonds() TO authenticated;

-- Same as before, plus each player's diamonds.
DROP FUNCTION IF EXISTS public.leaderboard(text);
CREATE FUNCTION public.leaderboard(p_scope text)
RETURNS TABLE (rank integer, user_id uuid, display_name text, username text, icon text,
               score integer, today_score integer, played_today boolean, is_me boolean, badges text[],
               diamonds integer)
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
             public._diamonds(x.user_id)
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
             public._diamonds(x.user_id)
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
             public._diamonds(x.user_id)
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

-- Same as before, plus diamonds.
DROP FUNCTION IF EXISTS public.my_friends();
CREATE FUNCTION public.my_friends()
RETURNS TABLE (user_id uuid, display_name text, username text, icon text,
               today_score integer, played_today boolean, week_score integer, streak integer,
               nudged_today boolean, daily_wins integer, weekly_wins integer, best_streak integer,
               badges text[], diamonds integer)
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
         public._diamonds(p.id)
  FROM d
  CROSS JOIN public.friend_ids(auth.uid()) AS f(id)
  JOIN public.profiles p ON p.id = f.id
  LEFT JOIN public.daily_runs t ON t.user_id = p.id AND t.challenge_date = d.today
  ORDER BY 7 DESC, p.display_name;
$$;
REVOKE ALL ON FUNCTION public.my_friends() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_friends() TO authenticated;
