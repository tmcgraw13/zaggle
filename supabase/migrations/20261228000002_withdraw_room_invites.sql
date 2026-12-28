-- ============================================================
-- Zaggle: take an invitation off the screen when its room closes
-- ============================================================
-- my_room_invites() already leaves out rooms that closed or that the sender
-- left, but an open app only re-reads it when told to. Closing a room deletes
-- its players too, so this covers both.

CREATE OR REPLACE FUNCTION public._room_invites_withdrawn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM realtime.send(jsonb_build_object('at', now()), 'changed', 'invites:' || i.to_user::text, true)
  FROM public.room_invites i
  WHERE i.from_user = OLD.user_id
    AND i.room_code = OLD.room_code
    AND NOT i.dismissed
    AND i.created_at > now() - interval '30 minutes'; -- older ones aren't shown
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._room_invites_withdrawn() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS room_players_withdraw_invites ON public.room_players;
CREATE TRIGGER room_players_withdraw_invites AFTER DELETE ON public.room_players
  FOR EACH ROW EXECUTE FUNCTION public._room_invites_withdrawn();
