-- ============================================================
-- Zaggle: duel stats for the admin dashboard
-- ============================================================
-- Counts duels the way duel_stats() does: finished, at least two players, and
-- somebody scored. Days are challenge days (4am Eastern), like admin_daily_stats().
CREATE OR REPLACE FUNCTION public.admin_duel_stats(days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  today date := public.challenge_day();
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin only' USING ERRCODE = '42501'; END IF;

  RETURN (
    WITH games AS MATERIALIZED (
      SELECT d.id, d.started_at,
             ((d.started_at AT TIME ZONE 'America/New_York') - interval '4 hours')::date AS day,
             max(p.score) AS top
      FROM public.duels d JOIN public.duel_players p ON p.duel_id = d.id
      WHERE d.deadline < now() - interval '3 seconds'
      GROUP BY d.id
      HAVING count(*) > 1 AND max(p.score) > 0
    ), seats AS MATERIALIZED (
      SELECT g.id, g.day, p.user_id, p.score,
             CASE WHEN p.score < g.top THEN 'loss'
                  WHEN count(*) FILTER (WHERE p.score = g.top) OVER (PARTITION BY g.id) > 1 THEN 'tie'
                  ELSE 'win' END AS result
      FROM games g JOIN public.duel_players p ON p.duel_id = g.id
    ), leaders AS (
      SELECT s.user_id, count(*)::int AS played,
             (count(*) FILTER (WHERE s.result = 'win'))::int AS wins,
             (count(*) FILTER (WHERE s.result = 'loss'))::int AS losses,
             (count(*) FILTER (WHERE s.result = 'tie'))::int AS ties,
             max(s.score) AS best_score
      FROM seats s GROUP BY s.user_id
      ORDER BY played DESC, wins DESC, s.user_id LIMIT 10
    )
    SELECT jsonb_build_object(
      'totals', jsonb_build_object(
        'duels', (SELECT count(*) FROM games),
        'duels_today', (SELECT count(*) FROM games g WHERE g.day = today),
        'duels_7d', (SELECT count(*) FROM games g WHERE g.day > today - 7),
        'players', (SELECT count(DISTINCT s.user_id) FROM seats s),
        'players_7d', (SELECT count(DISTINCT s.user_id) FROM seats s WHERE s.day > today - 7),
        'avg_score_7d', (SELECT coalesce(round(avg(s.score)), 0) FROM seats s WHERE s.day > today - 7)),
      'daily', (
        SELECT jsonb_agg(jsonb_build_object('day', x.day, 'duels', x.duels) ORDER BY x.day)
        FROM (SELECT n.d::date AS day, count(g.id) AS duels
              FROM generate_series(today - (days - 1), today, interval '1 day') AS n(d)
              LEFT JOIN games g ON g.day = n.d::date GROUP BY n.d) x),
      'top_players', coalesce((
        SELECT jsonb_agg(to_jsonb(l) || jsonb_build_object('display_name', p.display_name, 'icon', p.icon)
                         ORDER BY l.played DESC, l.wins DESC, l.user_id)
        FROM leaders l JOIN public.profiles p ON p.id = l.user_id), '[]'),
      'recent', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
                 'id', g.id, 'started_at', g.started_at,
                 'players', (SELECT jsonb_agg(jsonb_build_object('display_name', coalesce(p.display_name, 'Player'), 'score', s.score)
                                              ORDER BY s.score DESC, p.display_name)
                             FROM seats s LEFT JOIN public.profiles p ON p.id = s.user_id WHERE s.id = g.id)
               ) ORDER BY g.started_at DESC, g.id)
        FROM (SELECT * FROM games ORDER BY started_at DESC, id LIMIT 10) g), '[]')
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_duel_stats(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_duel_stats(integer) TO authenticated;
