-- ============================================================
-- Zaggle: live rooms on Supabase (replaces the Flask + Socket.IO game server)
-- ============================================================
-- A room is /room?code=ABCD. Players and scores live here; the room-play
-- Edge Function deals tiles and scores words (service role), and these RPCs
-- handle the lobby. Every change to a room sends a "changed" message on the
-- private Realtime channel "room:ABCD"; the app then re-reads room_state().
--
-- Everyone in a round draws from the same letter sequence, so all players
-- see the same tiles in the same order. Names and characters come from
-- profiles, so the name filter and bans apply in rooms too.

CREATE TABLE IF NOT EXISTS public.rooms (
  code       text PRIMARY KEY CHECK (code ~ '^[A-Z]{4}$'),
  host       uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  status     text NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby', 'playing', 'finished')),
  round      integer NOT NULL DEFAULT 0,
  letters    text,
  started_at timestamptz,
  deadline   timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rooms_updated ON public.rooms (updated_at);

CREATE TABLE IF NOT EXISTS public.room_players (
  room_code    text NOT NULL REFERENCES public.rooms (code) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  joined_at    timestamptz NOT NULL DEFAULT now(),
  -- The round this player was dealt into; anyone else waits for the next one.
  round        integer NOT NULL DEFAULT 0,
  hand         text[] NOT NULL DEFAULT '{}',
  seq_index    integer NOT NULL DEFAULT 0,
  score        integer NOT NULL DEFAULT 0,
  combo        integer NOT NULL DEFAULT 0,
  max_combo    integer NOT NULL DEFAULT 0,
  last_play_at timestamptz,
  words        jsonb NOT NULL DEFAULT '[]',
  version      integer NOT NULL DEFAULT 0,
  PRIMARY KEY (room_code, user_id)
);
CREATE INDEX IF NOT EXISTS room_players_user ON public.room_players (user_id);

ALTER TABLE public.rooms        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_players ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rooms, public.room_players FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public._in_room(p_code text, p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.room_players WHERE room_code = p_code AND user_id = p_user);
$$;
REVOKE ALL ON FUNCTION public._in_room(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._in_room(text, uuid) TO authenticated;

-- ------------------------------------------------------------
-- Realtime: only players in a room can listen to its channel.
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "Room players receive room messages" ON realtime.messages;
CREATE POLICY "Room players receive room messages"
  ON realtime.messages FOR SELECT TO authenticated
  USING (
    realtime.messages.extension = 'broadcast'
    AND (SELECT realtime.topic()) LIKE 'room:%'
    AND public._in_room(substr((SELECT realtime.topic()), 6), (SELECT auth.uid()))
  );

CREATE OR REPLACE FUNCTION public._room_notify(p_code text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT realtime.send(jsonb_build_object('at', now()), 'changed', 'room:' || p_code, true);
$$;
REVOKE ALL ON FUNCTION public._room_notify(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._room_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  c text;
BEGIN
  IF TG_TABLE_NAME = 'rooms' THEN
    c := coalesce(NEW.code, OLD.code);
  ELSE
    c := coalesce(NEW.room_code, OLD.room_code);
  END IF;
  PERFORM public._room_notify(c);
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS rooms_notify ON public.rooms;
CREATE TRIGGER rooms_notify AFTER INSERT OR UPDATE OR DELETE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public._room_changed();
DROP TRIGGER IF EXISTS room_players_notify ON public.room_players;
CREATE TRIGGER room_players_notify AFTER INSERT OR UPDATE OR DELETE ON public.room_players
  FOR EACH ROW EXECUTE FUNCTION public._room_changed();

-- A rename or new character shows up in the player's rooms straight away.
CREATE OR REPLACE FUNCTION public._profile_room_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public._room_notify(rp.room_code) FROM public.room_players rp WHERE rp.user_id = NEW.id;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS profiles_room_notify ON public.profiles;
CREATE TRIGGER profiles_room_notify AFTER UPDATE OF display_name, icon ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public._profile_room_notify();

-- ------------------------------------------------------------
-- Lobby
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._room_guard()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF NOT coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'live_games'), false) THEN
    RAISE EXCEPTION 'live_games_off' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.banned_players WHERE user_id = me) THEN
    RAISE EXCEPTION 'banned' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = me) THEN
    RAISE EXCEPTION 'no_profile' USING ERRCODE = 'P0001';
  END IF;
  RETURN me;
END;
$$;
REVOKE ALL ON FUNCTION public._room_guard() FROM PUBLIC, anon, authenticated;

-- New room with a random code; the caller is the host.
CREATE OR REPLACE FUNCTION public.create_room()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := public._room_guard();
  c text;
BEGIN
  -- Rooms nobody has touched for half a day are gone.
  DELETE FROM public.rooms WHERE updated_at < now() - interval '12 hours';
  -- One room per host at a time.
  DELETE FROM public.rooms WHERE host = me;

  FOR attempt IN 1..50 LOOP
    SELECT string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + floor(random() * 24)::int, 1), '')
    INTO c FROM generate_series(1, 4);
    CONTINUE WHEN NOT public.name_allowed(c);
    BEGIN
      INSERT INTO public.rooms (code, host) VALUES (c, me);
      INSERT INTO public.room_players (room_code, user_id) VALUES (c, me);
      RETURN c;
    EXCEPTION WHEN unique_violation THEN
      -- code taken, try another
    END;
  END LOOP;
  RAISE EXCEPTION 'no free room code' USING ERRCODE = '53000';
END;
$$;

-- ok | not_found | full
CREATE OR REPLACE FUNCTION public.join_room(p_code text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := public._room_guard();
  c text := upper(btrim(coalesce(p_code, '')));
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.rooms WHERE code = c) THEN RETURN 'not_found'; END IF;
  IF public._in_room(c, me) THEN RETURN 'ok'; END IF;
  IF (SELECT count(*) FROM public.room_players WHERE room_code = c) >= 10 THEN RETURN 'full'; END IF;
  INSERT INTO public.room_players (room_code, user_id) VALUES (c, me) ON CONFLICT DO NOTHING;
  UPDATE public.rooms SET updated_at = now() WHERE code = c;
  RETURN 'ok';
END;
$$;

-- Leaving hands the host role to whoever joined next; an empty room is deleted.
CREATE OR REPLACE FUNCTION public.leave_room(p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  next_host uuid;
BEGIN
  DELETE FROM public.room_players WHERE room_code = p_code AND user_id = me;
  SELECT user_id INTO next_host FROM public.room_players WHERE room_code = p_code ORDER BY joined_at LIMIT 1;
  IF next_host IS NULL THEN
    DELETE FROM public.rooms WHERE code = p_code;
  ELSE
    UPDATE public.rooms SET host = next_host, updated_at = now() WHERE code = p_code AND host = me;
  END IF;
END;
$$;

-- Everything the room screen shows. Only the caller's own hand is included.
CREATE OR REPLACE FUNCTION public.room_state(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  r public.rooms;
  mine public.room_players;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.rooms WHERE code = p_code;
  IF r.code IS NULL OR NOT public._in_room(p_code, me) THEN RETURN NULL; END IF;
  SELECT * INTO mine FROM public.room_players WHERE room_code = p_code AND user_id = me;

  RETURN jsonb_build_object(
    'code', r.code,
    'status', CASE WHEN r.status = 'playing' AND now() > r.deadline THEN 'finished' ELSE r.status END,
    'round', r.round,
    'host', r.host,
    'started_at', r.started_at,
    'deadline', r.deadline,
    'server_now', now(),
    'players', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'user_id', p.id,
               'display_name', p.display_name,
               'icon', p.icon,
               'is_host', p.id = r.host,
               'is_me', p.id = me,
               'in_round', rp.round = r.round AND r.round > 0,
               'score', CASE WHEN rp.round = r.round THEN rp.score ELSE 0 END,
               'words', CASE WHEN rp.round = r.round THEN (SELECT coalesce(jsonb_agg(w -> 'word'), '[]') FROM jsonb_array_elements(rp.words) w) ELSE '[]' END,
               'max_combo', CASE WHEN rp.round = r.round THEN rp.max_combo ELSE 0 END
             ) ORDER BY rp.joined_at)
      FROM public.room_players rp JOIN public.profiles p ON p.id = rp.user_id
      WHERE rp.room_code = r.code
    ), '[]'),
    'me', jsonb_build_object(
      'in_round', mine.round = r.round AND r.round > 0,
      'hand', CASE WHEN mine.round = r.round THEN to_jsonb(mine.hand) ELSE '[]' END,
      'combo', mine.combo
    )
  );
END;
$$;

-- Any player can close a round once its clock has run out.
CREATE OR REPLACE FUNCTION public.finish_room(p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public._in_room(p_code, auth.uid()) THEN RETURN; END IF;
  UPDATE public.rooms SET status = 'finished', updated_at = now()
  WHERE code = p_code AND status = 'playing' AND now() >= deadline - interval '1 second';
END;
$$;

-- Host: everyone back to the lobby.
CREATE OR REPLACE FUNCTION public.reset_room(p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.rooms SET status = 'lobby', started_at = NULL, deadline = NULL, updated_at = now()
  WHERE code = p_code AND host = auth.uid() AND status <> 'playing';
END;
$$;

REVOKE ALL ON FUNCTION public.create_room(), public.join_room(text), public.leave_room(text),
  public.room_state(text), public.finish_room(text), public.reset_room(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_room(), public.join_room(text), public.leave_room(text),
  public.room_state(text), public.finish_room(text), public.reset_room(text) TO authenticated;
