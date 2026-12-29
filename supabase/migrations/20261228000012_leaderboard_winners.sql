-- ============================================================
-- Zaggle: yesterday's winner and last week's top three, for the leaderboards
-- ============================================================
-- * Against everyone, from the recorded results (daily_winners, weekly_podium),
--   so the diamonds shown are the diamonds paid. The Friends leaderboard shows
--   friend_results() instead, which ranks the caller's own circle.
-- * A player hidden from the caller is left out; the others keep their place.

UPDATE public.feature_flags
SET description = 'Yesterday''s winner and last week''s podium on the leaderboards, and gold, silver and bronze medals on the Friends page.'
WHERE key = 'weekly_medals';

-- What a result is worth. The one place that knows.
CREATE OR REPLACE FUNCTION public._day_diamonds(p_score integer, p_players integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$ SELECT CASE WHEN p_score > 0 AND p_players >= 2 THEN 1 ELSE 0 END $$;
REVOKE ALL ON FUNCTION public._day_diamonds(integer, integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._week_diamonds(p_place integer, p_score integer, p_players integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN p_score > 0 AND p_players > p_place
              THEN CASE p_place WHEN 1 THEN 5 WHEN 2 THEN 3 WHEN 3 THEN 1 ELSE 0 END
              ELSE 0 END
$$;
REVOKE ALL ON FUNCTION public._week_diamonds(integer, integer, integer) FROM PUBLIC, anon, authenticated;

-- Same totals as before, now added up with the two functions above.
CREATE OR REPLACE FUNCTION public._diamonds(p_user uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT coalesce(sum(public._day_diamonds(d.score, d.players)), 0)
          FROM public.daily_winners d WHERE d.user_id = p_user)::int
       + (SELECT coalesce(sum(public._week_diamonds(w.place, w.score, w.players)), 0)
          FROM public.weekly_podium w WHERE w.user_id = p_user)::int;
$$;
REVOKE ALL ON FUNCTION public._diamonds(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.leaderboard_winners()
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
    WITH results AS (
      SELECT 'day' AS period, 1 AS place, d.user_id, d.score, d.players,
             public._day_diamonds(d.score, d.players) AS diamonds
      FROM public.daily_winners d WHERE d.challenge_date = today - 1
      UNION ALL
      SELECT 'week', w.place, w.user_id, w.score, w.players,
             public._week_diamonds(w.place, w.score, w.players)
      FROM public.weekly_podium w WHERE w.week_start = wk - 7
    ), winners AS (
      SELECT r.period, r.place, jsonb_build_object(
               'place', r.place, 'user_id', r.user_id, 'display_name', p.display_name, 'icon', p.icon,
               'score', r.score, 'is_me', r.user_id = me, 'diamonds', r.diamonds) AS player
      FROM results r JOIN public.profiles p ON p.id = r.user_id
      -- Playing alone wins nothing, and neither does a score of 0.
      WHERE r.players >= 2 AND r.score > 0 AND NOT public._hidden_from(me, r.user_id)
    )
    SELECT jsonb_build_object(
      'yesterday', coalesce((SELECT jsonb_agg(w.player) FROM winners w WHERE w.period = 'day'), '[]'),
      'week', coalesce((SELECT jsonb_agg(w.player ORDER BY w.place) FROM winners w WHERE w.period = 'week'), '[]'))
  );
END;
$$;
REVOKE ALL ON FUNCTION public.leaderboard_winners() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leaderboard_winners() TO authenticated;
