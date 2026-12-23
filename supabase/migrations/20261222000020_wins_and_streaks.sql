-- ============================================================
-- Zaggle: win tallies among friends, best streaks, streak-saver push
-- ============================================================
-- * A daily (weekly) win is the highest score (total) among a player and their
--   own friends for a finished challenge day (week). At least one friend has
--   to have played, and ties go to whoever started first.
-- * Wins are recorded once a period is over and then never change, whoever
--   is added or removed as a friend later. Past periods are backfilled here
--   from today's friendships.
-- * daily_winners / weekly_winners (the global #1s) are separate and unchanged.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('wins_and_streaks', true,
   'Win tallies in the friends list, streak flames that level up, best streaks and the "your streak ends in 3h" warning.'),
  ('streak_reminders', false,
   'Push a warning in the evening (each player''s time zone) when a streak of 2+ days is about to end.')
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------
-- Wins
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.friend_wins (
  user_id      uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  period       text NOT NULL CHECK (period IN ('day', 'week')),
  period_start date NOT NULL,
  score        integer NOT NULL,
  PRIMARY KEY (user_id, period, period_start)
);

-- Finished days and weeks whose wins have been recorded (even if nobody won).
CREATE TABLE IF NOT EXISTS public.friend_win_periods (
  period       text NOT NULL CHECK (period IN ('day', 'week')),
  period_start date NOT NULL,
  recorded_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (period, period_start)
);

ALTER TABLE public.friend_wins        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friend_win_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.friend_wins, public.friend_win_periods FROM anon, authenticated;

-- Records every finished period that hasn't been recorded yet. Idempotent.
-- A period waits while one of its runs may still be scoring (a run started
-- just before 4am ends after it).
CREATE OR REPLACE FUNCTION public.record_friend_wins()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  today date := public.challenge_day();
  p record;
  n integer;
  wins jsonb := jsonb_build_object('day', 0, 'week', 0);
BEGIN
  FOR p IN
    WITH periods AS (
      SELECT 'day' AS period, r.challenge_date AS starts, r.challenge_date AS ends, max(r.deadline) AS last_deadline
      FROM public.daily_runs r GROUP BY r.challenge_date
      UNION ALL
      SELECT 'week', public.challenge_week_start(r.challenge_date),
             public.challenge_week_start(r.challenge_date) + 6, max(r.deadline)
      FROM public.daily_runs r GROUP BY public.challenge_week_start(r.challenge_date)
    )
    SELECT x.period, x.starts, x.ends FROM periods x
    WHERE x.ends < today
      AND x.last_deadline < now() - interval '1 minute'
      AND NOT EXISTS (SELECT 1 FROM public.friend_win_periods d
                      WHERE d.period = x.period AND d.period_start = x.starts)
    ORDER BY x.starts
  LOOP
    -- Claiming the period first keeps two overlapping calls from both recording it.
    INSERT INTO public.friend_win_periods (period, period_start)
    VALUES (p.period, p.starts) ON CONFLICT DO NOTHING;
    CONTINUE WHEN NOT FOUND;

    WITH totals AS (
      SELECT r.user_id, sum(r.score)::int AS score, min(r.started_at) AS first_at
      FROM public.daily_runs r
      WHERE r.challenge_date BETWEEN p.starts AND p.ends
        AND NOT EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = r.user_id)
      GROUP BY r.user_id
    ), pairs AS (
      SELECT f.user_a AS me, f.user_b AS friend FROM public.friendships f
      UNION ALL
      SELECT f.user_b, f.user_a FROM public.friendships f
    )
    INSERT INTO public.friend_wins (user_id, period, period_start, score)
    SELECT mine.user_id, p.period, p.starts, mine.score
    FROM totals mine
    JOIN pairs ON pairs.me = mine.user_id
    JOIN totals theirs ON theirs.user_id = pairs.friend
    WHERE mine.score > 0
    GROUP BY mine.user_id, mine.score
    HAVING bool_and(mine.score > theirs.score
                    OR (mine.score = theirs.score AND mine.first_at < theirs.first_at))
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    wins := jsonb_set(wins, ARRAY[p.period], to_jsonb((wins ->> p.period)::int + n));
  END LOOP;
  RETURN wins;
END;
$$;
REVOKE ALL ON FUNCTION public.record_friend_wins() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_friend_wins() TO service_role;

SELECT public.record_friend_wins();

-- Hourly, so it follows daylight saving and catches up by itself. Plain SQL:
-- no Edge Function or secret involved.
SELECT cron.unschedule('record-friend-wins')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'record-friend-wins');
SELECT cron.schedule('record-friend-wins', '5 * * * *', 'SELECT public.record_friend_wins()');

-- ------------------------------------------------------------
-- Best streak: the most consecutive challenge days ever played
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.best_daily_streak(p_user uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(max(s.days), 0)::int
  FROM (
    SELECT count(*) AS days
    FROM (
      -- Consecutive days share the same (date - row number).
      SELECT r.challenge_date - (row_number() OVER (ORDER BY r.challenge_date))::int AS island
      FROM public.daily_runs r WHERE r.user_id = p_user
    ) i
    GROUP BY i.island
  ) s;
$$;
REVOKE ALL ON FUNCTION public.best_daily_streak(uuid) FROM PUBLIC, anon, authenticated;

-- Friends list gains win tallies and the best streak.
DROP FUNCTION IF EXISTS public.my_friends();
CREATE FUNCTION public.my_friends()
RETURNS TABLE (user_id uuid, display_name text, username text, icon text,
               today_score integer, played_today boolean, week_score integer, streak integer,
               nudged_today boolean, daily_wins integer, weekly_wins integer, best_streak integer)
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
         public.best_daily_streak(p.id)
  FROM d
  CROSS JOIN public.friend_ids(auth.uid()) AS f(id)
  JOIN public.profiles p ON p.id = f.id
  LEFT JOIN public.daily_runs t ON t.user_id = p.id AND t.challenge_date = d.today
  ORDER BY 7 DESC, p.display_name;
$$;
REVOKE ALL ON FUNCTION public.my_friends() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_friends() TO authenticated;

-- Same as before, plus best_streak.
CREATE OR REPLACE FUNCTION public.daily_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  today date := public.challenge_day();
  run public.daily_runs;
  my_rank integer;
  players integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  SELECT * INTO run FROM public.daily_runs WHERE user_id = me AND challenge_date = today;
  SELECT count(*) INTO players FROM public.daily_runs WHERE challenge_date = today;
  IF run.id IS NOT NULL THEN
    SELECT count(*) + 1 INTO my_rank FROM public.daily_runs r
    WHERE r.challenge_date = today
      AND (r.score > run.score OR (r.score = run.score AND r.started_at < run.started_at));
  END IF;
  RETURN jsonb_build_object(
    'day', today,
    'available', EXISTS (SELECT 1 FROM public.daily_challenges
                         WHERE challenge_date = today AND status = 'approved'),
    'played', run.id IS NOT NULL,
    'in_progress', run.id IS NOT NULL AND run.deadline > now(),
    'score', run.score,
    'words', coalesce(run.words, '[]'::jsonb),
    'best_word', run.best_word,
    'max_combo', run.max_combo,
    'rank', my_rank,
    'players', players,
    'streak', public.daily_streak(me),
    'best_streak', public.best_daily_streak(me)
  );
END;
$$;

-- ------------------------------------------------------------
-- Streak-saver push (for the notify Edge Function, service role only)
-- ------------------------------------------------------------

-- When to warn a player in p_tz during the challenge day containing p_now, and
-- when that day ends (4am ET). Normally 8pm local the evening before it ends;
-- where it ends after noon local time (Asia, Hawaii), three hours before.
CREATE OR REPLACE FUNCTION public._streak_reminder_at(p_tz text, p_now timestamptz)
RETURNS TABLE (remind_at timestamptz, ends_at timestamptz)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN (e.ends AT TIME ZONE p_tz)::time > time '12:00'
              THEN e.ends - interval '3 hours'
              ELSE ((e.ends AT TIME ZONE p_tz)::date - 1 + time '20:00') AT TIME ZONE p_tz
         END,
         e.ends
  FROM (SELECT (((p_now AT TIME ZONE 'America/New_York') - interval '4 hours')::date + 1 + time '04:00')
               AT TIME ZONE 'America/New_York' AS ends) e;
$$;
REVOKE ALL ON FUNCTION public._streak_reminder_at(text, timestamptz) FROM PUBLIC, anon, authenticated;

-- Claims this hour's streak warnings: players with a streak of 2+ who haven't
-- played today's (approved) challenge. Logged here, so at most one a day.
CREATE OR REPLACE FUNCTION public.claim_streak_reminders()
RETURNS TABLE (user_id uuid, token text, platform text, apns_env text, streak integer, hours_left integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  today date := public.challenge_day();
BEGIN
  IF NOT coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'streak_reminders'), false)
     OR NOT EXISTS (SELECT 1 FROM public.daily_challenges WHERE challenge_date = today AND status = 'approved') THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH due AS (
    SELECT DISTINCT t.user_id
    FROM public.push_tokens t
    CROSS JOIN LATERAL public._streak_reminder_at(t.tz, now()) w
    WHERE now() >= w.remind_at AND now() < w.remind_at + interval '1 hour'
      AND NOT EXISTS (SELECT 1 FROM public.daily_runs r WHERE r.user_id = t.user_id AND r.challenge_date = today)
      -- Played yesterday and the day before: a streak of at least 2.
      AND EXISTS (SELECT 1 FROM public.daily_runs r WHERE r.user_id = t.user_id AND r.challenge_date = today - 1)
      AND EXISTS (SELECT 1 FROM public.daily_runs r WHERE r.user_id = t.user_id AND r.challenge_date = today - 2)
      AND NOT EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = t.user_id)
  ), claimed AS (
    INSERT INTO public.notification_log (user_id, kind, day)
    SELECT d.user_id, 'streak_saver', today FROM due d
    ON CONFLICT DO NOTHING
    RETURNING notification_log.user_id
  )
  SELECT t.user_id, t.token, t.platform, t.apns_env, public.daily_streak(t.user_id),
         greatest(1, round(extract(epoch FROM (w.ends_at - now())) / 3600))::int
  FROM claimed c
  JOIN public.push_tokens t ON t.user_id = c.user_id
  CROSS JOIN LATERAL public._streak_reminder_at(t.tz, now()) w;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_streak_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_streak_reminders() TO service_role;
