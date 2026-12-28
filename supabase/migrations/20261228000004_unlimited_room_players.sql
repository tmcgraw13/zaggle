-- ============================================================
-- Zaggle: rooms hold any number of players
-- ============================================================
-- Removes the 10-player limit from joining, inviting and listing invitations.
-- The functions are otherwise unchanged, and keep their grants.

-- ok | not_found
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
  INSERT INTO public.room_players (room_code, user_id) VALUES (c, me) ON CONFLICT DO NOTHING;
  UPDATE public.rooms SET updated_at = now() WHERE code = c;
  RETURN 'ok';
END;
$$;

-- result: 'ok' | 'already_invited' | 'wait' | 'already_in'
--       | 'not_friends' | 'not_in_room' | 'disabled'
CREATE OR REPLACE FUNCTION public.claim_room_invites(p_from uuid, p_code text, p_to uuid DEFAULT NULL)
RETURNS TABLE (user_id uuid, result text, from_name text, tokens jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  problem text;
  sender text := (SELECT p.display_name FROM public.profiles p WHERE p.id = p_from);
  friend uuid;
BEGIN
  IF (SELECT count(*) FROM public.feature_flags f
      WHERE f.key IN ('live_games', 'room_invites') AND f.enabled) < 2 THEN
    problem := 'disabled';
  ELSIF NOT public._in_room(p_code, p_from)
     OR EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = p_from) THEN
    problem := 'not_in_room';
  END IF;
  IF problem IS NOT NULL THEN
    RETURN QUERY SELECT p_to, problem, sender, '[]'::jsonb;
    RETURN;
  END IF;

  FOR friend IN
    SELECT f.id FROM public.friend_ids(p_from) AS f(id)
    WHERE (p_to IS NULL OR f.id = p_to)
      AND NOT public._hidden_from(p_from, f.id) AND NOT public._hidden_from(f.id, p_from)
    ORDER BY f.id
  LOOP
    user_id := friend;
    from_name := sender;
    tokens := '[]'::jsonb;
    IF public._in_room(p_code, friend) THEN
      result := 'already_in';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- Once per room (declining it is final), and not twice in 30 seconds.
    INSERT INTO public.room_invites AS i (from_user, to_user, room_code) VALUES (p_from, friend, p_code)
    ON CONFLICT (from_user, to_user) DO UPDATE
      SET room_code = excluded.room_code, dismissed = false, created_at = now()
      WHERE i.created_at < now() - interval '30 seconds'
        AND (i.room_code <> excluded.room_code OR (NOT i.dismissed AND i.created_at < now() - interval '2 minutes'));
    IF FOUND THEN
      result := 'ok';
      tokens := coalesce((
        SELECT jsonb_agg(jsonb_build_object('token', t.token, 'platform', t.platform, 'apns_env', t.apns_env))
        FROM public.push_tokens t WHERE t.user_id = friend), '[]'::jsonb);
      PERFORM realtime.send(jsonb_build_object('at', now()), 'changed', 'invites:' || friend::text, true);
    ELSE
      result := CASE WHEN EXISTS (
        SELECT 1 FROM public.room_invites i
        WHERE i.from_user = p_from AND i.to_user = friend AND i.room_code = p_code
      ) THEN 'already_invited' ELSE 'wait' END;
    END IF;
    RETURN NEXT;
  END LOOP;

  IF p_to IS NOT NULL AND friend IS NULL THEN
    RETURN QUERY SELECT p_to, 'not_friends'::text, sender, '[]'::jsonb;
  END IF;
END;
$$;

-- Invitations I can still accept: the friend is in that room.
CREATE OR REPLACE FUNCTION public.my_room_invites()
RETURNS TABLE (user_id uuid, display_name text, icon text, room_code text, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, p.display_name, p.icon, i.room_code, i.created_at
  FROM public.room_invites i
  JOIN public.rooms r ON r.code = i.room_code AND r.created_at <= i.created_at
  JOIN public.profiles p ON p.id = i.from_user
  WHERE i.to_user = auth.uid()
    AND NOT i.dismissed
    AND i.created_at > now() - interval '30 minutes'
    AND (SELECT count(*) FROM public.feature_flags f
         WHERE f.key IN ('live_games', 'room_invites') AND f.enabled) = 2
    AND i.from_user IN (SELECT public.friend_ids(auth.uid()))
    AND NOT public._hidden_from(auth.uid(), i.from_user)
    AND public._in_room(i.room_code, i.from_user)
    AND NOT public._in_room(i.room_code, auth.uid())
  ORDER BY i.created_at DESC;
$$;

-- Dealing a round updates every player at once. Send the room one "changed"
-- message per statement instead of one per player: each message goes to
-- everyone, so a big room would get players x players of them.
CREATE OR REPLACE FUNCTION public._room_players_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public._room_notify(c.room_code) FROM (SELECT DISTINCT room_code FROM changed) c;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._room_players_changed() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS room_players_notify ON public.room_players;
DROP TRIGGER IF EXISTS room_players_notify_insert ON public.room_players;
CREATE TRIGGER room_players_notify_insert AFTER INSERT ON public.room_players
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public._room_players_changed();
DROP TRIGGER IF EXISTS room_players_notify_update ON public.room_players;
CREATE TRIGGER room_players_notify_update AFTER UPDATE ON public.room_players
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public._room_players_changed();
DROP TRIGGER IF EXISTS room_players_notify_delete ON public.room_players;
CREATE TRIGGER room_players_notify_delete AFTER DELETE ON public.room_players
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public._room_players_changed();
