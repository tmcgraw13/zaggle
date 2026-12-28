-- ============================================================
-- Zaggle: diamonds for the week's top three
-- ============================================================
-- * Week, against everyone: 5 diamonds for 1st, 3 for 2nd, 1 for 3rd.
--   Day: still 1 for the winner. (Was: 1 for a day, 3 for the week's winner.)
-- * A place only pays if the player beat somebody, as before: 1st needs 2
--   players, 2nd needs 3 and 3rd needs 4. A score of 0 pays nothing.
-- * Still counted from the recorded results, so past weeks are paid the same.

UPDATE public.feature_flags
SET description = 'Diamonds against everyone: 1 for winning a day; 5, 3 and 1 for the top three of a week. Shown on friends and leaderboards.'
WHERE key = 'diamonds';

-- Finished weeks' top three. weekly_winners keeps the winner alone.
CREATE TABLE IF NOT EXISTS public.weekly_podium (
  week_start  date NOT NULL,
  place       integer NOT NULL CHECK (place BETWEEN 1 AND 3),
  user_id     uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  score       integer NOT NULL,
  players     integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (week_start, place)
);
CREATE INDEX IF NOT EXISTS weekly_podium_user ON public.weekly_podium (user_id);
ALTER TABLE public.weekly_podium ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.weekly_podium FROM anon, authenticated;

-- Weeks already recorded: the winner stays, and the runners-up come from the runs.
INSERT INTO public.weekly_podium (week_start, place, user_id, score, players)
SELECT w.week_start, 1, w.user_id, w.score, coalesce(w.players, 1) FROM public.weekly_winners w
ON CONFLICT DO NOTHING;
INSERT INTO public.weekly_podium (week_start, place, user_id, score, players)
SELECT r.week_start, r.place, r.user_id, r.score, r.players
FROM (
  SELECT w.week_start, t.user_id, t.score, coalesce(w.players, 1) AS players,
         1 + (row_number() OVER (PARTITION BY w.week_start ORDER BY t.score DESC, t.first_at))::int AS place
  FROM public.weekly_winners w
  CROSS JOIN LATERAL (
    SELECT d.user_id, sum(d.score)::int AS score, min(d.started_at) AS first_at
    FROM public.daily_runs d
    WHERE d.challenge_date BETWEEN w.week_start AND w.week_start + 6
      AND d.user_id IS DISTINCT FROM w.user_id
      AND NOT EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = d.user_id)
    GROUP BY d.user_id
  ) t
) r
WHERE r.place <= 3
ON CONFLICT DO NOTHING;

-- Same as before, plus the week's 2nd and 3rd.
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

  INSERT INTO public.weekly_podium (week_start, place, user_id, score, players)
  SELECT p.wk, p.place, p.user_id, p.score, p.players
  FROM (
    SELECT t.*, (row_number() OVER (PARTITION BY t.wk ORDER BY t.score DESC, t.first_at))::int AS place,
           (count(*) OVER (PARTITION BY t.wk))::int AS players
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
  ) p
  WHERE p.place <= 3
  ON CONFLICT DO NOTHING;

  INSERT INTO public.weekly_winners (week_start, user_id, score, players)
  SELECT p.week_start, p.user_id, p.score, p.players FROM public.weekly_podium p
  WHERE p.place = 1
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS weeks = ROW_COUNT;

  RETURN jsonb_build_object('daily', days, 'weekly', weeks);
END;
$$;
REVOKE ALL ON FUNCTION public.record_winners() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_winners() TO service_role;

-- What a player's results are worth. The one place that knows.
CREATE OR REPLACE FUNCTION public._diamonds(p_user uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT count(*) FROM public.daily_winners d
          WHERE d.user_id = p_user AND d.score > 0 AND d.players >= 2)::int
       + (SELECT coalesce(sum(CASE w.place WHEN 1 THEN 5 WHEN 2 THEN 3 ELSE 1 END), 0)
          FROM public.weekly_podium w
          WHERE w.user_id = p_user AND w.score > 0 AND w.players > w.place)::int;
$$;
REVOKE ALL ON FUNCTION public._diamonds(uuid) FROM PUBLIC, anon, authenticated;

-- Replaced by the player's own row on the Friends page (my_stats).
DROP FUNCTION IF EXISTS public.my_diamonds();
DROP FUNCTION IF EXISTS public._diamond_wins(uuid);
