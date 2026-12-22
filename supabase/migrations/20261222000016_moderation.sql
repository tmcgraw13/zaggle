-- ============================================================
-- Zaggle: moderation for player names (App Store guideline 1.2)
-- ============================================================
--   * Name filter: display names and usernames are checked against
--     blocked_name_terms (admins can add terms). Existing names aren't touched.
--   * Block: hides a player from your leaderboards and stops friend requests
--     and nudges both ways. Blocking removes the friendship.
--   * Report: players flag a name; admins reset the name or ban the player.
--   * Ban: hidden from every leaderboard and can't play the daily challenge.

-- ------------------------------------------------------------
-- Name filter
--   contains  matches anywhere in the name, after undoing l33t spelling
--   exact     matches a whole word of the name (so "glass" is fine, "ass" isn't)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.blocked_name_terms (
  term       text PRIMARY KEY CHECK (term ~ '^[a-z]+$'),
  match      text NOT NULL DEFAULT 'contains' CHECK (match IN ('contains', 'exact')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.blocked_name_terms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.blocked_name_terms FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.blocked_name_terms TO authenticated;
DROP POLICY IF EXISTS "Admins manage blocked name terms" ON public.blocked_name_terms;
CREATE POLICY "Admins manage blocked name terms"
  ON public.blocked_name_terms FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

INSERT INTO public.blocked_name_terms (term, match) VALUES
  ('fuck', 'contains'),
  ('shit', 'contains'),
  ('cunt', 'contains'),
  ('nigger', 'contains'),
  ('nigga', 'contains'),
  ('faggot', 'contains'),
  ('bitch', 'contains'),
  ('whore', 'contains'),
  ('slut', 'contains'),
  ('retard', 'contains'),
  ('kike', 'contains'),
  ('chink', 'contains'),
  ('pussy', 'contains'),
  ('penis', 'contains'),
  ('vagina', 'contains'),
  ('porn', 'contains'),
  ('nazi', 'contains'),
  ('hitler', 'contains'),
  ('kkk', 'contains'),
  ('dildo', 'contains'),
  ('jizz', 'contains'),
  ('wank', 'contains'),
  ('twat', 'contains'),
  ('tranny', 'contains'),
  ('dyke', 'contains'),
  ('beaner', 'contains'),
  ('wetback', 'contains'),
  ('gook', 'contains'),
  ('molest', 'contains'),
  ('asshole', 'contains'),
  ('bastard', 'contains'),
  ('rapist', 'contains'),
  ('cocksuck', 'contains'),
  ('motherf', 'contains'),
  ('zaggle', 'contains'),
  ('ass', 'exact'),
  ('cum', 'exact'),
  ('tits', 'exact'),
  ('tit', 'exact'),
  ('sex', 'exact'),
  ('anal', 'exact'),
  ('rape', 'exact'),
  ('dick', 'exact'),
  ('cock', 'exact'),
  ('coon', 'exact'),
  ('pedo', 'exact'),
  ('spic', 'exact'),
  ('fag', 'exact'),
  ('boob', 'exact'),
  ('boobs', 'exact'),
  ('admin', 'exact'),
  ('moderator', 'exact'),
  ('mod', 'exact'),
  ('support', 'exact'),
  ('official', 'exact'),
  ('staff', 'exact')
ON CONFLICT (term) DO NOTHING;

-- Lowercase, undo common letter swaps (0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a, $→s, !→i), letters only.
CREATE OR REPLACE FUNCTION public._normalize_name(t text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT regexp_replace(translate(lower(coalesce(t, '')), '013457@$!', 'oieastasi'), '[^a-z]', '', 'g');
$$;

CREATE OR REPLACE FUNCTION public.name_allowed(t text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.blocked_name_terms b
    WHERE (b.match = 'contains' AND strpos(public._normalize_name(t), b.term) > 0)
       OR (b.match = 'exact' AND EXISTS (
             SELECT 1 FROM regexp_split_to_table(lower(coalesce(t, '')), '[^a-z0-9@$!]+') AS w
             WHERE public._normalize_name(w) = b.term))
       OR (b.match = 'exact' AND public._normalize_name(t) = b.term)
  );
$$;
REVOKE ALL ON FUNCTION public.name_allowed(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.name_allowed(text) TO authenticated;

CREATE OR REPLACE FUNCTION public._check_profile_names()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (TG_OP = 'INSERT' OR NEW.display_name IS DISTINCT FROM OLD.display_name)
     AND NOT public.name_allowed(NEW.display_name) THEN
    RAISE EXCEPTION 'name_not_allowed' USING ERRCODE = 'P0001', DETAIL = 'display_name';
  END IF;
  IF NEW.username IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.username IS DISTINCT FROM OLD.username)
     AND NOT public.name_allowed(NEW.username) THEN
    RAISE EXCEPTION 'name_not_allowed' USING ERRCODE = 'P0001', DETAIL = 'username';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS profiles_check_names ON public.profiles;
CREATE TRIGGER profiles_check_names
  BEFORE INSERT OR UPDATE OF display_name, username ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public._check_profile_names();

-- ------------------------------------------------------------
-- Bans (admins only; separate table so players can't touch it)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.banned_players (
  user_id    uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  reason     text,
  banned_by  uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.banned_players ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.banned_players FROM anon, authenticated;

-- ------------------------------------------------------------
-- Blocks
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_blocks (
  blocker    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  blocked    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker, blocked),
  CHECK (blocker <> blocked)
);
CREATE INDEX IF NOT EXISTS player_blocks_blocked ON public.player_blocks (blocked);
ALTER TABLE public.player_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.player_blocks FROM anon, authenticated;

-- Is `other` hidden from `viewer`'s lists? Banned, or blocked by the viewer.
CREATE OR REPLACE FUNCTION public._hidden_from(viewer uuid, other uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT other <> viewer AND (
    EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = other)
    OR EXISTS (SELECT 1 FROM public.player_blocks k WHERE k.blocker = viewer AND k.blocked = other)
  );
$$;
REVOKE ALL ON FUNCTION public._hidden_from(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._blocked_either_way(a uuid, b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.player_blocks k
                 WHERE (k.blocker = a AND k.blocked = b) OR (k.blocker = b AND k.blocked = a))
      OR EXISTS (SELECT 1 FROM public.banned_players x WHERE x.user_id IN (a, b));
$$;
REVOKE ALL ON FUNCTION public._blocked_either_way(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Friend requests and friendships between blocked (or banned) players are
-- silently dropped, so a blocked player can't tell they were blocked.
CREATE OR REPLACE FUNCTION public._skip_if_blocked()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'friend_requests' THEN
    IF public._blocked_either_way(NEW.from_user, NEW.to_user) THEN RETURN NULL; END IF;
  ELSIF public._blocked_either_way(NEW.user_a, NEW.user_b) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS friend_requests_skip_blocked ON public.friend_requests;
CREATE TRIGGER friend_requests_skip_blocked
  BEFORE INSERT OR UPDATE ON public.friend_requests
  FOR EACH ROW EXECUTE FUNCTION public._skip_if_blocked();
DROP TRIGGER IF EXISTS friendships_skip_blocked ON public.friendships;
CREATE TRIGGER friendships_skip_blocked
  BEFORE INSERT ON public.friendships
  FOR EACH ROW EXECUTE FUNCTION public._skip_if_blocked();

CREATE OR REPLACE FUNCTION public.block_player(p_user uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF p_user IS NULL OR p_user = me THEN RAISE EXCEPTION 'invalid player' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.player_blocks (blocker, blocked) VALUES (me, p_user) ON CONFLICT DO NOTHING;
  DELETE FROM public.friendships WHERE user_a = least(me, p_user) AND user_b = greatest(me, p_user);
  DELETE FROM public.friend_requests
  WHERE (from_user = me AND to_user = p_user) OR (from_user = p_user AND to_user = me);
END;
$$;

CREATE OR REPLACE FUNCTION public.unblock_player(p_user uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.player_blocks WHERE blocker = auth.uid() AND blocked = p_user;
$$;

CREATE OR REPLACE FUNCTION public.my_blocks()
RETURNS TABLE (user_id uuid, display_name text, username text, icon text, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, p.display_name, p.username, p.icon, k.created_at
  FROM public.player_blocks k JOIN public.profiles p ON p.id = k.blocked
  WHERE k.blocker = auth.uid()
  ORDER BY k.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.block_player(uuid), public.unblock_player(uuid), public.my_blocks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_player(uuid), public.unblock_player(uuid), public.my_blocks() TO authenticated;

-- Nudges need a friendship, and blocking removes it, so blocked players can't nudge.

-- ------------------------------------------------------------
-- Reports
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter    uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  reported    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  reason      text NOT NULL CHECK (reason IN ('offensive_name', 'cheating', 'harassment', 'other')),
  details     text CHECK (char_length(details) <= 500),
  -- The name at the time of the report, so a later rename doesn't hide what was reported.
  reported_name text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  resolution  text CHECK (resolution IN ('dismissed', 'name_reset', 'banned'))
);
CREATE INDEX IF NOT EXISTS player_reports_open ON public.player_reports (created_at) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS player_reports_reporter ON public.player_reports (reporter, created_at);
ALTER TABLE public.player_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.player_reports FROM anon, authenticated;

-- Reporting can also block in the same step (the usual "Report and block").
CREATE OR REPLACE FUNCTION public.report_player(p_user uuid, p_reason text, p_details text DEFAULT NULL, p_block boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF p_user IS NULL OR p_user = me THEN RAISE EXCEPTION 'invalid player' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM public.player_reports
      WHERE reporter = me AND created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'too many reports today' USING ERRCODE = '54000';
  END IF;
  -- One open report per reporter and player is enough.
  IF NOT EXISTS (SELECT 1 FROM public.player_reports
                 WHERE reporter = me AND reported = p_user AND resolved_at IS NULL) THEN
    INSERT INTO public.player_reports (reporter, reported, reason, details, reported_name)
    SELECT me, p_user, p_reason, nullif(left(btrim(coalesce(p_details, '')), 500), ''),
           p.display_name || coalesce(' @' || p.username, '')
    FROM public.profiles p WHERE p.id = p_user;
  END IF;
  IF p_block THEN PERFORM public.block_player(p_user); END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.report_player(uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_player(uuid, text, text, boolean) TO authenticated;

-- Admin: open reports grouped by player, most reported first.
CREATE OR REPLACE FUNCTION public.admin_reports()
RETURNS TABLE (user_id uuid, display_name text, username text, icon text, reports integer,
               reasons text[], reported_names text[], details text[], first_at timestamptz, banned boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT r.reported, p.display_name, p.username, p.icon, count(*)::int,
           array_agg(DISTINCT r.reason), array_agg(DISTINCT r.reported_name),
           array_remove(array_agg(r.details ORDER BY r.created_at), NULL),
           min(r.created_at),
           EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = r.reported)
    FROM public.player_reports r JOIN public.profiles p ON p.id = r.reported
    WHERE r.resolved_at IS NULL
    GROUP BY r.reported, p.display_name, p.username, p.icon
    ORDER BY count(*) DESC, min(r.created_at);
END;
$$;

-- Admin action on a reported player:
--   dismiss     close the reports
--   reset_name  name becomes "Player" and the username is cleared, so the app
--               asks them to pick a new one
--   ban         reset the name too, and hide them everywhere
CREATE OR REPLACE FUNCTION public.admin_moderate(p_user uuid, p_action text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  IF p_action NOT IN ('dismiss', 'reset_name', 'ban', 'unban') THEN
    RAISE EXCEPTION 'unknown action %', p_action USING ERRCODE = '22023';
  END IF;
  IF p_action IN ('reset_name', 'ban') THEN
    UPDATE public.profiles SET display_name = 'Player', username = NULL WHERE id = p_user;
  END IF;
  IF p_action = 'ban' THEN
    INSERT INTO public.banned_players (user_id, banned_by) VALUES (p_user, me) ON CONFLICT DO NOTHING;
  ELSIF p_action = 'unban' THEN
    DELETE FROM public.banned_players WHERE user_id = p_user;
    RETURN;
  END IF;
  UPDATE public.player_reports
  SET resolved_at = now(), resolved_by = me,
      resolution = CASE p_action WHEN 'dismiss' THEN 'dismissed' WHEN 'reset_name' THEN 'name_reset' ELSE 'banned' END
  WHERE reported = p_user AND resolved_at IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_reports(), public.admin_moderate(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reports(), public.admin_moderate(uuid, text) TO authenticated;

-- Banned players can't start a daily run (checked by the daily-play function).
CREATE OR REPLACE FUNCTION public.is_banned(p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.banned_players WHERE user_id = p_user);
$$;
REVOKE ALL ON FUNCTION public.is_banned(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_banned(uuid) TO service_role;

-- ------------------------------------------------------------
-- Leaderboards skip banned players and players you've blocked.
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
          AND NOT public._hidden_from(me, r.user_id)
      )
      SELECT x.rk, x.user_id, p.display_name, p.username, p.icon, x.score, x.today_score, true, x.user_id = me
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
      SELECT x.rk, x.user_id, p.display_name, p.username, p.icon, x.score, x.today_score, x.played_today, x.user_id = me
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
             x.today_score, x.played_today, x.user_id = me
      FROM ranked x JOIN public.profiles p ON p.id = x.user_id
      WHERE NOT public._hidden_from(me, x.user_id)
      ORDER BY x.rk;
  ELSE
    RAISE EXCEPTION 'unknown scope %', p_scope;
  END IF;
END;
$$;
