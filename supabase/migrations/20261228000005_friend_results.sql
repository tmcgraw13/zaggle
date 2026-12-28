-- ============================================================
-- Zaggle: who won yesterday and last week, for the Friends page
-- ============================================================
-- * Ranks the caller and their friends together by daily challenge score, so
--   everyone sees one podium for their own circle. (friend_wins is different:
--   it counts wins of each player against that player's own friends.)
-- * Read live from daily_runs, so nothing is stored. Medals change when the
--   next challenge week ends, Monday 4am ET.
-- * Same rules as friend_wins: at least two have to have played, a score of 0
--   wins nothing, and ties go to whoever started first.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('weekly_medals', true,
   'Yesterday''s winner, last week''s podium, and gold, silver and bronze medals on the Friends page.')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.friend_results()
RETURNS jsonb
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
  IF NOT EXISTS (SELECT FROM public.feature_flags WHERE key = 'weekly_medals' AND enabled)
    THEN RETURN NULL; END IF;

  RETURN (
    WITH circle AS (
      SELECT me AS id
      UNION
      SELECT f.id FROM public.friend_ids(me) AS f(id)
      WHERE NOT public._hidden_from(me, f.id) AND NOT public._blocked_either_way(me, f.id)
    ), periods (period, starts, ends) AS (
      VALUES ('day', today - 1, today - 1), ('week', wk - 7, wk - 1)
    ), totals AS (
      SELECT x.period, r.user_id, sum(r.score)::int AS score, min(r.started_at) AS first_at,
             max(r.deadline) AS last_deadline
      FROM periods x
      JOIN public.daily_runs r ON r.challenge_date BETWEEN x.starts AND x.ends
      JOIN circle c ON c.id = r.user_id
      GROUP BY x.period, r.user_id
    ), ranked AS (
      SELECT t.*,
             (row_number() OVER (PARTITION BY t.period ORDER BY t.score DESC, t.first_at, t.user_id))::int AS place,
             count(*) OVER (PARTITION BY t.period) AS players,
             max(t.last_deadline) OVER (PARTITION BY t.period) AS closes
      FROM totals t
    ), winners AS (
      SELECT w.period, w.place, jsonb_build_object(
               'place', w.place, 'user_id', w.user_id, 'display_name', p.display_name,
               'icon', p.icon, 'score', w.score, 'is_me', w.user_id = me) AS player
      FROM ranked w JOIN public.profiles p ON p.id = w.user_id
      -- A run started just before 4am may still be scoring for a moment after.
      WHERE w.players >= 2 AND w.score > 0 AND w.closes < now() - interval '3 seconds'
        AND w.place <= CASE w.period WHEN 'day' THEN 1 ELSE 3 END
    )
    SELECT jsonb_build_object(
      'yesterday', (SELECT w.player FROM winners w WHERE w.period = 'day'),
      'week', coalesce((SELECT jsonb_agg(w.player ORDER BY w.place) FROM winners w WHERE w.period = 'week'), '[]'))
  );
END;
$$;
REVOKE ALL ON FUNCTION public.friend_results() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.friend_results() TO authenticated;
