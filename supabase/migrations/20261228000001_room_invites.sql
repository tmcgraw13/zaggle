-- ============================================================
-- Zaggle: invite friends to a game room from inside the app
-- ============================================================
-- The notify Edge Function calls claim_room_invites() for one friend or all of
-- them. It saves the invitation, tells the friend's open app through the
-- private Realtime channel "invites:<their id>", and returns their devices so
-- notify can send a push too. There is at most one invitation per pair of
-- friends; a newer one replaces it.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('room_invites', true,
   'Invite friends to a game room from the app (letters, a notification and the waiting room). When off, rooms only have the code and the share link.')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.room_invites (
  from_user  uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  to_user    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  room_code  text NOT NULL,
  dismissed  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (from_user, to_user),
  CHECK (from_user <> to_user)
);
CREATE INDEX IF NOT EXISTS room_invites_to ON public.room_invites (to_user);

-- Players only reach these through the functions below.
ALTER TABLE public.room_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.room_invites FROM anon, authenticated;

DROP POLICY IF EXISTS "Players receive their room invitations" ON realtime.messages;
CREATE POLICY "Players receive their room invitations"
  ON realtime.messages FOR SELECT TO authenticated
  USING (
    realtime.messages.extension = 'broadcast'
    AND (SELECT realtime.topic()) = 'invites:' || (SELECT auth.uid())::text
  );

-- Invite one friend (p_to) or every friend (p_to null) to the room p_from is in.
-- One row per friend. result: 'ok' | 'already_invited' | 'wait' | 'already_in'
--                             | 'not_friends' | 'not_in_room' | 'full' | 'disabled'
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
  ELSIF (SELECT count(*) FROM public.room_players rp WHERE rp.room_code = p_code) >= 10 THEN
    problem := 'full';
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
REVOKE ALL ON FUNCTION public.claim_room_invites(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_room_invites(uuid, text, uuid) TO service_role;

-- Invitations I can still accept: the friend is in that room and there's a place left.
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
    AND (SELECT count(*) FROM public.room_players rp WHERE rp.room_code = i.room_code) < 10
  ORDER BY i.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.dismiss_room_invite(p_from uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.room_invites SET dismissed = true WHERE from_user = p_from AND to_user = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.my_room_invites(), public.dismiss_room_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_room_invites(), public.dismiss_room_invite(uuid) TO authenticated;
