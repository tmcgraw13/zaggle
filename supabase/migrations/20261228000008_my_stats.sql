-- ============================================================
-- Zaggle: the caller's own row on the Friends page
-- ============================================================
-- The same stats my_friends() gives for each friend, for the caller, so they
-- can compare themselves. Keep the two in step.
CREATE OR REPLACE FUNCTION public.my_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  today date := public.challenge_day();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  RETURN (
    SELECT jsonb_build_object(
      'user_id', p.id, 'display_name', p.display_name, 'username', p.username, 'icon', p.icon,
      'today_score', coalesce(t.score, 0),
      'played_today', t.id IS NOT NULL,
      'week_score', coalesce((SELECT sum(w.score)::int FROM public.daily_runs w
                              WHERE w.user_id = me
                                AND w.challenge_date BETWEEN public.challenge_week_start(today) AND today), 0),
      'streak', public.daily_streak(me),
      'best_streak', public.best_daily_streak(me),
      'daily_wins', (SELECT count(*) FROM public.friend_wins w WHERE w.user_id = me AND w.period = 'day'),
      'weekly_wins', (SELECT count(*) FROM public.friend_wins w WHERE w.user_id = me AND w.period = 'week'),
      'diamonds', public._diamonds(me),
      'room_battles', public._room_battles(me))
    FROM public.profiles p
    LEFT JOIN public.daily_runs t ON t.user_id = me AND t.challenge_date = today
    WHERE p.id = me
  );
END;
$$;
REVOKE ALL ON FUNCTION public.my_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_stats() TO authenticated;
