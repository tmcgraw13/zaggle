-- ============================================================
-- Zaggle: duel stats (head-to-head records from game rooms)
-- ============================================================
-- Rooms only hold the round being played: the next start overwrites the
-- scores, and the room itself is deleted. So every round is also kept here.
-- * A duel is one round of one room. It is written by triggers while the round
--   is played, so leaving early or closing the app doesn't lose (or dodge) it.
-- * The highest score wins; sharing it is a tie. In a room of three or more,
--   head-to-head records compare each pair's scores.
-- * Rounds nobody scored in don't count.
-- * Deleting an account deletes that player's results, as everywhere else.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('duel_stats', true,
   'Duel stats page: wins, losses and head-to-head records from game rooms. Results are saved even while this is off.')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.duels (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL,
  deadline   timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS public.duel_players (
  duel_id     uuid NOT NULL REFERENCES public.duels (id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  score       integer NOT NULL DEFAULT 0,
  word_count  integer NOT NULL DEFAULT 0,
  max_combo   integer NOT NULL DEFAULT 0,
  best_word   text,
  best_points integer NOT NULL DEFAULT 0,
  PRIMARY KEY (duel_id, user_id)
);
CREATE INDEX IF NOT EXISTS duel_players_user ON public.duel_players (user_id);

-- Players only reach these through duel_stats().
ALTER TABLE public.duels        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duel_players ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.duels, public.duel_players FROM anon, authenticated;

-- The duel a room is playing (or just played).
ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS duel_id uuid REFERENCES public.duels (id) ON DELETE SET NULL;

-- ------------------------------------------------------------
-- Recording
-- ------------------------------------------------------------
-- room-play deals the players first and then moves the room to the new round,
-- so by now everyone in it is seated.
CREATE OR REPLACE FUNCTION public._duel_start()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.duels (started_at, deadline) VALUES (NEW.started_at, NEW.deadline)
  RETURNING id INTO NEW.duel_id;
  INSERT INTO public.duel_players (duel_id, user_id)
  SELECT NEW.duel_id, rp.user_id FROM public.room_players rp
  WHERE rp.room_code = NEW.code AND rp.round = NEW.round;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._duel_start() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS rooms_duel_start ON public.rooms;
CREATE TRIGGER rooms_duel_start BEFORE UPDATE OF round ON public.rooms
  FOR EACH ROW WHEN (NEW.round > OLD.round AND NEW.status = 'playing'
                     AND NEW.started_at IS NOT NULL AND NEW.deadline IS NOT NULL)
  EXECUTE FUNCTION public._duel_start();

CREATE OR REPLACE FUNCTION public._duel_score()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.duel_players d
  SET score = NEW.score,
      max_combo = NEW.max_combo,
      word_count = jsonb_array_length(NEW.words),
      (best_word, best_points) = (
        SELECT max(b.word), coalesce(max(b.points), 0)
        FROM (SELECT upper(w ->> 'word') AS word, (w ->> 'points')::int AS points
              FROM jsonb_array_elements(NEW.words) w ORDER BY 2 DESC LIMIT 1) b)
  FROM public.rooms r
  WHERE r.code = NEW.room_code AND r.round = NEW.round
    AND d.duel_id = r.duel_id AND d.user_id = NEW.user_id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._duel_score() FROM PUBLIC, anon, authenticated;
-- Same round only: dealing a new one resets the scores.
DROP TRIGGER IF EXISTS room_players_duel_score ON public.room_players;
CREATE TRIGGER room_players_duel_score AFTER UPDATE OF score, words ON public.room_players
  FOR EACH ROW WHEN (NEW.round = OLD.round AND (NEW.score <> OLD.score OR NEW.words <> OLD.words))
  EXECUTE FUNCTION public._duel_score();

-- ------------------------------------------------------------
-- The caller's stats: totals, rivals and the last 10 duels
-- ------------------------------------------------------------
-- Hidden players (banned, or blocked by the caller) are never named, but
-- duels against them still count in the caller's own totals.
CREATE OR REPLACE FUNCTION public.duel_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;

  RETURN (
    WITH games AS MATERIALIZED (
      SELECT d.id, d.started_at, m.score, m.max_combo, m.best_word, m.best_points,
             o.others + 1 AS players, o.ahead + 1 AS place,
             CASE WHEN m.score > o.top THEN 'win' WHEN m.score = o.top THEN 'tie' ELSE 'loss' END AS result
      FROM public.duel_players m
      JOIN public.duels d ON d.id = m.duel_id
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS others, max(x.score) AS top,
               (count(*) FILTER (WHERE x.score > m.score))::int AS ahead
        FROM public.duel_players x WHERE x.duel_id = m.duel_id AND x.user_id <> me
      ) o
      -- Over, including the few seconds a last word may take to arrive.
      WHERE m.user_id = me AND d.deadline < now() - interval '3 seconds'
        AND o.others > 0 AND greatest(m.score, o.top) > 0
    ), versus AS MATERIALIZED (
      SELECT g.id, g.started_at, x.user_id, g.score AS mine, x.score AS theirs,
             CASE WHEN g.score > x.score THEN 'win' WHEN g.score = x.score THEN 'tie' ELSE 'loss' END AS result,
             row_number() OVER (PARTITION BY x.user_id ORDER BY g.started_at DESC, g.id) AS nth
      FROM games g JOIN public.duel_players x ON x.duel_id = g.id AND x.user_id <> me
      WHERE NOT public._hidden_from(me, x.user_id)
    ), rivals AS (
      SELECT v.user_id, count(*)::int AS played,
             (count(*) FILTER (WHERE v.result = 'win'))::int AS wins,
             (count(*) FILTER (WHERE v.result = 'loss'))::int AS losses,
             (count(*) FILTER (WHERE v.result = 'tie'))::int AS ties,
             round(avg(v.mine))::int AS my_avg, round(avg(v.theirs))::int AS their_avg,
             max(v.mine) AS my_best, max(v.theirs) AS their_best,
             max(v.started_at) AS last_at,
             -- Last five, oldest first.
             jsonb_agg(v.result ORDER BY v.started_at, v.id) FILTER (WHERE v.nth <= 5) AS form
      FROM versus v GROUP BY v.user_id
      ORDER BY played DESC, last_at DESC LIMIT 50
    ), streaks AS (
      -- Wins with the same number of non-wins before them are consecutive.
      SELECT s.breaks, count(*) FILTER (WHERE s.result = 'win') AS wins
      FROM (SELECT g.result, count(*) FILTER (WHERE g.result <> 'win')
                     OVER (ORDER BY g.started_at, g.id) AS breaks FROM games g) s
      GROUP BY s.breaks
    )
    SELECT jsonb_build_object(
      'totals', (
        SELECT jsonb_build_object(
          'played', count(*),
          'wins', count(*) FILTER (WHERE g.result = 'win'),
          'losses', count(*) FILTER (WHERE g.result = 'loss'),
          'ties', count(*) FILTER (WHERE g.result = 'tie'),
          'avg_score', coalesce(round(avg(g.score)), 0),
          'best_score', coalesce(max(g.score), 0),
          'best_combo', coalesce(max(g.max_combo), 0),
          'best_word', (SELECT b.best_word FROM games b WHERE b.best_word IS NOT NULL
                        ORDER BY b.best_points DESC, b.started_at LIMIT 1),
          'best_word_points', coalesce(max(g.best_points), 0),
          'win_streak', coalesce((SELECT s.wins FROM streaks s ORDER BY s.breaks DESC LIMIT 1), 0),
          'best_win_streak', coalesce((SELECT max(s.wins) FROM streaks s), 0))
        FROM games g),
      'rivals', coalesce((
        SELECT jsonb_agg(to_jsonb(r) || jsonb_build_object(
                 'display_name', p.display_name, 'username', p.username, 'icon', p.icon,
                 'badges', public._badges(p.id)
               ) ORDER BY r.played DESC, r.last_at DESC)
        FROM rivals r JOIN public.profiles p ON p.id = r.user_id), '[]'),
      'recent', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
                 'id', g.id, 'started_at', g.started_at, 'score', g.score, 'result', g.result,
                 'place', g.place, 'players', g.players,
                 'opponents', coalesce((
                   SELECT jsonb_agg(jsonb_build_object('user_id', p.id, 'display_name', p.display_name,
                                                       'icon', p.icon, 'score', v.theirs)
                                    ORDER BY v.theirs DESC, p.display_name)
                   FROM versus v JOIN public.profiles p ON p.id = v.user_id WHERE v.id = g.id), '[]')
               ) ORDER BY g.started_at DESC, g.id)
        FROM (SELECT * FROM games ORDER BY started_at DESC, id LIMIT 10) g), '[]')
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.duel_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duel_stats() TO authenticated;
