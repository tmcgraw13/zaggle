-- ============================================================
-- Zaggle: usernames, friends, daily challenge runs, leaderboards
-- ============================================================
-- * Usernames: unique handle (a-z 0-9 _) separate from the display name.
--   Nullable so existing rows keep working; the app asks for one on next sign-in.
-- * Friends: request by username or phone number, the other player accepts.
--   Phone lookups happen server-side against auth.users; the number is never
--   stored in a public table and the caller can't tell whether it has an account.
-- * Daily runs: one 60-second run per player per challenge day, played through
--   the daily-play Edge Function, which validates and scores every word.
--   Players can't write runs directly, and can't read the challenge letters.
-- * Leaderboards: today, this week (Mon 4am → Mon 4am ET, sum of daily scores)
--   and friends, through SECURITY DEFINER functions that return names,
--   characters and scores only.
-- * Winners: yesterday's daily winner and last week's winner are recorded at
--   each 4am drop (record_winners, called by the daily-challenge function).

-- ------------------------------------------------------------
-- Challenge day. Must match the daily-challenge / daily-play functions
-- (CHALLENGE_TIMEZONE, CHALLENGE_DROP_HOUR): America/New_York, 4am rollover.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.challenge_day()
RETURNS date
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT ((now() AT TIME ZONE 'America/New_York') - interval '4 hours')::date;
$$;

-- Monday of the challenge week containing d.
CREATE OR REPLACE FUNCTION public.challenge_week_start(d date)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT (d - ((extract(isodow FROM d)::int) - 1));
$$;

-- ------------------------------------------------------------
-- Usernames
-- ------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_username_format') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_username_format CHECK (username ~ '^[a-z0-9_]{3,15}$');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_key ON public.profiles (username);

-- ------------------------------------------------------------
-- Hide challenge letters from players (they'd see the whole run in advance).
-- Admins read letters through admin_challenges().
-- ------------------------------------------------------------
REVOKE ALL ON public.daily_challenges FROM authenticated, anon;
GRANT SELECT (challenge_date, status, reviewed_by, created_at, updated_at) ON public.daily_challenges TO authenticated;
GRANT UPDATE (status, reviewed_by) ON public.daily_challenges TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_challenges(p_since date)
RETURNS TABLE (challenge_date date, letters text, status text, ai_review jsonb, reviewed_by text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT c.challenge_date, c.letters, c.status, c.ai_review, c.reviewed_by
    FROM public.daily_challenges c
    WHERE c.challenge_date >= p_since
    ORDER BY c.challenge_date;
END;
$$;

-- ------------------------------------------------------------
-- Daily runs (written only by the daily-play function, as service_role)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_runs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  challenge_date date NOT NULL REFERENCES public.daily_challenges (challenge_date) ON DELETE CASCADE,
  started_at     timestamptz NOT NULL DEFAULT now(),
  deadline       timestamptz NOT NULL,
  hand           text[] NOT NULL,
  seq_index      integer NOT NULL,
  score          integer NOT NULL DEFAULT 0,
  combo          integer NOT NULL DEFAULT 0,
  max_combo      integer NOT NULL DEFAULT 0,
  last_play_at   timestamptz,
  words          jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{word, points}]
  best_word      text,
  best_points    integer NOT NULL DEFAULT 0,
  version        integer NOT NULL DEFAULT 0,           -- optimistic lock
  UNIQUE (user_id, challenge_date)
);
CREATE INDEX IF NOT EXISTS daily_runs_day_score ON public.daily_runs (challenge_date, score DESC, started_at);

ALTER TABLE public.daily_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_runs FROM authenticated, anon;
-- No policies: players reach runs only through the functions below.

-- ------------------------------------------------------------
-- Friends
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.friend_requests (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  to_user      uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CHECK (from_user <> to_user),
  UNIQUE (from_user, to_user)
);
CREATE INDEX IF NOT EXISTS friend_requests_to_pending ON public.friend_requests (to_user) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS public.friendships (
  user_a     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  user_b     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b)
);
CREATE INDEX IF NOT EXISTS friendships_user_b ON public.friendships (user_b);

-- Every phone lookup is logged (no number stored) so lookups can be capped
-- whether or not the number has an account.
CREATE TABLE IF NOT EXISTS public.friend_lookups (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS friend_lookups_user_time ON public.friend_lookups (user_id, created_at);

ALTER TABLE public.friend_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friend_lookups  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.friend_requests, public.friendships, public.friend_lookups FROM authenticated, anon;

-- Friend ids of a user (both directions).
CREATE OR REPLACE FUNCTION public.friend_ids(p_user uuid)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN f.user_a = p_user THEN f.user_b ELSE f.user_a END
  FROM public.friendships f
  WHERE f.user_a = p_user OR f.user_b = p_user;
$$;

-- Core of both request paths. Returns 'sent' | 'accepted' | 'already_friends' | 'self'.
CREATE OR REPLACE FUNCTION public._friend_request_to(p_target uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  sent_today integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF p_target = me THEN RETURN 'self'; END IF;

  IF EXISTS (SELECT 1 FROM public.friendships
             WHERE user_a = least(me, p_target) AND user_b = greatest(me, p_target)) THEN
    RETURN 'already_friends';
  END IF;

  -- They already asked me: accept instead of creating a second request.
  IF EXISTS (SELECT 1 FROM public.friend_requests
             WHERE from_user = p_target AND to_user = me AND status = 'pending') THEN
    UPDATE public.friend_requests SET status = 'accepted', responded_at = now()
    WHERE from_user = p_target AND to_user = me;
    INSERT INTO public.friendships (user_a, user_b)
    VALUES (least(me, p_target), greatest(me, p_target)) ON CONFLICT DO NOTHING;
    RETURN 'accepted';
  END IF;

  SELECT count(*) INTO sent_today FROM public.friend_requests
  WHERE from_user = me AND created_at > now() - interval '1 day';
  IF sent_today >= 30 THEN
    RAISE EXCEPTION 'Too many friend requests today. Try again tomorrow.' USING ERRCODE = 'P0001';
  END IF;

  -- Re-sending after a decline re-opens the request.
  INSERT INTO public.friend_requests (from_user, to_user)
  VALUES (me, p_target)
  ON CONFLICT (from_user, to_user)
  DO UPDATE SET status = 'pending', created_at = now(), responded_at = NULL
  WHERE public.friend_requests.status = 'declined';
  RETURN 'sent';
END;
$$;
REVOKE ALL ON FUNCTION public._friend_request_to(uuid) FROM PUBLIC, anon, authenticated;

-- By username. Usernames are public handles, so 'not_found' is fine to reveal.
CREATE OR REPLACE FUNCTION public.friend_request_by_username(p_username text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target uuid;
BEGIN
  SELECT id INTO target FROM public.profiles
  WHERE username = lower(btrim(ltrim(btrim(p_username), '@')));
  IF target IS NULL THEN RETURN 'not_found'; END IF;
  RETURN public._friend_request_to(target);
END;
$$;

-- By phone number. Always answers 'sent' (or 'accepted' / 'already_friends'
-- for numbers the caller is already connected to) so it can't be used to
-- find out who has an account. Capped at 20 lookups a day.
CREATE OR REPLACE FUNCTION public.friend_request_by_phone(p_phone text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  digits text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  target uuid;
  result text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF length(digits) = 10 THEN digits := '1' || digits; END IF;   -- US numbers without the 1
  IF length(digits) < 8 OR length(digits) > 15 THEN
    RAISE EXCEPTION 'That doesn''t look like a phone number.' USING ERRCODE = 'P0001';
  END IF;

  IF (SELECT count(*) FROM public.friend_lookups
      WHERE user_id = me AND created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'Too many lookups today. Try again tomorrow.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.friend_lookups (user_id) VALUES (me);

  -- auth.users.phone is stored as digits without '+'.
  SELECT u.id INTO target FROM auth.users u
  JOIN public.profiles p ON p.id = u.id
  WHERE u.phone = digits;

  IF target IS NULL THEN RETURN 'sent'; END IF;
  result := public._friend_request_to(target);
  RETURN CASE WHEN result = 'self' THEN 'sent' ELSE result END;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_friend_request(p_id uuid, p_accept boolean)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  req public.friend_requests;
BEGIN
  SELECT * INTO req FROM public.friend_requests
  WHERE id = p_id AND to_user = me AND status = 'pending'
  FOR UPDATE;
  IF req.id IS NULL THEN RETURN 'not_found'; END IF;

  UPDATE public.friend_requests
  SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END, responded_at = now()
  WHERE id = p_id;

  IF p_accept THEN
    INSERT INTO public.friendships (user_a, user_b)
    VALUES (least(me, req.from_user), greatest(me, req.from_user)) ON CONFLICT DO NOTHING;
    RETURN 'accepted';
  END IF;
  RETURN 'declined';
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_friend_request(p_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.friend_requests
  WHERE id = p_id AND from_user = auth.uid() AND status = 'pending';
$$;

CREATE OR REPLACE FUNCTION public.remove_friend(p_user uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.friendships
  WHERE user_a = least(auth.uid(), p_user) AND user_b = greatest(auth.uid(), p_user);
  DELETE FROM public.friend_requests
  WHERE (from_user = auth.uid() AND to_user = p_user) OR (from_user = p_user AND to_user = auth.uid());
$$;

-- Pending requests, both directions.
CREATE OR REPLACE FUNCTION public.my_friend_requests()
RETURNS TABLE (id uuid, direction text, user_id uuid, display_name text, username text, icon text, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.id,
         CASE WHEN r.to_user = auth.uid() THEN 'incoming' ELSE 'outgoing' END,
         p.id, p.display_name, p.username, p.icon, r.created_at
  FROM public.friend_requests r
  JOIN public.profiles p
    ON p.id = CASE WHEN r.to_user = auth.uid() THEN r.from_user ELSE r.to_user END
  WHERE r.status = 'pending' AND (r.to_user = auth.uid() OR r.from_user = auth.uid())
  ORDER BY r.created_at DESC;
$$;

-- ------------------------------------------------------------
-- Streak: consecutive challenge days played, ending today (or yesterday,
-- so the streak doesn't show as broken before you've played today).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.daily_streak(p_user uuid)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  d date := public.challenge_day();
  n integer := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.daily_runs WHERE user_id = p_user AND challenge_date = d) THEN
    d := d - 1;
  END IF;
  WHILE EXISTS (SELECT 1 FROM public.daily_runs WHERE user_id = p_user AND challenge_date = d) LOOP
    n := n + 1;
    d := d - 1;
  END LOOP;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.daily_streak(uuid) FROM PUBLIC, anon, authenticated;

-- Friends with today's score, this week's total and streak.
CREATE OR REPLACE FUNCTION public.my_friends()
RETURNS TABLE (user_id uuid, display_name text, username text, icon text,
               today_score integer, played_today boolean, week_score integer, streak integer)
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
         public.daily_streak(p.id)
  FROM d
  CROSS JOIN public.friend_ids(auth.uid()) AS f(id)
  JOIN public.profiles p ON p.id = f.id
  LEFT JOIN public.daily_runs t ON t.user_id = p.id AND t.challenge_date = d.today
  ORDER BY 7 DESC, p.display_name;
$$;

-- ------------------------------------------------------------
-- Leaderboards
--   today         global top 50 for today, plus the caller
--   week          global top 50 for this week (sum of daily scores), plus the caller
--   friends       caller + friends, ranked by this week's total
--   friends_today caller + friends, ranked by today's score (not played = null)
-- Ties: earlier first run wins.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.leaderboard(p_scope text)
RETURNS TABLE (rank integer, user_id uuid, display_name text, username text, icon text,
               score integer, today_score integer, played_today boolean, is_me boolean)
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
      )
      SELECT x.rk, x.user_id, p.display_name, p.username, p.icon, x.score, x.today_score, true, x.user_id = me
      FROM ranked x JOIN public.profiles p ON p.id = x.user_id
      WHERE x.rk <= 50 OR x.user_id = me
      ORDER BY x.rk;

  ELSIF p_scope = 'week' THEN
    RETURN QUERY
      WITH totals AS (
        SELECT r.user_id, sum(r.score)::int AS score, min(r.started_at) AS first_at,
               coalesce(max(r.score) FILTER (WHERE r.challenge_date = today), 0)::int AS today_score,
               bool_or(r.challenge_date = today) AS played_today
        FROM public.daily_runs r WHERE r.challenge_date BETWEEN wk AND today
        GROUP BY r.user_id
      ), ranked AS (
        SELECT t.*, (row_number() OVER (ORDER BY t.score DESC, t.first_at))::int AS rk FROM totals t
      )
      SELECT x.rk, x.user_id, p.display_name, p.username, p.icon, x.score, x.today_score, x.played_today, x.user_id = me
      FROM ranked x JOIN public.profiles p ON p.id = x.user_id
      WHERE x.rk <= 50 OR x.user_id = me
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
             x.today_score, x.played_today, x.user_id = me
      FROM ranked x JOIN public.profiles p ON p.id = x.user_id
      ORDER BY x.rk;
  ELSE
    RAISE EXCEPTION 'unknown scope %', p_scope;
  END IF;
END;
$$;

-- Everything the home card and the daily page need in one call.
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
    'streak', public.daily_streak(me)
  );
END;
$$;

-- ------------------------------------------------------------
-- Winners (recorded by the daily-challenge function at each 4am drop)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_winners (
  challenge_date date PRIMARY KEY,
  user_id        uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  score          integer NOT NULL,
  recorded_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.weekly_winners (
  week_start  date PRIMARY KEY,
  user_id     uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  score       integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.daily_winners  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_winners ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_winners, public.weekly_winners FROM authenticated, anon;

-- Records every finished day / week that has runs and no winner yet. Idempotent.
CREATE OR REPLACE FUNCTION public.record_winners()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  today date := public.challenge_day();
  days integer;
  weeks integer;
BEGIN
  INSERT INTO public.daily_winners (challenge_date, user_id, score)
  SELECT DISTINCT ON (r.challenge_date) r.challenge_date, r.user_id, r.score
  FROM public.daily_runs r
  WHERE r.challenge_date < today
    AND NOT EXISTS (SELECT 1 FROM public.daily_winners w WHERE w.challenge_date = r.challenge_date)
  ORDER BY r.challenge_date, r.score DESC, r.started_at
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS days = ROW_COUNT;

  INSERT INTO public.weekly_winners (week_start, user_id, score)
  SELECT DISTINCT ON (t.wk) t.wk, t.user_id, t.score
  FROM (
    SELECT public.challenge_week_start(r.challenge_date) AS wk, r.user_id,
           sum(r.score)::int AS score, min(r.started_at) AS first_at
    FROM public.daily_runs r
    WHERE public.challenge_week_start(r.challenge_date) < public.challenge_week_start(today)
    GROUP BY 1, 2
  ) t
  WHERE NOT EXISTS (SELECT 1 FROM public.weekly_winners w WHERE w.week_start = t.wk)
  ORDER BY t.wk, t.score DESC, t.first_at
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS weeks = ROW_COUNT;

  RETURN jsonb_build_object('daily', days, 'weekly', weeks);
END;
$$;
REVOKE ALL ON FUNCTION public.record_winners() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_winners() TO service_role;

-- ------------------------------------------------------------
-- Admin: daily challenge participation
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_daily_stats(days integer DEFAULT 14)
RETURNS TABLE (challenge_date date, players integer, avg_score integer, top_score integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT g.d::date,
           count(r.id)::int,
           coalesce(round(avg(r.score)), 0)::int,
           coalesce(max(r.score), 0)::int
    FROM generate_series(public.challenge_day() - (days - 1), public.challenge_day(), interval '1 day') AS g(d)
    LEFT JOIN public.daily_runs r ON r.challenge_date = g.d::date
    GROUP BY g.d
    ORDER BY g.d;
END;
$$;

-- ------------------------------------------------------------
-- Function grants: signed-in players only (anon gets nothing)
-- ------------------------------------------------------------
REVOKE ALL ON FUNCTION public.friend_ids(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.friend_request_by_username(text),
                       public.friend_request_by_phone(text),
                       public.respond_friend_request(uuid, boolean),
                       public.cancel_friend_request(uuid),
                       public.remove_friend(uuid),
                       public.my_friend_requests(),
                       public.my_friends(),
                       public.leaderboard(text),
                       public.daily_status(),
                       public.admin_challenges(date),
                       public.admin_daily_stats(integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.friend_request_by_username(text),
                          public.friend_request_by_phone(text),
                          public.respond_friend_request(uuid, boolean),
                          public.cancel_friend_request(uuid),
                          public.remove_friend(uuid),
                          public.my_friend_requests(),
                          public.my_friends(),
                          public.leaderboard(text),
                          public.daily_status(),
                          public.admin_challenges(date),
                          public.admin_daily_stats(integer)
  TO authenticated;
